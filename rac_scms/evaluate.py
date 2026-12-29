import json
import time
from collections import defaultdict

from sklearn.metrics import accuracy_score, precision_score, recall_score, f1_score

from .pipeline import SCMSPipeline


def _score(d, gt):
    adm = int(d["administration"] == gt["administration"])
    typ = int(d["complaint_type"] == gt["complaint_type"])
    srv = (int(d["service"] == gt["service"]) if gt.get("service") else None)
    exact = 1 if (adm and typ and (srv if srv is not None else True)) else 0
    return {"adm": adm, "typ": typ, "srv": srv, "exact": exact, "accepted": int(d.get("status") == "accepted")}


def _avg(rows, key):
    vals = [r[key] for r in rows if r[key] is not None]
    return round(sum(vals) / len(vals), 4) if vals else None


def _report(group):
    if not group:
        return {
            "n": 0,
            "exact_match_triplet": None,
            "accuracy_administration": None,
            "accuracy_complaint_type": None,
            "accuracy_service": None,
            "coverage_accepted": None,
            "human_review_rate": None,
        }
    res = {
        "n": len(group),
        "exact_match_triplet": _avg(group, "exact"),
        "accuracy_administration": _avg(group, "adm"),
        "accuracy_complaint_type": _avg(group, "typ"),
        "coverage_accepted": _avg(group, "accepted"),
        "human_review_rate": 1 - _avg(group, "accepted"),
    }
    srv_rows = [r for r in group if r["srv"] is not None]
    res["accuracy_service"] = round(sum(r["srv"] for r in srv_rows) / len(srv_rows), 4) if srv_rows else None
    return res


def _classification_metrics(true, pred):
    """Accuracy + macro/weighted precision, recall, F1 (scikit-learn)."""
    if not true or not pred:
        return None
    try:
        return {
            "n": len(true),
            "accuracy": round(accuracy_score(true, pred), 4),
            "macro_precision": round(precision_score(true, pred, average="macro", zero_division=0), 4),
            "macro_recall": round(recall_score(true, pred, average="macro", zero_division=0), 4),
            "macro_f1": round(f1_score(true, pred, average="macro", zero_division=0), 4),
            "weighted_precision": round(precision_score(true, pred, average="weighted", zero_division=0), 4),
            "weighted_recall": round(recall_score(true, pred, average="weighted", zero_division=0), 4),
            "weighted_f1": round(f1_score(true, pred, average="weighted", zero_division=0), 4),
        }
    except ValueError:
        return None


_METRIC_TARGETS = ("complaint_type", "administration", "service")


def _targets_metrics(rows):
    out = {}
    for key in _METRIC_TARGETS:
        pool = rows if key != "service" else [r for r in rows if r["gold"].get("service")]
        out[key] = _classification_metrics(
            [r["gold"][key] for r in pool],
            [r["pred"][key] for r in pool],
        )
    return out


def _latency_block(durations) -> dict | None:
    """durations: list of (seconds, language). Returns latency stats or None."""
    if not durations:
        return None
    vals = [d for d, _ in durations]
    s = sorted(vals)
    def pct(p):
        k = (len(s) - 1) * p
        lo, hi = int(k), min(int(k) + 1, len(s) - 1)
        return s[lo] + (s[hi] - s[lo]) * (k - lo)
    def block(items):
        v = sorted(items)
        return {
            "n": len(v),
            "total_s": round(sum(v), 3),
            "mean_s": round(sum(v) / len(v), 3),
            "p50_s": round(pct(0.5), 3),
            "p95_s": round(pct(0.95), 3),
            "max_s": round(v[-1], 3),
        }
    by_lang = {}
    for lang in sorted({l for _, l in durations}):
        by_lang[lang] = block([d for d, l in durations if l == lang])
    return {"overall": block(vals), "per_language": by_lang}


def evaluate_samples(pipeline, samples):
    """samples: iterable of dicts {text, language, administration, service, complaint_type}."""
    rows = []
    durations = []
    for s in samples:
        t0 = time.perf_counter()
        d = pipeline.run(s["text"])["decision"]
        durations.append((time.perf_counter() - t0, s.get("language")))
        gt = {
            "administration": s.get("administration", ""),
            "service": s.get("service", "") or "",
            "complaint_type": s.get("complaint_type", ""),
        }
        if not gt["complaint_type"]:
            continue
        sc = _score(d, gt)
        sc["language"] = s.get("language")
        sc["pred"] = {
            "complaint_type": d["complaint_type"],
            "administration": d["administration"],
            "service": d["service"],
        }
        sc["gold"] = gt
        rows.append(sc)

    overall = _report(rows)
    by_lang = {}
    for lang in sorted({r["language"] for r in rows}):
        by_lang[lang] = _report([r for r in rows if r["language"] == lang])

    accepted_rows = [r for r in rows if r["accepted"]]
    metrics = {
        **_targets_metrics(rows),
        "accepted_only": _targets_metrics(accepted_rows),
        "by_language": {
            lang: _targets_metrics([r for r in rows if r["language"] == lang])
            for lang in sorted({r["language"] for r in rows})
        },
    }
    return {
        "overall": overall,
        "by_language": by_lang,
        "metrics": metrics,
        "latency": _latency_block(durations),
    }


def evaluate(pipeline: SCMSPipeline, labeled_path: str):
    with open(labeled_path, "r", encoding="utf-8") as f:
        data = json.load(f)
    samples = [{"text": row["text"], "language": row.get("language"), **row.get("label", {})} for row in data]
    return evaluate_samples(pipeline, samples)