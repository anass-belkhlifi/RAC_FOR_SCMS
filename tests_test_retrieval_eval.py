import csv
import tempfile
from pathlib import Path

from rac_scms.config import AppConfig, RetrievalConfig
from rac_scms.data_loader import load_historical_csv
from rac_scms.evaluate import evaluate_samples, _classification_metrics
from rac_scms.kb_parser import derive_metadata_from_type, TYPE_TO_ADMIN, TYPE_TO_SERVICE
from rac_scms.pipeline import SCMSPipeline
from rac_scms.retrieval_eval import split_records, evaluate_retrieval
from rac_scms.models import HistoricalRecord, KnowledgeRecord


def _write_csv(path, header, rows):
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=header)
        w.writeheader()
        for r in rows:
            w.writerow(dict(zip(header, r)))
    return path


def test_type_derivation():
    assert derive_metadata_from_type("coupure_eau") == ("srm", "Distribution eau")
    assert derive_metadata_from_type("rembours_soins") == ("cnss", "Sante")
    assert derive_metadata_from_type("retard_annul") == ("oncf", "Voyage")
    assert derive_metadata_from_type("inconnu") == (None, None)
    assert TYPE_TO_ADMIN["panne_station_relev"] == "srm"
    assert TYPE_TO_SERVICE["apres_vente"] == "Commercial"


def test_load_historical_csv_new_schema():
    with tempfile.TemporaryDirectory() as tmp:
        p = _write_csv(
            str(Path(tmp) / "data.csv"),
            ["text_reclamation", "type_de_reclamation", "language"],
            [
                ["eau coupée depuis hier", "coupure_eau", "fr"],
                ["ربحت الماء", "coupure_eau", "ar"],
            ],
        )
        recs = load_historical_csv(p)
        assert len(recs) == 2
        assert recs[0].complaint_type == "coupure_eau"
        assert recs[0].administration == "srm"
        assert recs[0].service == "Distribution eau"
        assert recs[1].language == "ar"


def test_load_historical_csv_legacy_schema():
    with tempfile.TemporaryDirectory() as tmp:
        p = _write_csv(
            str(Path(tmp) / "data.csv"),
            ["id", "text", "administration", "service", "complaint_type"],
            [["h1", "test", "srm", "Distribution eau", "coupure_eau"]],
        )
        recs = load_historical_csv(p)
        assert len(recs) == 1
        assert recs[0].administration == "srm"


def test_split_records_stratified():
    recs = [HistoricalRecord(id=str(i), text="x", administration="srm" if i % 2 else "cnss",
                             service="s", complaint_type="t", language="fr") for i in range(100)]
    train, test = split_records(recs, ratio=0.8, seed=1)
    assert len(train) + len(test) == 100
    assert len(train) == 80, len(train)
    assert len(test) == 20
    # stratification: proportions of srm/cnss preserved
    assert sum(1 for r in test if r.administration == "srm") == 10


def test_evaluate_retrieval_tfidf():
    hist = [
        HistoricalRecord(id=f"h{i}", text=t, administration="srm", service="Distribution eau",
                         complaint_type="coupure_eau", language="fr")
        for i, t in enumerate(["coupure eau quartier", "interruption eau potable", "plus d'eau robinet",
                               "eau qui coule plus", "coupure deau nuit", "panne eau residence"])
    ]
    kn = [KnowledgeRecord(id="srm__coupure_eau", text="Coupure totale ou partielle d'eau potable.",
                          administration="srm", service="Distribution eau", complaint_type="coupure_eau")]
    cfg = RetrievalConfig(semantic_backend="tfidf")  # no model download in tests
    res = evaluate_retrieval(hist, kn, cfg, ratio=0.6, seed=0, ks=(1, 5))
    assert res["semantic_backend"] == "tfidf"
    assert "overall" in res and "by_language" in res
    allowed = ("recall@", "precision@", "mrr", "ndcg", "map", "hits@")
    assert all(k.startswith(allowed) for k in res["overall"])
    assert res["n_eval"] + res["n_train"] == len(hist)


def test_evaluate_retrieval_map_hits():
    hist = [
        HistoricalRecord(id=f"h{i}", text=t, administration="srm", service="Distribution eau",
                         complaint_type="coupure_eau", language="fr")
        for i, t in enumerate(["coupure eau quartier", "interruption eau potable", "plus d'eau robinet",
                               "eau qui coule plus", "coupure deau nuit", "panne eau residence"])
    ]
    kn = [KnowledgeRecord(id="srm__coupure_eau", text="Coupure totale ou partielle d'eau potable.",
                          administration="srm", service="Distribution eau", complaint_type="coupure_eau")]
    cfg = RetrievalConfig(semantic_backend="tfidf")
    res = evaluate_retrieval(hist, kn, cfg, ratio=0.6, seed=0, ks=(1, 5))
    overall = res["overall"]
    assert "map" in overall and "hits@1" in overall and "hits@5" in overall
    for k in ("map", "hits@1", "hits@5"):
        assert 0.0 <= overall[k] <= 1.0
    assert overall["hits@1"] <= overall["hits@5"]


def test_classification_metrics_values():
    perfect = _classification_metrics(["alloc_fam", "alloc_fam", "coupure_eau"],
                                      ["alloc_fam", "alloc_fam", "coupure_eau"])
    assert perfect["accuracy"] == 1.0
    assert perfect["macro_f1"] == 1.0 and perfect["weighted_f1"] == 1.0
    wrong = _classification_metrics(["alloc_fam", "alloc_fam", "coupure_eau"],
                                    ["coupure_eau", "coupure_eau", "alloc_fam"])
    assert wrong["accuracy"] == 0.0 and wrong["macro_f1"] == 0.0
    assert _classification_metrics([], []) is None


def test_evaluate_samples_metrics_block(tmp_path):
    hist = [
        HistoricalRecord(id=f"h{i}", text=t, administration="srm", service="Distribution eau",
                         complaint_type="coupure_eau", language="fr")
        for i, t in enumerate(["coupure eau quartier", "interruption eau potable", "plus d'eau robinet"])
    ]
    kb = tmp_path / "kb" / "srm"
    kb.mkdir(parents=True)
    (kb / "_admin.md").write_text("SRM", encoding="utf-8")
    (kb / "coupure_eau.md").write_text("Coupure d'eau potable.", encoding="utf-8")

    cfg = AppConfig()
    cfg.retrieval.semantic_backend = "tfidf"
    pipe = SCMSPipeline(kb_dir=str(tmp_path / "kb"), historical_records=hist, cfg=cfg)
    samples = [
        {"text": "coupure eau quartier", "language": "fr",
         "administration": "srm", "service": "Distribution eau", "complaint_type": "coupure_eau"},
        {"text": "plus d'eau robinet", "language": "fr",
         "administration": "srm", "service": "Distribution eau", "complaint_type": "coupure_eau"},
    ]
    res = evaluate_samples(pipe, samples)
    assert "metrics" in res
    assert {"complaint_type", "administration", "service", "accepted_only", "by_language"} <= set(res["metrics"])
    mt = res["metrics"]["complaint_type"]
    assert mt is not None and 0.0 <= mt["accuracy"] <= 1.0
    assert {"macro_f1", "weighted_f1", "macro_recall", "weighted_recall", "weighted_precision"} <= set(mt)