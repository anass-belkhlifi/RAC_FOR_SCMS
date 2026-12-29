# RAC — Première version locale

Le portail couvre le dépôt, la classification automatique, la supervision de toutes les orientations et leur correction par un agent CSMS. Le statut « Orientée » confirme le choix du service. L’affectation nominative, la résolution et l’estimation des délais restent à développer selon la [planification](planification.md).

## Démarrage

Depuis la racine du projet, lancer `./dev.sh`, puis ouvrir [le portail local](http://127.0.0.1:5173/). Attendre le démarrage de Spring et de RAC avant de se connecter. Arrêter les services avec Ctrl+C dans le terminal de lancement. Les dossiers restent sur disque.

Le script utilise Bash, Java 21, Maven, Node 20 et npm, PostgreSQL 16 avec ses outils serveur et client, OpenSSL et l’environnement Python `.venv` du dépôt. Sur une nouvelle installation, créer cet environnement avec `python3 -m venv .venv` puis lancer `.venv/bin/python -m pip install -r requirements.txt`. Utiliser un compte Linux ordinaire pour PostgreSQL.

| Service | Adresse locale | Fonction |
|---|---|---|
| React / Vite | 127.0.0.1:5173 | Interface française et arabe, proxy des requêtes /api |
| Spring Boot | 127.0.0.1:8080 | Authentification par session, contrôle des accès, stockage et file de classification |
| FastAPI | 127.0.0.1:18000 | RAC existant avec MiniLM, BM25 et arbitrage final Groq |
| PostgreSQL | 127.0.0.1:55432 | Instance locale dédiée au projet, migrations Flyway au démarrage |

## Configuration de la classification

Le portail démarre une instance de `rac_scms.api` sur le port 18000 pour préserver le service autonome sur 8000. Seul le processus Python lit le fichier `.env` à la racine. Le lancement `./dev.sh` utilise le mode Groq par défaut. Garder la clé `GROQ_API_KEY` dans ce fichier local, jamais dans le frontend. Voici les autres paramètres du profil actuel.

```dotenv
RAC_USE_LLM=1
RAC_LLM_PROVIDER=groq
RAC_LLM_MODEL=openai/gpt-oss-20b
RAC_HISTORICAL=corpus_metadata.json
RAC_KB_DIR=kb
RAC_EMBEDDING_FILE=corpus_embeddings.npy
RAC_EMBEDDING_IDS_FILE=corpus_metadata.json
```

Le fichier des métadonnées fournit aussi les identifiants des vecteurs. Le moteur par défaut est `sentence_transformers`. Vérifier [la configuration active](http://127.0.0.1:18000/health) après démarrage. Le champ `classifier` doit indiquer le fournisseur `groq`, le modèle `openai/gpt-oss-20b` et le moteur `sentence_transformers`. Cette route décrit la configuration locale et ne vérifie pas le quota Groq.

Pour comparer avec la CLI, placer exactement le texte donné à `--complaint` dans **Description**. Le backend ne concatène ni l’objet ni la ville. Le moteur RAC envoie à Groq cette description, l’ontologie et des extraits de candidats retrouvés dans le corpus. Utiliser uniquement des données autorisées pour ce traitement.

Une décision automatique acceptée doit respecter l’ontologie. Le portail affiche la source de la classification initiale dans les nouveaux dossiers. Les dossiers existants conservent leur orientation, sans envoi rétroactif à Groq. Les anciens dossiers sans trace du modèle ne portent aucune mention de fournisseur.

Les journaux se trouvent dans `.local/backend.log`, `.local/rac.log` et `.local/postgres.log`. Le répertoire `.local/` contient aussi les données et le mot de passe aléatoire de la base. Il est exclu de Git. Ne pas le partager. Cette configuration est destinée à une démonstration locale avec des données fictives. Ne pas exposer directement le service RAC sur Internet.

## Essai citoyen

1. Choisir **Nouvelle réclamation**, puis **Créer un compte citoyen**. Le mot de passe doit comporter au moins 10 caractères et au maximum 72 octets.
2. Saisir un objet, une ville et une description, par exemple « Ma facture d'eau est trop élevée ». Vérifier le récapitulatif et confirmer le dépôt.
3. Ouvrir **Mes réclamations**. Le dossier reçoit une référence dès son enregistrement. L’interface actualise le statut pendant la classification.
4. L’orientation attendue est SRM, service Facturation. Vérifier la mention « Groq · openai/gpt-oss-20b » dans le dossier. Un résultat incertain ou invalide passe en revue humaine.

Le backend conserve la proposition et l’orientation finale séparément. Il écarte les extraits des réclamations historiques. Chaque soumission porte un identifiant pour éviter un double enregistrement lors d’une nouvelle tentative.

En cas d’indisponibilité de RAC ou de Groq, le traitement réessaie au bout de 30 secondes. Après trois tentatives infructueuses, le dossier rejoint la file de vérification. L’agent doit pouvoir joindre l’ontologie RAC pour valider sa décision.

## Essai agent CSMS

L’inscription publique crée uniquement des citoyens. Pour la démonstration, créer un **second compte** dédié avec une adresse fictive, puis se déconnecter. Depuis la racine, pendant que les services tournent, saisir son adresse en minuscules à l’invite de cette commande.

```bash
read -r -p "Adresse du compte de validation local > " reviewer
PGPASSWORD="$(cat .local/db.password)" psql -X -h 127.0.0.1 -p 55432 -U csms -d csms \
  -v email="$reviewer" <<'SQL'
UPDATE accounts SET role='REVIEWER' WHERE email=lower(:'email') AND role='CITIZEN';
SQL
```

Vérifier que la commande indique `UPDATE 1`. Se reconnecter avec ce compte, puis ouvrir [Validation CSMS](http://127.0.0.1:5173/#dashboard). Si un compte agent existe déjà, il suffit de s’y connecter dans une fenêtre privée pour garder le portail citoyen ouvert séparément.

### Superviser les orientations

| Vue | Contenu |
|---|---|
| [Toutes les réclamations](http://127.0.0.1:5173/#dashboard/all) | Vue par défaut. Les dossiers les plus récents apparaissent en premier, y compris ceux en cours d’analyse. |
| [À vérifier](http://127.0.0.1:5173/#dashboard/review) | Décisions en attente de validation humaine, par ordre d’arrivée. |
| [Orientées automatiquement](http://127.0.0.1:5173/#dashboard/auto) | Orientations automatiques que personne n’a encore modifiées. |
| [Historique](http://127.0.0.1:5173/#dashboard/history) | Une entrée par intervention humaine, de la plus récente à la plus ancienne. Le compteur indique le nombre de décisions, pas le nombre de dossiers distincts. |

Utiliser la recherche par référence, objet ou ville dans chaque vue. Les compteurs portent sur la totalité des dossiers avant filtrage. La liste se met à jour toutes les 15 secondes et le bouton **Actualiser** permet de la recharger immédiatement.

1. Dans **À vérifier**, contrôler la proposition, choisir un triplet autorisé, renseigner le motif et cliquer sur **Valider l’orientation**.
2. Dans **Orientées automatiquement**, ouvrir un dossier et cliquer sur **Corriger l’orientation**. Modifier au moins un champ et renseigner le motif. La correction prend effet au clic sur **Enregistrer la correction**. Le dossier quitte cette vue et reste dans **Toutes les réclamations**.
3. Dans **Historique**, ouvrir une intervention pour comparer les décisions successives, le motif, la date et l’agent. La prédiction initiale reste visible. Une nouvelle correction est possible en partant de la dernière orientation. Si un autre agent a modifié le dossier, recharger sa fiche avant de réessayer.

Le citoyen peut actualiser sa fiche pour voir l’orientation retenue. Les notes et l’identité des agents restent réservées aux agents CSMS. La migration Flyway V2 reprend les décisions humaines conservées par la V1. Les dossiers déjà classés ne sont pas renvoyés à RAC.

## Vérifications

Le test navigateur utilise volontairement le mode local déterministe afin de ne jamais consommer de quota Groq. Arrêter le portail puis lancer `RAC_PORTAL_MODE=offline ./dev.sh` dans un terminal. Ce mode utilise TF-IDF et les règles RAC. Revenir à `./dev.sh` après le test pour réactiver Groq.

Dans un autre terminal depuis la racine, les commandes suivantes compilent les applications et testent les parcours. Le test navigateur utilise Chrome en mode sans interface. Si nécessaire, définir la variable `CHROME` avec le chemin de l’exécutable.

```bash
(cd backend && mvn package)
(cd frontend && npm run build)
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 .venv/bin/python -m pytest -q tests_test_*.py
(cd frontend && TEST_REVIEW=1 npm run smoke)
```

Le [test navigateur](frontend/tests/smoke.mjs) crée deux comptes fictifs et deux dossiers dans la base locale. Avec `TEST_REVIEW=1`, il attribue le rôle CSMS à son second compte, puis teste les quatre vues, la validation, les corrections successives, un conflit de version et les droits du citoyen. Les données de test restent disponibles après l’exécution. Les cas d’essai supposent le corpus fourni, TF-IDF et le LLM désactivé.

## Repères pour continuer le développement

- [Frontend](frontend/src/main.tsx) et [client HTTP](frontend/src/api.ts). Les composants de dépôt, de suivi et de revue se trouvent dans `frontend/src/`.
- [Comptes et autorisations](backend/src/main/java/ma/csms/Accounts.java), [dossiers](backend/src/main/java/ma/csms/Complaints.java) et [traitement asynchrone](backend/src/main/java/ma/csms/RacService.java). L’accès à PostgreSQL utilise Spring JDBC et le [schéma SQL](backend/src/main/resources/db/migration/V1__citizens.sql).
- [Moteur de classification](DESCRIPTION_PROJET.md) et [API Python](rac_scms/api.py).
