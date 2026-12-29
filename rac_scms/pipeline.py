from typing import List, Optional

from .config import AppConfig
from .models import ComplaintInput, Candidate, KnowledgeRecord, HistoricalRecord, Ontology
from .data_loader import (
    load_historical,
    load_historical_auto,
    load_kb_dir,
    load_knowledge,
    load_ontology,
)
from .retrieval import HybridRetriever
from .ontology import filter_candidates_by_ontology, validate_decision
from .classifier import RACClassifier
from .llm import RACLLMClassifier


class SCMSPipeline:
    def __init__(
        self,
        historical_path: Optional[str] = None,
        kb_dir: Optional[str] = None,
        knowledge_path: Optional[str] = None,
        ontology_path: Optional[str] = None,
        cfg: Optional[AppConfig] = None,
        historical_records: Optional[List[HistoricalRecord]] = None,
    ):
        self.cfg = cfg or AppConfig()

        historical: List[HistoricalRecord] = []
        if historical_records is not None:
            historical = historical_records
        elif historical_path:
            historical = load_historical_auto(historical_path)

        ontology: Optional[Ontology] = None
        knowledge: List[KnowledgeRecord] = []

        if kb_dir:
            knowledge, ontology = load_kb_dir(kb_dir)
        elif knowledge_path:
            knowledge = load_knowledge(knowledge_path)

        if ontology_path:
            ontology = load_ontology(ontology_path)

        if ontology is None:
            raise ValueError("An ontology is required: provide --kb-dir or --ontology")

        self.historical = historical
        self.knowledge = knowledge
        self.ontology = ontology
        self.retriever = HybridRetriever(historical, knowledge, self.cfg.retrieval)
        self.classifier = RACClassifier(self.cfg)
        self.llm_classifier = RACLLMClassifier(self.cfg) if self.cfg.llm.enabled else None

    def classifier_info(self) -> dict:
        llm = self.cfg.llm if self.llm_classifier is not None else None
        return {
            "provider": llm.provider if llm else "rules",
            "model": llm.model if llm else None,
            "semantic_backend": self.retriever.semantic_backend,
        }

    def run(self, complaint_text: str) -> dict:
        complaint = ComplaintInput(text=complaint_text)
        candidates: List[Candidate] = self.retriever.retrieve(complaint_text)
        filtered = filter_candidates_by_ontology(candidates, self.ontology)
        if self.llm_classifier is not None:
            decision = self.llm_classifier.decide(complaint, filtered, self.ontology)
        else:
            decision = self.classifier.decide(complaint, filtered, self.ontology)
        valid = validate_decision(decision, self.ontology)

        return {
            "complaint": complaint_text,
            "decision": decision.model_dump(),
            "classifier": self.classifier_info(),
            "valid_ontology": valid,
            "context": self.classifier.build_context(complaint, filtered),
            "candidates": [c.model_dump() for c in filtered],
        }
