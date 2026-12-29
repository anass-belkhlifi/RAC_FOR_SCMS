# RAC_FOR_CSMS — Classification des réclamations

Le projet aide les agents du Centre de Service Multi-Services à orienter une réclamation vers l’administration et le service compétents. À partir du texte libre, il propose trois étiquettes et indique si un agent doit vérifier la décision.

Par exemple, pour « Ma facture d'eau est trop élevée », le système propose **srm → Facturation → fact_eau**. Le premier champ désigne l’administration, le deuxième le service et le dernier le motif précis.

## 1. Principe et architecture

Le projet utilise la **classification augmentée par la recherche** (*Retrieval-Augmented Classification*, RAC). Il recherche des cas similaires et des fiches métier, puis s’appuie sur ces documents pour classer la nouvelle demande. L’index est construit en mémoire au démarrage. Le projet utilise un encodeur préentraîné ou une représentation TF-IDF, sans étape d’entraînement supervisé d’un nouveau classificateur.

```mermaid
flowchart TD
    H[Historique annoté] --> I[Index en mémoire]
    K[Fiches Markdown de kb/] --> I
    K --> O[Ontologie des triplets autorisés]
    Q[Texte reçu par CLI ou API] --> R[Recherche hybride]
    I --> R
    R --> B[BM25]
    R --> S[MiniLM ou TF-IDF]
    B --> F[Fusion et sélection des 10 premiers]
    S --> F
    F --> V[Filtrage ontologique]
    O --> V
    V --> D{Mode de décision}
    D -->|Par défaut| C[Règles et consensus]
    D -->|Optionnel| L[LLM via Ollama ou Groq]
    C --> A[Validation finale et réponse JSON]
    L --> A
    O --> A
```

### Répartition du code dans `rac_scms/`

| Fichier | Responsabilité |
|---|---|
| `main.py`, `api.py` | Exposer la ligne de commande et l’API FastAPI. |
| `config.py`, `models.py` | Définir les paramètres et les schémas Pydantic des entrées, candidats et décisions. |
| `data_loader.py`, `kb_parser.py` | Lire les fichiers, interpréter les fiches et construire les correspondances métier. |
| `pipeline.py` | Orchestrer le traitement dans `SCMSPipeline.run()`. |
| `retrieval.py` | Indexer les documents, calculer les similarités et fusionner les classements. |
| `ontology.py` | Vérifier les combinaisons administration, service et type. |
| `classifier.py`, `llm.py` | Appliquer les règles ou interroger un modèle de langage. |
| `retrieval_eval.py`, `evaluate.py` | Mesurer la qualité de la recherche et celle des décisions. |

## 2. Données et préparation

| Ressource | Contenu et usage |
|---|---|
| `corpus_metadata.json` | 4 000 réclamations annotées, couvrant 32 types, en français, arabe et darija. |
| `kb/` | 33 documents chargés pour SRM, CNSS et ONCF. Le lecteur s’appuie sur les correspondances de `kb_parser.py` pour construire l’ontologie. |
| `corpus_embeddings.npy` | Matrice de 4 000 vecteurs de 384 dimensions pour l’historique. |
| `corpus_embedding_ids.json` | Identifiants qui relient les lignes de la matrice aux réclamations. |
| `data_reclamation.csv` | Historique réduit utilisé par défaut par l’API. |

Avec le corpus complet et les fiches, la recherche porte sur **4 033 documents**. L’ontologie est un dictionnaire hiérarchique qui associe chaque administration à ses services, puis chaque service à ses types autorisés. Un fichier fourni avec `--ontology` remplace l’ontologie dérivée de `--kb-dir`. Sans dossier de fiches, il faut fournir une ontologie explicite. On peut alors charger les connaissances au format JSON avec `--knowledge`.

## 3. Modèles et paramètres de recherche

**BM25Okapi** évalue la correspondance des mots de la requête avec ceux des documents. Il favorise notamment les termes discriminants. La bibliothèque `rank-bm25` fournit ses réglages internes par défaut.

