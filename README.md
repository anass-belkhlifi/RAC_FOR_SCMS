# RAC_FOR_CSMS

Pipeline **Retrieval-Augmented Classification (RAC)** pour la classification automatique de réclamations
destinées au **Centre de Service Multi-Services (SCMS)**: à partir du texte d'une plainte, le système renvoie
une décision structurée:

```
administration + service + type_de_reclamation
```

avec un statut de confiance (`accepted` / `requires_human_review`) et la validation ontologique du triplet.

## Ce que fait le projet

1. **Recherche hybride** sur l'historique des plaintes + la base de connaissances (KB):
   - lexicale: BM25Okapi
   - sémantique: embeddings `paraphrase-multilingual-MiniLM-L12-v2` (SentenceTransformers), avec repli **TF-IDF**
     si le backend est indisponible (`--semantic-backend tfidf`)
   - fusion **RRF** (Reciprocal Rank Fusion) des deux sources, scores normalisés sur [0,1]
2. **Filtrage ontologique** — seuls les triplets `admin/service/type` déclarés dans l'ontologie sont conservés.
3. **Arbitrage** (baseline déterministe): le meilleur candidat ontologiquement valable est choisi; la confiance est
   calculée à partir de son score, et l'acceptation n'est accordée **que s'il y a consensus** entre le top-1 et le
   top-2 sur le `complaint_type`. Sinon → `requires_human_review`.
4. **Arbitrage LLM optionnel** (`--use-llm`): un LLM (Ollama local ou API Groq) relit les candidats et rend la décision finale.

## Ce qui a été fait jusqu'ici (état réel)

- **Données réelles** : `corpus_metadata.json` — 4000 plaintes étiquetées (fr/ar/darija), 32 types de réclamation,
  tous présents dans l'ontologie, avec leurs embeddings précalculés (`corpus_embeddings.npy`,
  `paraphrase-multilingual-MiniLM-L12-v2`, 4000×384). La base de connaissances est dans `kb/` (srm, cnss, oncf).
  (`data_reclamation.csv` = petite extraction de 96 plaintes conservée pour des tests rapides; les chiffres
  d'ablation ci-dessous datent de l'ancienne version 500 lignes de ce fichier.)
- **Évaluation de la recherche** implémentée (`--retrieval-eval`, `--ablate`): split stratifié train/test par
  `(administration, language)`, métriques MRR / nDCG / P@k / R@k, avec rapport global et par langue.
- **Ablation** (seed 42, ratio 0.8, backend sémantique SentenceTransformers):
  - `hybrid`: MRR 0.803, nDCG 0.828, P@1 0.941, R@5 0.168
  - `bm25_seul`: MRR 0.885, nDCG 0.850, P@1 1.000, R@5 0.201
  - `semantique_seul`: MRR 0.720, nDCG 0.800, P@1 0.901, R@5 0.165
  → Sur ce corpus, **BM25 seul bat la fusion RRF** (plaintes très répétitives/templates). Le hybride reste utile
  pour la robustesse cross-lingue.
- **Évaluation de classification** (`--split-eval`): le pipeline est indexé sur la partie train uniquement (pas de
  fuite train/test) et évalué sur le test, filtré par langue si demandé.
  - TF-IDF, toutes langues: exactitude triplet **0.832**, administration **1.000**, service 0.911, taux accepté 0.64
  - SentenceTransformers, français uniquement: exactitude triplet **0.879**, administration 1.000, service 0.970,
    taux accepté 0.61
- **14 tests** couverts et verts (`tests_test_*.py`).

## Métriques disponibles

### Recherche (`--retrieval-eval`, `--ablate`)
Par requête puis agrégées global + par langue :
- **MRR**, **MAP** (Mean Average Precision), **nDCG**
- **P@k**, **R@k**, **Hits@1/@5** (k de recherche: 1, 5, 10)
- Pertinence : correspondance de `complaint_type` = 1.0, administration seule = 0.5.
- `--ablate` compare hybride / BM25 seul / sémantique seul.

