from collections import defaultdict
from dataclasses import replace
from typing import List, Tuple, Dict

import numpy as np

from .config import RetrievalConfig
from .models import HistoricalRecord, KnowledgeRecord
from .retrieval import HybridRetriever


def split_records(
    records: List[HistoricalRecord],
    ratio: float = 0.8,
    seed: int = 42,
) -> Tuple[List[HistoricalRecord], List[HistoricalRecord]]:
    """Stratified split by (administration, language)."""
    rng = np.random.default_rng(seed)
    groups: Dict[tuple, list] = defaultdict(list)
    for rec in records:
        groups[(rec.administration, rec.language)].append(rec)
    train, test = [], []
    for items in groups.values():
        idx = rng.permutation(len(items))
        n_train = int(round(len(items) * ratio))
        train.extend([items[i] for i in idx[:n_train]])
        test.extend([items[i] for i in idx[n_train:]])
    return train, test


def _grade(candidate, query) -> float:
    """1.0 type match, 0.5 admin-only match, 0 otherwise."""
    if candidate.complaint_type and candidate.complaint_type == query.complaint_type:
        return 1.0
    if candidate.administration and candidate.administration == query.administration:
        return 0.5
    return 0.0


def _query_metrics(graded, full_hits, rel_total, k_max, ks) -> dict:
    metrics = {}
    for k in ks:
        metrics[f"recall@{k}"] = sum(full_hits[:k]) / rel_total if rel_total else 0.0
        metrics[f"precision@{k}"] = sum(1 for g in graded[:k] if g > 0) / k
    first = next((i for i, v in enumerate(full_hits) if v > 0), None)
    metrics["mrr"] = 1.0 / (first + 1) if first is not None else 0.0
    for k in (1, 5):
        metrics[f"hits@{k}"] = int(any(full_hits[:k]))
    prec_sum, hits_seen = 0.0, 0
    for i, v in enumerate(full_hits):
        if v > 0:
            hits_seen += 1
            prec_sum += hits_seen / (i + 1)
    metrics["map"] = prec_sum / rel_total if rel_total else 0.0
    dcg = sum(g / np.log2(i + 2) for i, g in enumerate(graded[:k_max]))
    idcg = sum(sorted(graded, reverse=True)[i] / np.log2(i + 2) for i in range(min(k_max, len(graded))))
    metrics["ndcg"] = dcg / idcg if idcg > 0 else 0.0
    return metrics


def evaluate_retrieval(
    historical: List[HistoricalRecord],
    knowledge: List[KnowledgeRecord],
    cfg: RetrievalConfig,
    ratio: float = 0.8,
    seed: int = 42,
    ks: Tuple[int, ...] = (1, 5, 10),
    signals=("bm25", "semantic"),
) -> dict:
    eval_cfg = replace(cfg, top_k_final=max(ks) + 10)
    train, test = split_records(historical, ratio, seed)
    retriever = HybridRetriever(train, knowledge, eval_cfg)

    relevant_total = {}
    for doc in retriever.docs:
        t = doc.get("complaint_type")
        if t:
            relevant_total[t] = relevant_total.get(t, 0) + 1

    per_query = []
    for q in test:
        cands = retriever.retrieve(q.text, signals=signals)
        graded = [_grade(c, q) for c in cands]
        full = [1.0 if g == 1.0 else 0.0 for g in graded]
        rel_total = relevant_total.get(q.complaint_type, 0)
        metrics = _query_metrics(graded, full, rel_total, max(ks), ks)
        metrics["_language"] = q.language
        metrics["_admin"] = q.administration
        per_query.append(metrics)

    def avg(items):
        out = {}
        for key, val in items.items():
            if key.startswith("_"):
                continue
            out[key] = round(sum(val) / len(val), 4) if val else 0.0
        return out

    overall = defaultdict(list)
    by_lang = defaultdict(lambda: defaultdict(list))
    for m in per_query:
        for key, val in m.items():
            if key.startswith("_"):
                continue
            overall[key].append(val)
            by_lang[m["_language"]][key].append(val)

    return {
        "n_eval": len(test),
        "n_train": len(train),
        "ratio": ratio,
        "seed": seed,
        "signals": list(signals),
        "semantic_backend": retriever.semantic_backend,
        "overall": avg(dict(overall)),
        "by_language": {lang: avg(dict(v)) for lang, v in sorted(by_lang.items())},
    }


def ablate_retrieval(
    historical: List[HistoricalRecord],
    knowledge: List[KnowledgeRecord],
    cfg: RetrievalConfig,
    ratio: float = 0.8,
    seed: int = 42,
    ks: Tuple[int, ...] = (1, 5, 10),
) -> dict:
    variants = {
        "hybrid": ("bm25", "semantic"),
        "bm25_seul": ("bm25",),
        "semantique_seul": ("semantic",),
    }
    return {
        name: evaluate_retrieval(historical, knowledge, cfg, ratio, seed, ks, sig)
        for name, sig in variants.items()
    }