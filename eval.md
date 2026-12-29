# Évaluation RAC_FOR_CSMS

## Configuration mesurée

| Paramètre | Valeur |
|---|---|
| Corpus | `corpus_metadata.json` (4000 plaintes étiquetées, fr/ar/darija) |
| Embeddings | `corpus_embeddings.npy` (4000×384, `paraphrase-multilingual-MiniLM-L12-v2` pré-calculés) |
| Ids d'alignement | `corpus_embedding_ids.json` (4000 ids alignés au .npy) |
| Schéma sémantique | SentenceTransformers (MiniLM-L12-v2) |
| Split | stratifié par `(administration, language)`, ratio 0.8 |
| Échantillonnage | `--sample 50` stratifié par langue, seed = seed + 1 (décorrélé du split) |
| Seed | 42 |
| Base de connaissances | `kb/` (srm, cnss, oncf) — 33 records |
| Arbitrage LLM | `gemma4:31b-cloud` (Ollama :11435), temp 0.0, timeout 600 s — section 3 |

Valeurs générées avec:
```bash
# classification (une langue à la fois, ou toutes sans --language)
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_embedding_ids.json \
  --split-eval [--language fr|ar|dr] --sample 50 --seed 42 --ratio 0.8

# recherche
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_embedding_ids.json \
  --retrieval-eval --language fr --seed 42 --ratio 0.8
```

> Le chargement pré-calculé réindexe le `.npy` 4000×384 sur le sous-ensemble d'entraînement
> (≈3200) via les ids ; seul le slice `kb/` (33 records) est encodé à l'exécution
> (`embeddings précalculés chargés, emb=(3233, 384)` sur stderr). Un fichier d'alignement
> dont la forme ne matche pas `n_hist` n'est plus un obstacle à la réutilisation.

---

## 1. Métriques de recherche (retrieval)

Relevance: `complaint_type` correspondant = 1.0, administration seule = 0.5.

| Métrique | Valeur |
|---|---|
| MRR | **0.9906** |
| MAP | 0.4174 |
| nDCG | **0.9499** |
| Precision@1 | **1.0000** |
| Recall@5 | 0.1369 |
| Hits@1 | **0.9812** |
| Hits@5 | 1.0000 |
| n_test | 266 |
| n_train | 430 (fr) |

> Note: MAP et Recall@5 sont bas car le corpus contient de nombreuses plaintes quasi
> identiques du même type → le dénominateur du rappel (nombre de documents du même type
> dans l'ensemble d'entraînement) est très grand. P@1, Hits@1 et MRR ≈ 1 restent les
> signaux les plus pertinents.

### Ablation (ancien corpus `data_reclamation.csv` 500 lignes, seed 42, ratio 0.8, SentenceTransformers)

| Variante | MRR | nDCG | P@1 | R@5 |
|---|---|---|---|---|
| hybride | 0.803 | 0.828 | 0.941 | 0.168 |
| **bm25_seul** | **0.885** | **0.850** | **1.000** | **0.201** |
| semantique_seul | 0.720 | 0.800 | 0.901 | 0.165 |

> BM25 seul battait la fusion RRF sur ce corpus très répétitif. À re-tester sur le corpus
> 4000 (run aborted).

---

## 2. Métriques de classification

### Global (fr, n=266)

| Cible | accuracy | macro-P | macro-R | macro-F1 | w-P | w-R | w-F1 |
|---|---|---|---|---|---|---|---|
| complaint_type | **0.9774** | 0.9786 | 0.9768 | **0.9771** | 0.9783 | 0.9774 | **0.9774** |
| administration | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 1.0000 | 1.0000 |
| service | 0.9962 | — | — | — | — | — | — |

### Historique global

| Métrique | Valeur |
|---|---|
| Exact match (triplet) | **0.9774** |
| Accuracy administration | 1.0000 |
| Accuracy complaint_type | 0.9774 |
| Accuracy service | 0.9962 |
| Coverage accepté | 0.9699 |
| Taux review | 0.0301 |

### Sous-ensemble `accepted_only` (n=258)

