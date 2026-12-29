import json
import os
import re
import sys
import warnings
import numpy as np
from typing import List
from rank_bm25 import BM25Okapi
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity
from .models import Candidate, HistoricalRecord, KnowledgeRecord
from .config import RetrievalConfig

def tok(text: str):
    return re.findall(r"\w+", text.lower())

class HybridRetriever:
    def __init__(self, historical: List[HistoricalRecord], knowledge: List[KnowledgeRecord], cfg: RetrievalConfig):
        self.cfg = cfg
        self.hist = historical
        self.kn = knowledge
        self.semantic_backend = None

        self.docs = []
        for h in historical:
            self.docs.append({
                "id": h.id, "source": "historical", "text": h.text,
                "administration": h.administration, "service": h.service, "complaint_type": h.complaint_type
            })
        for k in knowledge:
            self.docs.append({
                "id": k.id, "source": "knowledge", "text": k.text,
                "administration": k.administration, "service": k.service, "complaint_type": k.complaint_type
            })

        self.corpus_tokens = [tok(d["text"]) for d in self.docs]
        self.bm25 = BM25Okapi(self.corpus_tokens)

        self._init_semantic()

    def _init_semantic(self):
        if self.cfg.semantic_backend == "sentence_transformers":
            self.semantic_backend = self._init_sentence_transformer()
        if self.semantic_backend is None:
            self.semantic_backend = self._init_tfidf()

    def _init_sentence_transformer(self):
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError:
            warnings.warn(
                "sentence-transformers non installe — repli sur le backend TF-IDF. "
                "Installez-le avec: pip install sentence-transformers"
            )
            return None
        try:
            model = SentenceTransformer(self.cfg.embedding_model)
            precomp = self._load_precomputed_embeddings(model)
            if precomp is not None:
                self.embedder = model
                self.embeddings = precomp
                print(
                    f"[retrieval] embeddings précalculés chargés, emb={self.embeddings.shape}",
                    file=sys.stderr,
                )
                return "sentence_transformers"
            texts = [d["text"] for d in self.docs]
            self.embedder = model
            self.embeddings = np.asarray(
                model.encode(texts, normalize_embeddings=True, show_progress_bar=False)
            )
            print(f"[retrieval] backend semantique: sentence_transformers ({self.cfg.embedding_model}), emb={self.embeddings.shape}", file=sys.stderr)
            return "sentence_transformers"
        except Exception as e:
            warnings.warn(f"Echec de chargement du modele d'embedding ({e}) — repli sur le backend TF-IDF.")
            return None

    def _load_precomputed_embeddings(self, model) -> np.ndarray | None:
        """Load precomputed corpus embeddings (.npy), computing only the knowledge slice."""
        if not self.cfg.embedding_file:
            return None
        n_hist = len(self.hist)
        arr = np.load(self.cfg.embedding_file, allow_pickle=False).astype(np.float32)
        if arr.ndim != 2:
            warnings.warn(f"Fichier d'embeddings invalide: {arr.shape} — calcul complet.")
            return None
        if self.cfg.embedding_ids_file and os.path.exists(self.cfg.embedding_ids_file):
            ids = json.load(open(self.cfg.embedding_ids_file, encoding="utf-8"))
            if ids and isinstance(ids[0], dict):
                ids = [m.get("id") for m in ids]
            id_to_row = {str(idv): i for i, idv in enumerate(ids)}
            hist_ids = [h.id for h in self.hist]
            if all(str(idv) in id_to_row for idv in hist_ids):
                rows = np.array([id_to_row[str(idv)] for idv in hist_ids])
                if len(set(rows)) != len(rows):
                    warnings.warn("Ids dupliqués dans le fichier d'alignement — calcul complet.")
                    return None
                arr = arr[rows]
            else:
                warnings.warn("Ids du corpus non couverts par le fichier d'alignement — calcul complet.")
                return None
        elif arr.shape[0] != n_hist:
            warnings.warn(f"Fichier d'embeddings incompatible: {arr.shape} != (n_historical={n_hist}, d) — calcul complet.")
            return None
        norm = np.linalg.norm(arr, axis=1, keepdims=True)
        arr = arr / (norm + 1e-9)
        if self.kn and n_hist < len(self.docs):
            kn_emb = np.asarray(
                model.encode([d["text"] for d in self.docs[n_hist:]], normalize_embeddings=True, show_progress_bar=False)
            )
            return np.vstack([arr, kn_emb])
        return arr

    def _init_tfidf(self):
        self.vectorizer = TfidfVectorizer(ngram_range=(1, 2), min_df=1)
        self.X = self.vectorizer.fit_transform([d["text"] for d in self.docs])
        print(f"[retrieval] backend semantique: tfidf (secours), X={self.X.shape}", file=sys.stderr)
        return "tfidf"

    def _semantic_scores(self, query: str) -> np.ndarray:
        if self.semantic_backend == "sentence_transformers":
            q = np.asarray(self.embedder.encode([query], normalize_embeddings=True, show_progress_bar=False))
            return (q @ self.embeddings.T)[0]
        q_vec = self.vectorizer.transform([query])
        return cosine_similarity(q_vec, self.X)[0]

    def retrieve(self, query: str, signals=("bm25", "semantic")) -> List[Candidate]:
        q_tokens = tok(query)
        bm25_scores = np.array(self.bm25.get_scores(q_tokens), dtype=float)
        sem_scores = self._semantic_scores(query)

        bm25_norm = (bm25_scores - bm25_scores.min()) / (bm25_scores.max() - bm25_scores.min() + 1e-9)
        sem_norm = (sem_scores - sem_scores.min()) / (sem_scores.max() - sem_scores.min() + 1e-9)

        has_bm25 = "bm25" in signals
        has_sem = "semantic" in signals

        if self.cfg.use_rrf and has_bm25 and has_sem:
            bm25_rank = np.argsort(-bm25_norm)
            sem_rank = np.argsort(-sem_norm)
            r_bm = np.empty_like(bm25_rank); r_bm[bm25_rank] = np.arange(len(bm25_rank))
            r_se = np.empty_like(sem_rank); r_se[sem_rank] = np.arange(len(sem_rank))
            final = 1/(self.cfg.rrf_k + r_bm + 1) + 1/(self.cfg.rrf_k + r_se + 1)
        elif has_bm25 and not has_sem:
            final = bm25_norm
        elif has_sem and not has_bm25:
            final = sem_norm
        else:
            final = self.cfg.bm25_weight * bm25_norm + self.cfg.semantic_weight * sem_norm

        fmin, fmax = final.min(), final.max()
        final = (final - fmin) / (fmax - fmin + 1e-9)

        idx = np.argsort(-final)[: self.cfg.top_k_final]
        out = []
        for i in idx:
            d = self.docs[i]
            out.append(Candidate(
                id=d["id"],
                source_corpus=d["source"],
                retriever_type="hybrid",
                text=d["text"],
                administration=d.get("administration"),
                service=d.get("service"),
                complaint_type=d.get("complaint_type"),
                score=float(final[i]),
                bm25_score=float(bm25_norm[i]),
                semantic_score=float(sem_norm[i]),
            ))
        return out