from rac_scms.llm import _extract_json, build_classification_prompt
from rac_scms.models import ComplaintInput, Candidate, Ontology

def test_extract_json_plain():
    assert _extract_json('{"a": 1}') == {"a": 1}

def test_extract_json_with_surrounding_text():
    assert _extract_json('Voici le resultat:\n```json\n{"administration": "srm"}\n```') == {"administration": "srm"}

def test_extract_json_picks_first_object():
    data = _extract_json('intro {"x": 1} suite')
    assert data == {"x": 1}

def test_build_classification_prompt_contains_ontology_and_candidates():
    ont = Ontology(allowed={"srm": {"Distribution eau": ["qualite_eau", "coupure_eau"]}})
    c = Candidate(
        id="c1",
        source_corpus="historical",
        retriever_type="hybrid",
        text="eau trouble",
        administration="srm",
        service="Distribution eau",
        complaint_type="qualite_eau",
        score=0.8,
    )
    complaint = ComplaintInput(text="Mon eau est trouble")
    prompt = build_classification_prompt(complaint, [c], ont, 0.62)
    assert "srm / Distribution eau / qualite_eau, coupure_eau" in prompt
    assert "Mon eau est trouble" in prompt
    assert "0.62" in prompt