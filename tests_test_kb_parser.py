from rac_scms.kb_parser import (
    _strip_yaml_frontmatter,
    _parse_admin_file,
    _parse_type_file,
    build_ontology,
    SERVICE_MAP,
)

ADMIN_MD = """---
admin: srm
nom_complet: Société Régionale Multiservices
---

# SRM
Description générale
- Responsabilité A
- Responsabilité B
"""

TYPE_MD = """---
admin: srm
type_code: qualite_eau
type_label: Qualité de l'eau
---

## Périmètre
Concerne l'eau trouble.
"""

def test_strip_yaml_frontmatter():
    meta, body = _strip_yaml_frontmatter(ADMIN_MD)
    assert meta["admin"] == "srm"
    assert "# SRM" in body

def test_parse_type_file_assigns_service():
    from pathlib import Path
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        p = Path(tmp) / "qualite_eau.md"
        p.write_text(TYPE_MD, encoding="utf-8")
        rec = _parse_type_file(p, "srm")
        assert rec.administration == "srm"
        assert rec.service == "Distribution eau"
        assert "qualite_eau" in rec.complaint_type

def test_build_ontology_matches_service_map():
    ont = build_ontology(list(SERVICE_MAP.keys()))
    for admin, services in SERVICE_MAP.items():
        assert admin in ont.allowed
        for service, codes in services.items():
            assert set(ont.allowed[admin][service]) == set(codes)