### Classification (`--split-eval`, `--eval` — bloc `metrics`)
Cibles **complaint_type**, **administration**, **service** :
- **accuracy**, **macro precision/recall/F1**, **weighted precision/recall/F1** (`zero_division=0`)
- global + **par langue** + sous-ensemble **`accepted_only`** (décisions acceptées seulement).

### Chiffres actuels (corpus 4000 + embeddings, fr, seed 42, ratio 0.8)
- Recherche : MRR **0.991**, MAP 0.417, nDCG **0.950**, Hits@1 **0.981**, P@1 **1.000**, R@5 0.137.
  (MAP/R@5 bas car le corpus contient de nombreuses plaintes quasi identiques du même type → dénominateur de rappel très grand.)
- Classification : accuracy **0.977**, macro-F1 **0.977**, weighted-F1 **0.977**, administration 1.000, taux accepté 0.970 ;
  `accepted_only` : accuracy **0.996**, macro-F1 0.995.

## Prérequis

- Python 3.10+, venv, `pip`
- Le backend sémantique télécharge `paraphrase-multilingual-MiniLM-L12-v2` au premier lancement (l'avertissement
  HF *unauthenticated requests* est bénin).
- (Optionnel) Ollama local (`ollama serve`) ou une clé API Groq (`GROQ_API_KEY`) pour l'arbitrage LLM.

## Tourner le projet

### 1. Installation

```bash
python -m venv .venv
source .venv/bin/activate     # windows: .venv\Scripts\activate
pip install -r requirements.txt
```

### 2. Aperçu des données

- `corpus_metadata.json` — **corpus principal**: 4000 plaintes étiquetées
  (`id`, `text_reclamation`, `type_de_reclamation`, `admin`, `language`, `motif`). Le `service` et
  l'`administration` sont dérivés du code de type (table `SERVICE_MAP`).
- `corpus_embeddings.npy` — embeddings précalculés (4000×384, même ordre que `corpus_metadata.json`). Le pipeline
  les charge directement: démarrage rapide, sans ré-encoder le corpus. Le modèle MiniLM reste toutefois requis pour
  encoder les requêtes entrantes.
- `data_reclamation.csv` — petite extraction (96 plaintes) du corpus, pour tests rapides.
- `kb/<admin>/_admin.md` + `kb/<admin>/<type>.md` — fiche périmètre/procédure par type; l'ontologie
  (`data_ontology.json`) est générée à partir de ces répertoires.
- `data_ontology.json` — ontologie (déjà générée). Alternatives JSON: `data_historical.json`, `data_knowledge.json`.

### 3. Inférence sur une plainte

Avec le corpus principal + embeddings précalculés:

```bash
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json \
  --kb-dir kb \
  --embedding-file corpus_embeddings.npy \
  --embedding-ids-file corpus_metadata.json \
  --complaint "Je n'ai pas reçu mes allocations familiales pour mes trois enfants"
```