| Cible | accuracy | macro-F1 | weighted-F1 |
|---|---|---|---|
| complaint_type | **0.9961** | **0.9950** | **0.9960** |
| administration | 1.0000 | 1.0000 | 1.0000 |
| service | — | — | — |

> Les décisions acceptées sont quasi parfaites (0.996) : le gate confiance + consensus
> top-2 filtre efficacement les erreurs.

### Par langue (échantillon 50, seed 42, ratio 0.8)

Pipeline entraîné sur le même split train (≈3200) ; `--language X` restreint le test à la
langue X puis `--sample 50` prélève 50 plaintes.

| Langue | n | Exact triplet | Admin acc | Type acc | Service acc | Coverage accepté | macro-F1 type | w-F1 type |
|---|---|---|---|---|---|---|---|---|
| **ar** | 50 | **0.94** | 1.0000 | **0.94** | 1.0000 | 0.90 | 0.9506 | 0.9400 |
| **fr** | 50 | **0.96** | 1.0000 | **0.96** | 0.98 | 0.92 | 0.9626 | 0.9594 |
| **dr** | 50 | 0.72 | 0.96 | 0.72 | 0.84 | 0.74 | 0.5966 | 0.7246 |

> Le darija est clairement plus difficile (triplet 0.72, macro-F1 0.60, 26% de review) —
> probablement du vocabulaire dialectal mal couvert par les embeddings multilingues. Sur
> `accepted_only` le darija remonte à 0.89 de type accuracy (n=37) : le gate garde bien les
> cas incertains pour review.

### Global multilingue (échantillon 50, toutes langues)

| Métrique | Valeur |
|---|---|
| Exact match (triplet) | **0.90** |
| Accuracy administration | 1.0000 |
| Accuracy complaint_type | 0.90 |
| Accuracy service | 0.94 |
| Coverage accepté | 0.86 |
| macro-F1 (complaint_type) | 0.8967 |
| weighted-F1 (complaint_type) | 0.9013 |
| `accepted_only` type accuracy (n=43) | 1.0000 |
| Répartition par langue | ar 16 / dr 17 / fr 17 |

> `accepted_only` est parfait (n=43, toutes cibles à 1.0). Les erreurs sont concentrées sur
> les 7 cas rejetés (dr 4 / fr 3), cohérent avec le diagnostic darija.

### Latence (par échantillon de 50)

La latence est mesurée par `time.perf_counter()` autour de `pipeline.run()` (sans LLM).

| Run | n | total_s | mean_s | p50_s | p95_s | max_s |
|---|---|---|---|---|---|---|
| global (toutes langues) | 50 | 10.116 | 0.202 | 0.206 | 0.221 | 0.232 |
| ar | 50 | 16.301 | 0.326 | 0.298 | 0.540 | 0.595 |
| fr | 50 | 18.308 | 0.366 | 0.354 | 0.567 | 0.714 |
| dr | 50 | 9.926 | 0.199 | 0.201 | 0.216 | 0.218 |

> Variation ar/fr vs dr/global : les échantillons ar/fr contiennent des cas plus longs
> (p95 ~ 0.55 s vs ~ 0.22 s). En ordre de grandeur, le classement prend ~0.2–0.4 s / plainte.

---

## 3. Avec arbitrage LLM (`gemma4:31b-cloud`)

Mêmes splits et échantillons que sans LLM (même seed/sample → mêmes plaintes), mais
décision finale rendue par l'arbitre LLM au lieu du classifieur purement statistique.
Le LLM reçoit la plainte + l'ontologie + les candidats du retriever, et rend le triplet
en JSON (validation ontologique côté code).

```bash
env PYTHONPATH= .venv/bin/python -m rac_scms.main \
  --historical corpus_metadata.json --kb-dir kb \
  --embedding-file corpus_embeddings.npy --embedding-ids-file corpus_embedding_ids.json \
  --use-llm --llm-model gemma4:31b-cloud --llm-base-url http://localhost:11435 --llm-timeout 600 \
  --split-eval [--language fr|ar|dr] --sample 50 --seed 42 --ratio 0.8
```

