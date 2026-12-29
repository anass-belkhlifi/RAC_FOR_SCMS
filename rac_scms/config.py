from dataclasses import dataclass, field
from typing import Optional

@dataclass
class RetrievalConfig:
    top_k_lexical: int = 8
    top_k_semantic: int = 8
    top_k_final: int = 10
    bm25_weight: float = 0.45
    semantic_weight: float = 0.55
    use_rrf: bool = True
    rrf_k: int = 60
    embedding_model: str = "paraphrase-multilingual-MiniLM-L12-v2"
    semantic_backend: str = "sentence_transformers"  # "sentence_transformers" | "tfidf"
    embedding_file: Optional[str] = None       # chemin .npy d'embeddings précalculés (corpus)
    embedding_ids_file: Optional[str] = None   # .json: liste d'id (ou objets {"id": ...}) alignée au .npy

@dataclass
class ConfidenceConfig:
    min_accept_confidence: float = 0.62

@dataclass
class LLMConfig:
    enabled: bool = False
    provider: str = "ollama"  # "ollama" | "groq"
    base_url: str = "http://localhost:11435"
    model: str = "qwen:latest"
    api_key: Optional[str] = None
    temperature: float = 0.0
    timeout: int = 120
    num_ctx: int = 4096
    json_format: bool = False

@dataclass
class AppConfig:
    retrieval: RetrievalConfig = field(default_factory=RetrievalConfig)
    confidence: ConfidenceConfig = field(default_factory=ConfidenceConfig)
    llm: LLMConfig = field(default_factory=LLMConfig)