Test rapide sur le petit CSV (sans fichiers d'embeddings, calcul on-the-fly):

```bash
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical data_reclamation.csv \
  --kb-dir kb \
  --complaint "Je n'ai pas reçu ma facture d'électricité ce mois-ci"
```

Sortie JSON pure sur stdout (les logs `[retrieval] ...` partent sur stderr):

```json
{
  "complaint": "...",
  "decision": {
    "administration": "cnss", "service": "Prestations familiales", "complaint_type": "alloc_fam",
    "confidence": 1.0, "status": "accepted", "explanation": "..."
  },
  "valid_ontology": true,
  "context": "...",
  "candidates": [ ... ]
}
```

Sur stderr, le chargement des embeddings précalculés est confirmé par:
`[retrieval] embeddings précalculés chargés, emb=(4033, 384)`.

### 4. Évaluation de recherche

```bash
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_metadata.json \
  --retrieval-eval --seed 42 --ratio 0.8
```

Ablation hybride vs BM25 seul vs sémantique seul:

```bash
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_metadata.json \
  --retrieval-eval --ablate --seed 42 --ratio 0.8
```

### 5. Évaluation de classification (split train/test)

```bash
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_metadata.json \
  --split-eval --seed 42 --ratio 0.8
```

Restreindre à une langue / forcer le backend sémantique:

```bash
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_metadata.json \
  --split-eval --language fr --semantic-backend tfidf --seed 42 --ratio 0.8
```

### 6. Service API (FastAPI)

Le pipeline est aussi exposé comme service HTTP (long-running): il est monté **une fois** au démarrage
(indexation + embeddings chargés), puis chaque requête ne fait que la recherche + l'arbitrage.

```bash
# démarrer (terminal 1)
env PYTHONPATH= \
  RAC_HISTORICAL=corpus_metadata.json \
  RAC_KB_DIR=kb \
  RAC_EMBEDDING_FILE=corpus_embeddings.npy \
  RAC_EMBEDDING_IDS_FILE=corpus_metadata.json \
  .venv/bin/python -m rac_scms.api --host 0.0.0.0 --port 8000

# docs interactives: http://localhost:8000/docs
```

Arrêt: `Ctrl+C` dans le terminal (ou `kill <pid>`).

Endpoints:

| Méthode | Chemin | Corps | Retour |
|---|---|---|---|
| GET | `/health` | — | statut, backend sémantique, nb docs, administrations |
| GET | `/ontology` | — | ontologie `allowed` |
| POST | `/classify` | `{"text": "...", "language": "fr"}` | même JSON que la CLI |
| POST | `/classify/batch` | `{"items": [{"text": "..."}, ...]}` | `{"n": N, "results": [...]}` |

Exemples:

```bash
curl -s http://localhost:8000/health
curl -s -X POST http://localhost:8000/classify \
  -H 'Content-Type: application/json' \
  -d '{"text": "Je n'"'"'ai pas reçu ma facture d'"'"'électricité ce mois-ci"}'
curl -s -X POST http://localhost:8000/classify/batch \
  -H 'Content-Type: application/json' \
  -d '{"items": [{"text": "coupure d eau"}, {"text": "retard pension cnss"}]}'
```

Variables d'environnement: `RAC_HISTORICAL`, `RAC_KB_DIR`, `RAC_ONTOLOGY`, `RAC_SEMANTIC_BACKEND`,
`RAC_EMBEDDING_FILE`, `RAC_EMBEDDING_IDS_FILE`, `RAC_USE_LLM`, `RAC_LLM_PROVIDER`, `RAC_LLM_BASE_URL`,
`RAC_LLM_MODEL`, `RAC_LLM_API_KEY` (ou `GROQ_API_KEY`), `RAC_HOST`, `RAC_PORT`.
Alternative: `uvicorn rac_scms.api:app --port 8000`.

Activez l'arbitrage LLM dans l'API (Ollama):

```bash
env PYTHONPATH= \
  RAC_HISTORICAL=corpus_metadata.json \
  RAC_KB_DIR=kb \
  RAC_EMBEDDING_FILE=corpus_embeddings.npy \
  RAC_EMBEDDING_IDS_FILE=corpus_metadata.json \
  RAC_USE_LLM=1 \
  RAC_LLM_PROVIDER=ollama \
  RAC_LLM_BASE_URL=http://localhost:11435 \
  RAC_LLM_MODEL=gemma4:31b-cloud \
  RAC_PORT=8000 \
  .venv/bin/python -m rac_scms.api
```

## 7. Arbitrage LLM (optionnel)

Ollama local (recommandé côté serveur: `gemma4:31b-cloud`):

```bash
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_metadata.json \
  --use-llm --llm-provider ollama --llm-base-url http://localhost:11435 --llm-model gemma4:31b-cloud \
  --complaint "L'eau de mon robinet a un mauvais goût"
```

Groq API (sans Ollama local; clé via `--llm-api-key` ou `GROQ_API_KEY`):

```bash
env PYTHONPATH= GROQ_API_KEY=... .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_metadata.json \
  --use-llm --llm-provider groq --llm-model openai/gpt-oss-20b \
  --complaint "L'eau de mon robinet a un mauvais goût"
```

(`--llm-provider` défaut: `ollama`; les défauts URL/modèle s'adaptent au provider.)

### 8. Tests

Les fichiers `tests_test_*.py` ne correspondent pas au motif par défaut de pytest, il faut les passer
explicitement:

```bash
env PYTHONPATH= .venv/bin/python -m pytest \
  tests_test_kb_parser.py tests_test_llm.py tests_test_ontology.py tests_test_retrieval_eval.py -q
```

## Notes importantes

- **PYTHONPATH**: toujours utiliser `env PYTHONPATH= ...` (laisser vide) — un `PYTHONPATH` ciblant
  `/opt/ros/jazzy/...` provoque des erreurs de dépendances.
- La sortie CLI est **du JSON pur sur stdout**; toute information de diagnostic doit passer par stderr.
- Seuil de confiance: `min_accept_confidence = 0.62` (voir `rac_scms/config.py`). L'acceptation exige en plus le
  consensus du top-2 sur le type, sinon `requires_human_review`.

## Répertoire

```
rac_scms/
  main.py           # CLI (inférence, --eval, --split-eval, --retrieval-eval, --ablate)
  api.py            # service API FastAPI (/classify, /classify/batch, /health, /ontology)
  pipeline.py       # SCMSPipeline: indexation + recherche + filtre ontologie + décision
  retrieval.py      # HybridRetriever (BM25 + embeddings, RRF, repli TF-IDF, embeddings précalculés)
  retrieval_eval.py # split stratifié + métriques recherche (MRR, nDCG, P@k, R@k)
  classifier.py     # arbitrage baseline + seuil de confiance + consensus
  llm.py            # arbitrage LLM optionnel (Ollama, JSON contraint)
  kb_parser.py      # KB markdown -> KnowledgeRecord + ontologie (SERVICE_MAP)
  ontology.py       # filtrage/validation de triplets
  evaluate.py       # évaluation de classification (overall + par langue)
  data_loader.py    # chargement historique (CSV/JSON) + KB
  config.py         # AppConfig / RetrievalConfig / ConfidenceConfig / LLMConfig
  models.py         # schémas pydantic
data_reclamation.csv, corpus_metadata.json, corpus_embeddings.npy,
data_ontology.json, data_knowledge.json, data_historical.json
kb/{srm,cnss,oncf}/
tests_test_*.py     # suite de tests
```

## Limitations connues / pistes

- Sur ce corpus, BM25 seul surpasse la fusion RRF (voir ablation).
- L'ontologie manque `srm/panne_station_relev.md` (code `panne_station_relev` présent dans `SERVICE_MAP`).
- L'arbitrage baseline est volontairement conservateur: ~35–40 % des cas partent en `requires_human_review`.
- Le LLM doit être calibré (Ollama) et est lent (~5 min/décision sur petit modèle).

----------------------------
API (lit .env)
set -a && source .env && set +a
PYTHONPATH= .venv/bin/python -m rac_scms.api --host "$RAC_HOST" --port "$RAC_PORT"
CLI (même clé via env)
set -a && source .env && set +a
PYTHONPATH= .venv/bin/python -m rac_scms.main --historical "$RAC_HISTORICAL" --kb-dir "$RAC_KB_DIR" \
  --embedding-file "$RAC_EMBEDDING_FILE" --embedding-ids-file "$RAC_EMBEDDING_IDS_FILE" \
  --use-llm --llm-provider groq --llm-model "$RAC_LLM_MODEL" \
  --complaint "L'eau de mon robinet a un mauvais goût"