**SentenceTransformers** utilise par défaut `paraphrase-multilingual-MiniLM-L12-v2`. Ce modèle transforme le texte en vecteur pour rapprocher des formulations de sens similaire, y compris entre langues. Le moteur compare les vecteurs normalisés par produit scalaire.

**TF-IDF** remplace MiniLM si son initialisation échoue ou si l’utilisateur sélectionne `--semantic-backend tfidf`. Il compare les mots et paires de mots avec `ngram_range=(1, 2)` et `min_df=1`. Dans ce mode, les deux branches de recherche reposent sur le vocabulaire. Une traduction qui ne partage aucun terme avec la requête peut donc être difficile à retrouver.

### Réglages de `RetrievalConfig` dans `config.py`

| Paramètre | Défaut | Effet réel |
|---|---|---|
| `semantic_backend` | `sentence_transformers` | Choisit la seconde branche de recherche. |
| `embedding_model` | `paraphrase-multilingual-MiniLM-L12-v2` | Sélectionne l’encodeur. |
| `embedding_file`, `embedding_ids_file` | `None` | Activent la réutilisation et l’alignement des vecteurs précalculés lorsqu’on fournit les chemins. |
| `top_k_final` | 10 | Limite le nombre de candidats avant le filtrage métier. |
| `top_k_lexical`, `top_k_semantic` | 8 chacun | Déclarés mais inutilisés dans la recherche actuelle. Les deux classements portent sur tout l’index. |
| `use_rrf`, `rrf_k` | `True`, 60 | Activent la fusion par rang et règlent l’influence des premières positions. |
| `bm25_weight`, `semantic_weight` | 0,45 et 0,55 | Pondèrent les scores normalisés lorsque la fusion RRF est désactivée en mode hybride. |

La fusion **RRF** (*Reciprocal Rank Fusion*) additionne les contributions des deux rangs, comptés à partir de 1.

```text
score_RRF = 1 / (60 + rang_BM25) + 1 / (60 + rang_seconde_branche)
```

Le moteur ramène ensuite les scores finaux entre 0 et 1 pour chaque requête. Un score proche de 1 indique que le candidat arrive en tête du classement. Il ne mesure pas la probabilité que la réponse soit correcte.

## 4. Comment la décision est prise

Le filtre écarte les triplets complets interdits par l’ontologie. Il conserve les fiches incomplètes comme contexte. Le nombre de résultats peut donc être inférieur à dix.

### Mode par défaut — règles déterministes

1. Le classificateur choisit le premier candidat complet et valide.
2. Il calcule `confiance = min(1, 0.55 + 0.45 × score)`.
3. Il vérifie si le même type de réclamation figure au rang 2 ou 3 de la liste filtrée.
4. Il renvoie `accepted` si ce consensus existe et si la confiance atteint `ConfidenceConfig.min_accept_confidence` (0,62). Sinon, il renvoie `requires_human_review`.

Sans candidat admissible, les trois champs valent `UNKNOWN`, la confiance vaut 0,2 et un agent doit intervenir.

**Limite du consensus.** Le code consulte toujours les positions 2 et 3. Si une fiche incomplète arrive en tête et que le candidat choisi occupe l’une de ces positions, il peut compter comme sa propre confirmation.

### Mode optionnel — modèle de langage

Avec `--use-llm`, le modèle reçoit le texte, les combinaisons autorisées et les candidats. Il propose un triplet, une confiance et une explication. Le code exige un triplet valide et une confiance d’au moins 0,62 pour accepter la réponse. Le test de consensus ne s’applique pas ici. Un JSON illisible ou un triplet vide entraîne une révision humaine avec une confiance de 0.

| Fournisseur | Modèle par défaut en ligne de commande | Modèle par défaut via l’API | Adresse par défaut |
|---|---|---|---|
| Ollama | `mistral:latest` | `qwen:latest` | `http://localhost:11435` |
| Groq | `openai/gpt-oss-20b` | `openai/gpt-oss-20b` | `https://api.groq.com/openai/v1` |

