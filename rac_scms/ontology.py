from .models import Candidate, Ontology, Decision

def is_valid_triplet(ontology: Ontology, administration: str, service: str, complaint_type: str) -> bool:
    if administration not in ontology.allowed:
        return False
    if service not in ontology.allowed[administration]:
        return False
    return complaint_type in ontology.allowed[administration][service]

def filter_candidates_by_ontology(candidates: list[Candidate], ontology: Ontology) -> list[Candidate]:
    filtered = []
    for c in candidates:
        if c.administration and c.service and c.complaint_type:
            if is_valid_triplet(ontology, c.administration, c.service, c.complaint_type):
                filtered.append(c)
        else:
            # keep partial metadata; can still help context
            filtered.append(c)
    return filtered

def validate_decision(decision: Decision, ontology: Ontology) -> bool:
    return is_valid_triplet(ontology, decision.administration, decision.service, decision.complaint_type)