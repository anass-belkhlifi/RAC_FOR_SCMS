import re
from pathlib import Path
from typing import List, Tuple

from .models import KnowledgeRecord, Ontology

SERVICE_MAP = {
    "srm": {
        "Distribution eau": [
            "qualite_eau", "coupure_eau", "infras_eau",
            "branch_casse", "eaux_pluviales", "reseau_casse",
        ],
        "Distribution elec": [
            "coupure_elec", "qualite_elec", "infras_elec",
        ],
        "Assainissement": [
            "debouchage", "creation_grille", "manque_reseau_assain", "manque_tampon",
            "retard_branch_assain", "vidange_fosse",
        ],
        "Facturation": ["fact_eau", "fact_elec"],
        "Infrastructure": [
            "affaissement", "refection", "panne_station_relev",
        ],
    },
    "cnss": {
        "Sante": ["affil_amo", "rembours_soins", "taux_rembours"],
        "Prestations familiales": ["alloc_fam"],
        "Prestations travail": ["ijdm", "indem_deces"],
        "Retraites": ["pension_retard"],
    },
    "oncf": {
        "Voyage": ["retard_annul", "qualite_serv"],
        "Commercial": ["billets_res", "apres_vente"],
        "Autres": ["objets_perdus"],
    },
}


def _build_type_maps():
    """Inverse SERVICE_MAP: type_code -> administration, type_code -> service."""
    type_to_admin = {}
    type_to_service = {}
    for admin, services in SERVICE_MAP.items():
        for service, codes in services.items():
            for code in codes:
                type_to_admin[code] = admin
                type_to_service[code] = service
    return type_to_admin, type_to_service


TYPE_TO_ADMIN, TYPE_TO_SERVICE = _build_type_maps()


def derive_metadata_from_type(type_code: str):
    """Return (administration, service) for a known type code, else (None, None)."""
    code = (type_code or "").strip().lower()
    admin = TYPE_TO_ADMIN.get(code)
    service = TYPE_TO_SERVICE.get(code)
    return admin, service


def _strip_yaml_frontmatter(text: str) -> Tuple[dict, str]:
    """Parse YAML-like frontmatter and return (meta, body)."""
    meta = {}
    if text.startswith("---"):
        end = text.find("\n---", 3)
        if end != -1:
            header = text[3:end]
            body = text[end + 4:].strip()
            for line in header.splitlines():
                if ":" in line:
                    key, _, val = line.partition(":")
                    meta[key.strip()] = val.strip()
            return meta, body
    return meta, text.strip()


def _parse_admin_file(path: Path, admin: str) -> KnowledgeRecord:
    meta, body = _strip_yaml_frontmatter(path.read_text(encoding="utf-8"))
    administration = meta.get("admin", admin)
    return KnowledgeRecord(
        id=f"{admin}__admin",
        text=body,
        administration=administration,
        service=None,
        complaint_type=None,
        type_label=None,
    )


def _parse_type_file(path: Path, admin: str) -> KnowledgeRecord:
    meta, body = _strip_yaml_frontmatter(path.read_text(encoding="utf-8"))
    administration = meta.get("admin", admin)
    type_code = meta.get("type_code") or path.stem.replace("type_", "")
    type_label = meta.get("type_label")
    service = None
    for srv, codes in SERVICE_MAP.get(admin, {}).items():
        if type_code in codes:
            service = srv
            break
    return KnowledgeRecord(
        id=f"{admin}__{type_code}",
        text=body,
        administration=administration,
        service=service,
        complaint_type=type_code,
        type_label=type_label,
    )


def build_ontology(admin_dirs: List[str]) -> Ontology:
    allowed: dict[str, dict[str, List[str]]] = {}
    for admin in admin_dirs:
        allowed[admin] = {}
        groups = SERVICE_MAP.get(admin, {})
        for service, codes in groups.items():
            allowed[admin][service] = list(codes)
    return Ontology(allowed=allowed)


def load_knowledge_from_dir(kb_path: str) -> Tuple[List[KnowledgeRecord], Ontology]:
    root = Path(kb_path)
    records: List[KnowledgeRecord] = []
    admin_dirs = [p.name for p in root.iterdir() if p.is_dir()]

    for admin_dir in sorted(admin_dirs):
        dir_path = root / admin_dir
        admin_file = dir_path / "_admin.md"
        if admin_file.exists():
            records.append(_parse_admin_file(admin_file, admin_dir))
        for md in sorted(dir_path.glob("*.md")):
            if md.name == "_admin.md":
                continue
            records.append(_parse_type_file(md, admin_dir))

    ontology = build_ontology(admin_dirs)
    return records, ontology
