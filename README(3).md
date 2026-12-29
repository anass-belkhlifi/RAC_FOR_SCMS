# RAC_FOR_SCMS

Pipeline **Retrieval Augmented Classification (RAC)** hybride pour SCMS:
- Retrieval lexical (BM25)
- Retrieval sémantique (vectoriel TF-IDF baseline)
- Fusion/reranking
- Contraintes ontologiques
- Sortie structurée:
  `Administration + Service + Type de réclamation`
- Seuil de confiance + human-in-the-loop

## Setup

```bash
python -m venv .venv
source .venv/bin/activate  # windows: .venv\Scripts\activate
pip install -r requirements.txt
```

## Structure attendue des données

- `data/historical.json`: liste d’objets:
  - `id`, `text`, `administration`, `service`, `complaint_type`
- `data/knowledge.json`: liste d’objets:
  - `id`, `text`, `administration?`, `service?`, `complaint_type?`
- `data/ontology.json`:
```json
{
  "allowed": {
    "Administration": {
      "Service": ["Type1", "Type2"]
    }
  }
}
```

## Inference

```bash
PYTHONPATH=src python -m rac_scms.main \
  --historical data/historical.json \
  --knowledge data/knowledge.json \
  --ontology data/ontology.json \
  --complaint "Je n'arrive pas à obtenir mon acte de naissance."
```

## Evaluation

```bash
PYTHONPATH=src python -m rac_scms.main \
  --historical data/historical.json \
  --knowledge data/knowledge.json \
  --ontology data/ontology.json \
  --eval data/labeled_eval.json
```

`data/labeled_eval.json` format:
```json
[
  {
    "text": "réclamation...",
    "label": {
      "administration": "Commune A",
      "service": "Etat civil",
      "complaint_type": "Acte de naissance"
    }
  }
]
```

## Next step (production)

- Remplacer le moteur sémantique TF-IDF par embeddings (SentenceTransformers / OpenAI embeddings + FAISS)
- Ajouter un vrai LLM d’arbitrage final (prompt contraint JSON)
- Logging et monitoring avancés
- Calibration du score de confiance