Le LLM est désactivé par défaut. Les paramètres de `LLMConfig` sont `temperature=0.0`, `timeout=120` secondes, `num_ctx=4096` pour Ollama et `json_format=False`. Le programme demande tout de même une réponse JSON dans la consigne. Pour reproduire une expérience, préciser le modèle avec `--llm-model` ou `RAC_LLM_MODEL`.

**Confidentialité.** Avec Groq, le texte de la réclamation et les extraits des candidats sont transmis au fournisseur externe. Vérifier les données envoyées avant d’activer ce mode. La clé se configure par exemple via `GROQ_API_KEY`.

## 5. Exécution et lecture des résultats

Depuis la racine du projet, avec l’environnement virtuel existant, cette commande utilise BM25 et TF-IDF sans appeler de LLM.

```bash
.venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --semantic-backend tfidf \
  --complaint "Ma facture d'eau est trop élevée"
```

Extrait du résultat obtenu localement, avec la confiance arrondie.

```json
{
  "decision": {
    "administration": "srm",
    "service": "Facturation",
    "complaint_type": "fact_eau",
    "confidence": 1.0,
    "status": "accepted"
  },
  "valid_ontology": true
}
```

La réponse complète contient aussi le texte initial (`complaint`), la justification (`decision.explanation`), le contexte (`context`) et les documents retenus (`candidates`). Le champ `valid_ontology` vérifie la cohérence métier. Un triplet autorisé peut tout de même nécessiter une révision humaine.

Pour utiliser MiniLM avec les vecteurs du dépôt, remplacer `--semantic-backend tfidf` par les options suivantes.

```bash
--semantic-backend sentence_transformers \
--embedding-file corpus_embeddings.npy \
--embedding-ids-file corpus_embedding_ids.json
```

L’encodeur reste nécessaire pour les nouvelles requêtes et les fiches. Si l’encodeur change, régénérer les vecteurs du corpus avec le même modèle ou omettre les fichiers précalculés.

### API HTTP

```bash
RAC_HISTORICAL=corpus_metadata.json RAC_SEMANTIC_BACKEND=tfidf \
  .venv/bin/python -m rac_scms.api --host 127.0.0.1 --port 8000
```

| Route | Usage |
|---|---|
| `GET /health` | Vérifier l’état du service. |
| `GET /ontology` | Consulter les combinaisons autorisées. |
| `POST /classify` | Envoyer par exemple `{"text":"Ma facture d'eau est trop élevée"}`. |
| `POST /classify/batch` | Classer plusieurs demandes en un seul appel. |

## 6. Évaluation

La recherche et la décision finale répondent à deux questions différentes.

- **Le moteur retrouve-t-il les bons exemples ?** Avec `--retrieval-eval`, MRR mesure la position du premier résultat pertinent, nDCG tient compte de la pertinence graduée et de l’ordre, et la précision et le rappel à k décrivent les k premiers résultats. L’option `--ablate` permet de comparer les branches seules à leur fusion.
- **La demande est-elle bien orientée ?** Avec `--split-eval`, le programme mesure notamment l’exactitude du triplet, les performances par champ et le taux d’acceptation. Ce dernier indique la part des décisions acceptées automatiquement, indépendamment de leur exactitude.

Exemple d’évaluation sur un historique séparé en 80 % pour l’index et 20 % pour le test, avec une graine fixe.

```bash
.venv/bin/python -m rac_scms.main --historical corpus_metadata.json \
  --kb-dir kb --semantic-backend tfidf --split-eval --ratio 0.8 --seed 42
```

Pour comparer les modèles, conserver le même corpus, la même partition et le même filtre de langue. Les résultats historiques du README mentionnent aussi une ancienne extraction de 500 lignes. Ils ne permettent pas de déduire les performances sur les 4 000 réclamations actuelles.
