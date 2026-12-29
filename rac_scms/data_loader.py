import json
import csv
from pathlib import Path
from typing import List, Tuple
from .models import HistoricalRecord, KnowledgeRecord, Ontology
from .kb_parser import load_knowledge_from_dir, derive_metadata_from_type

def _read_json(path: str):
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)

def load_historical(path: str) -> List[HistoricalRecord]:
    data = _read_json(path)
    return [HistoricalRecord(**x) for x in data]

def load_historical_csv(path: str) -> List[HistoricalRecord]:
    records = []
    with open(path, "r", encoding="utf-8", newline="") as f:
        reader = csv.DictReader(f)
        if not reader.fieldnames:
            return records
        if "text" in reader.fieldnames:
            text_col, type_col, admin_col = "text", "complaint_type", "administration"
            lang_col = "language" if "language" in reader.fieldnames else None
        else:
            text_col = "text_reclamation"
            type_col = "type_de_reclamation"
            admin_col = "admin"
            lang_col = "language" if "language" in reader.fieldnames else None
        for i, row in enumerate(reader):
            text = (row.get(text_col, "") or "").strip()
            ctype = (row.get(type_col, "") or "").strip().lower()
            if not text or not ctype:
                continue
            derived_admin, derived_service = derive_metadata_from_type(ctype)
            administration = (row.get(admin_col, "") or "").strip() or (derived_admin or "")
            service = derived_service or ""
            language = (row.get(lang_col) or "").strip() if lang_col else None
            records.append(HistoricalRecord(
                id=row.get("id") or str(i),
                text=text,
                administration=administration,
                service=service,
                complaint_type=ctype,
                language=language or None,
            ))
    return records

def load_corpus_json(path: str) -> List[HistoricalRecord]:
    """Load a labeled corpus with the schema {id, text_reclamation, type_de_reclamation, admin, language, ...}."""
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    records = []
    for i, row in enumerate(data):
        text = (row.get("text_reclamation") or row.get("text") or "").strip()
        ctype = (row.get("type_de_reclamation") or row.get("complaint_type") or "").strip().lower()
        if not text or not ctype:
            continue
        derived_admin, derived_service = derive_metadata_from_type(ctype)
        administration = (row.get("admin") or row.get("administration") or "").strip() or (derived_admin or "")
        service = derived_service or ""
        language = (row.get("language") or "").strip() or None
        records.append(HistoricalRecord(
            id=str(row.get("id") or f"rec_{i}"),
            text=text,
            administration=administration,
            service=service,
            complaint_type=ctype,
            language=language,
        ))
    return records


def load_historical_auto(path: str) -> List[HistoricalRecord]:
    if path.endswith(".csv"):
        return load_historical_csv(path)
    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)
    if isinstance(data, list) and data and isinstance(data[0], dict):
        first_row = data[0]
        if any(k in first_row for k in ("text_reclamation", "type_de_reclamation", "admin")):
            return load_corpus_json(path)
    return load_historical(path)


def load_knowledge(path: str) -> List[KnowledgeRecord]:
    data = _read_json(path)
    return [KnowledgeRecord(**x) for x in data]

def load_kb_dir(kb_path: str) -> Tuple[List[KnowledgeRecord], Ontology]:
    return load_knowledge_from_dir(kb_path)

def load_ontology(path: str) -> Ontology:
    data = _read_json(path)
    return Ontology(**data)