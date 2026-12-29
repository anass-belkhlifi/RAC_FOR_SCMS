from typing import List
from .models import Candidate, Decision, ComplaintInput
from .ontology import is_valid_triplet
from .config import AppConfig

class RACClassifier:
    def __init__(self, cfg: AppConfig):
        self.cfg = cfg

    def build_context(self, complaint: ComplaintInput, candidates: List[Candidate]) -> str:
        lines = [f"Reclamation: {complaint.text}", "Candidates:"]
        for c in candidates:
            lines.append(
                f"- [{c.source_corpus}] {c.text[:180]} | "
                f"{c.administration}/{c.service}/{c.complaint_type} | score={c.score:.3f}"
            )
        return "\n".join(lines)

    def decide(self, complaint: ComplaintInput, candidates: List[Candidate], ontology) -> Decision:
        # baseline arbitration: pick best ontology-compatible labeled candidate
        for c in candidates:
            if c.administration and c.service and c.complaint_type:
                if is_valid_triplet(ontology, c.administration, c.service, c.complaint_type):
                    conf = min(1.0, 0.55 + 0.45 * c.score)
                    consensus = any(
                        d.complaint_type and d.complaint_type == c.complaint_type
                        for d in candidates[1:3]
                    )
                    status = "accepted" if conf >= self.cfg.confidence.min_accept_confidence and consensus else "requires_human_review"
                    return Decision(
                        administration=c.administration,
                        service=c.service,
                        complaint_type=c.complaint_type,
                        confidence=conf,
                        status=status,
                        explanation="Selected highest-ranked ontology-compatible candidate%s."
                        % (" with retrieval consensus" if consensus else " without retrieval consensus"),
                    )

        return Decision(
            administration="UNKNOWN",
            service="UNKNOWN",
            complaint_type="UNKNOWN",
            confidence=0.2,
            status="requires_human_review",
            explanation="No ontology-compatible labeled candidate found."
        )