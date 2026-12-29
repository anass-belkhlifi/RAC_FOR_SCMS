from rac_scms.models import Ontology, Candidate
from rac_scms.ontology import is_valid_triplet, filter_candidates_by_ontology

def test_ontology_validation():
    ont = Ontology(allowed={"A":{"S":["T"]}})
    assert is_valid_triplet(ont, "A", "S", "T")
    assert not is_valid_triplet(ont, "A", "S", "X")

def test_filter_candidates():
    ont = Ontology(allowed={"A":{"S":["T"]}})
    c1 = Candidate(id="1", source_corpus="historical", retriever_type="hybrid", text="x", administration="A", service="S", complaint_type="T")
    c2 = Candidate(id="2", source_corpus="historical", retriever_type="hybrid", text="x", administration="A", service="S", complaint_type="X")
    out = filter_candidates_by_ontology([c1, c2], ont)
    assert len(out) == 1
    assert out[0].id == "1"