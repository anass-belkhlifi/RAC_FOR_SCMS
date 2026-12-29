#!/usr/bin/env bash
# Local development only. Own database cluster in .local/, no system services modified.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
work="$PWD/.local"
mkdir -p "$work"
pg="$(pg_config --bindir)"
export DB_URL=jdbc:postgresql://127.0.0.1:55432/csms DB_USER=csms
export SERVER_PORT=8080 SERVER_ADDRESS=127.0.0.1 RAC_URL=http://127.0.0.1:18000
export CSMS_API_PORT="$SERVER_PORT"
export RAC_PORTAL_MODE="${RAC_PORTAL_MODE:-groq}"
if [[ ! -f "$work/db.password" ]]; then openssl rand -hex 24 > "$work/db.password"; fi
DB_PASSWORD="$(cat "$work/db.password")"
if [[ ! -f "$work/pg/PG_VERSION" ]]; then
  "$pg/initdb" -D "$work/pg" --auth=scram-sha-256 -U csms --pwfile="$work/db.password" --encoding=UTF8 --locale=C
fi
if [[ ! -d frontend/node_modules ]]; then (cd frontend && npm ci); fi
(cd backend && mvn -q -DskipTests package)
"$pg/pg_ctl" -D "$work/pg" -l "$work/postgres.log" -o "-p 55432 -h 127.0.0.1 -k '$work'" start
pids=()
shutdown() {
  for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; done
  "$pg/pg_ctl" -D "$work/pg" stop -m fast
}
trap shutdown EXIT
export PGHOST=127.0.0.1 PGPORT=55432 PGUSER=csms PGPASSWORD="$DB_PASSWORD"
if [[ "$(psql -XAt -d postgres -c "select count(*) from pg_database where datname='csms'")" = 0 ]]; then
  createdb csms
fi
unset PGPASSWORD
PYTHONPATH= .venv/bin/python -m rac_scms.api --host 127.0.0.1 --port 18000 > "$work/rac.log" 2>&1 &
pids+=($!)
# Do not let the queue consume attempts while MiniLM is loading.
until curl --silent --fail --max-time 2 "$RAC_URL/health" >/dev/null; do
  if ! kill -0 "${pids[0]}" 2>/dev/null; then
    echo "Échec au démarrage de RAC. Voir .local/rac.log" >&2
    exit 1
  fi
  sleep 1
done
echo "RAC ($RAC_PORTAL_MODE) : $RAC_URL/health"
DB_PASSWORD="$DB_PASSWORD" java -jar backend/target/rac-backend-0.1.0.jar > "$work/backend.log" 2>&1 &
pids+=($!)
(cd frontend && exec node node_modules/vite/bin/vite.js) &
pids+=($!)
wait -n "${pids[@]}" || { echo 'Voir .local/backend.log et .local/rac.log' >&2; exit 1; }