> Nécessite `--llm-timeout 600` : le timeout par défaut (120 s) est trop court pour ce
> modèle cloud (un appel a expiré sur un run de 50). Résultats par run dans
> `eval_dr_llm.json` / `eval_ar_llm.json` / `eval_fr_llm.json` / `eval50_global_llm.json`.

### Par langue (échantillon 50)

| Langue | n | Exact triplet | Admin acc | Type acc | Service acc | Coverage accepté | macro-F1 type | w-F1 type |
|---|---|---|---|---|---|---|---|---|
| **ar** | 50 | **1.0000** | 1.0000 | **1.0000** | 1.0000 | 1.00 | 1.0000 | 1.0000 |
| **fr** | 50 | **1.0000** | 1.0000 | **1.0000** | 1.0000 | 1.00 | 1.0000 | 1.0000 |
| **dr** | 50 | **0.92** | 1.0000 | 0.92 | 1.0000 | 1.00 | 0.8575 | 0.9189 |

### Global multilingue (échantillon 50)

| Métrique | Valeur |
|---|---|
| Exact match (triplet) | **0.98** |
| Accuracy administration | 1.0000 |
| Accuracy complaint_type | 0.98 |
| Accuracy service | 1.0000 |
| Coverage accepté | 1.0000 |
| macro-F1 (complaint_type) | 0.9744 |
| weighted-F1 (complaint_type) | 0.98 |
| Répartition par langue | ar 16/16, fr 17/17, dr 16/17 |

> Seul échec : 1 darija sur 17 (type accuracy dr 0.9412). `accepted_only` == overall car
> le LLM accepte tout (coverage 1.0).

### Latence LLM (échantillon de 50)

| Run | n | total_s | mean_s | p50_s | p95_s | max_s |
|---|---|---|---|---|---|---|
| global | 50 | 48.756 | 0.975 | 0.933 | 1.251 | 1.608 |
| ar | 50 | 51.848 | 1.037 | 0.949 | 1.594 | 2.568 |
| fr | 50 | 49.570 | 0.991 | 0.920 | 1.428 | 2.157 |
| dr | 50 | 55.394 | 1.108 | 0.974 | 1.725 | 2.975 |

### Comparaison LLM vs sans LLM

| Langue | Triplet sans LLM | Triplet avec LLM | Coverage sans LLM | Coverage avec LLM | Latence sans LLM (mean_s) | Latence avec LLM (mean_s) |
|---|---|---|---|---|---|---|
| dr | 0.72 | **0.92** | 0.74 | **1.00** | 0.199 | 1.108 |
| ar | 0.94 | **1.0000** | 0.90 | **1.00** | 0.326 | 1.037 |
| fr | 0.96 | **1.0000** | 0.92 | **1.00** | 0.366 | 0.991 |
| global | 0.90 | **0.98** | 0.86 | **1.00** | 0.202 | 0.975 |

> L'arbitre LLM corrige la faiblesse darija (0.72 → 0.92) et mono-langues quasi parfaites
> (1.0). Coût : latence × 3–5 (≈1 s/plainte), dépendance au serveur Ollama, et le gate de
> confiance ne rejette plus rien (coverage 1.0) — à trancher selon le besoin métier
> (tout-automatique vs garde humaine).

---

## 4. Notes

- `zero_division=0` (classes rares/absentes → 0, jamais de crash).
- La prédiction `UNKNOWN` est traitée comme une classe à part (échec systématique).
- Métriques par langue : générées avec `--split-eval --sample 50 --language X` (section
  « Par langue ») ; le run global `--split-eval` complet (≈800 requêtes) reste coûteux à
  régénérer avec l'ensemble du test, d'où l'échantillonnage stratifié `--sample 50`.
- Anciens résultats (corpus `data_reclamation.csv` 500, maintenant remplacé par le corpus 4000):
  - TF-IDF toutes langues: triplet 0.832, admin 1.0, service 0.911, coverage 0.64
  - SentenceTransformers fr: triplet 0.879, admin 1.0, service 0.970, coverage 0.61