from typing import List, Optional, Literal
from pydantic import BaseModel, Field

class ComplaintInput(BaseModel):
    text: str

class HistoricalRecord(BaseModel):
    id: str
    text: str
    administration: str
    service: str
    complaint_type: str
    language: Optional[str] = None

class KnowledgeRecord(BaseModel):
    id: str
    text: str
    administration: Optional[str] = None
    service: Optional[str] = None
    complaint_type: Optional[str] = None
    type_label: Optional[str] = None

class Candidate(BaseModel):
    id: str
    source_corpus: Literal["historical", "knowledge"]
    retriever_type: Literal["bm25", "semantic", "hybrid"]
    text: str
    administration: Optional[str] = None
    service: Optional[str] = None
    complaint_type: Optional[str] = None
    score: float = 0.0
    bm25_score: float = 0.0
    semantic_score: float = 0.0

class Decision(BaseModel):
    administration: str
    service: str
    complaint_type: str
    confidence: float = Field(ge=0.0, le=1.0)
    status: Literal["accepted", "requires_human_review"]
    explanation: Optional[str] = None

class Ontology(BaseModel):
    # mapping admin -> service -> [complaint types]
    allowed: dict[str, dict[str, List[str]]]