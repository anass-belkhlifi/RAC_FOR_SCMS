import argparse
import os
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from .config import AppConfig, LLMConfig
from .pipeline import SCMSPipeline


class ComplaintRequest(BaseModel):
    text: str = Field(min_length=1, max_length=20000)
    language: str | None = None


class BatchRequest(BaseModel):
    items: list[ComplaintRequest]


class AppState:
    pipeline: SCMSPipeline | None = None
    cfg: AppConfig | None = None


def _portal_settings(mode: str) -> None:
    """Only the RAC process reads the project settings, never Vite or Spring."""
    if mode == "offline":
        os.environ.update(RAC_USE_LLM="0", RAC_SEMANTIC_BACKEND="tfidf",
                          RAC_HISTORICAL="corpus_metadata.json", RAC_KB_DIR="kb")
        return
    if mode != "groq":
        raise ValueError("RAC_PORTAL_MODE must be groq or offline")
    from dotenv import dotenv_values

    settings = dotenv_values(Path(__file__).resolve().parents[1] / ".env")
    for key, value in settings.items():
        if value is not None and key != "RAC_PORTAL_MODE" and (
            key.startswith("RAC_") or key in {"GROQ_MODEL", "GROQ_API_KEY"}
        ):
            os.environ[key] = value
    os.environ.setdefault("RAC_USE_LLM", "1")
    os.environ.setdefault("RAC_LLM_PROVIDER", "groq")
    os.environ.setdefault("RAC_HISTORICAL", "corpus_metadata.json")


def _config_from_env() -> AppConfig:
    mode = os.getenv("RAC_PORTAL_MODE")
    if mode:
        _portal_settings(mode)
    cfg = AppConfig()
    if os.getenv("RAC_USE_LLM") in {"1", "true", "yes"}:
        provider = os.getenv("RAC_LLM_PROVIDER", "ollama").lower()
        default_base_url = "https://api.groq.com/openai/v1" if provider == "groq" else "http://localhost:11435"
        default_model = "openai/gpt-oss-20b" if provider == "groq" else "qwen:latest"
        cfg.llm = LLMConfig(
            enabled=True,
            provider=provider,
            base_url=os.getenv("RAC_LLM_BASE_URL", default_base_url),
            model=os.getenv("RAC_LLM_MODEL") or os.getenv("GROQ_MODEL") or default_model,
            api_key=os.getenv("RAC_LLM_API_KEY") or os.getenv("GROQ_API_KEY"),
            temperature=float(os.getenv("RAC_LLM_TEMPERATURE", "0")),
            timeout=int(os.getenv("RAC_LLM_TIMEOUT", "120")),
        )
    if mode == "groq":
        if not cfg.llm.enabled or cfg.llm.provider != "groq":
            raise ValueError("Le portail attend RAC_USE_LLM=1 et RAC_LLM_PROVIDER=groq dans .env")
        if not (cfg.llm.api_key or "").strip():
            raise ValueError("Définir GROQ_API_KEY dans .env pour le portail")
        if cfg.llm.base_url.rstrip("/") != "https://api.groq.com/openai/v1":
            raise ValueError("Vérifier RAC_LLM_BASE_URL pour Groq")
    backend = os.getenv("RAC_SEMANTIC_BACKEND")
    if backend:
        cfg.retrieval.semantic_backend = backend
    if os.getenv("RAC_EMBEDDING_FILE"):
        cfg.retrieval.embedding_file = os.getenv("RAC_EMBEDDING_FILE")
    if os.getenv("RAC_EMBEDDING_IDS_FILE"):
        cfg.retrieval.embedding_ids_file = os.getenv("RAC_EMBEDDING_IDS_FILE")
    return cfg


def create_app() -> FastAPI:
    state = AppState()
    state.cfg = _config_from_env()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        state.pipeline = SCMSPipeline(
            historical_path=os.getenv("RAC_HISTORICAL", "data_reclamation.csv"),
            kb_dir=os.getenv("RAC_KB_DIR", "kb"),
            knowledge_path=os.getenv("RAC_KNOWLEDGE"),
            ontology_path=os.getenv("RAC_ONTOLOGY"),
            cfg=state.cfg,
        )
        if (os.getenv("RAC_PORTAL_MODE") == "groq" and
                state.pipeline.retriever.semantic_backend != state.cfg.retrieval.semantic_backend):
            raise RuntimeError("Le moteur sémantique configuré ne s'est pas chargé. Voir les logs RAC.")

        try:
            yield
        finally:
            state.pipeline = None

    app = FastAPI(
        lifespan=lifespan,
        title="RAC for SCMS",
        description="Classification hybride de réclamations SCMS "
        "(BM25 + embeddings + ontologie) exposee en API REST.",
        version="0.1.0",
    )
    app.state.rac = state

    @app.get("/health", tags=["status"])
    def health() -> dict:
        pipe = state.pipeline
        return {
            "status": "ok" if pipe is not None else "loading",
            "service": "RAC for SCMS",
            "classifier": pipe.classifier_info() if pipe else None,
            "semantic_backend": pipe.retriever.semantic_backend if pipe else None,
            "n_historical": len(pipe.historical) if pipe else 0,
            "n_knowledge": len(pipe.knowledge) if pipe else 0,
            "administrations": sorted(pipe.ontology.allowed) if pipe else [],
        }

    @app.get("/ontology", tags=["status"])
    def ontology() -> dict:
        pipe = state.pipeline
        if pipe is None:
            raise HTTPException(status_code=503, detail="Pipeline not ready")
        return pipe.ontology.allowed

    @app.post("/classify", tags=["classification"])
    def classify(req: ComplaintRequest) -> dict:
        pipe = state.pipeline
        if pipe is None:
            raise HTTPException(status_code=503, detail="Pipeline not ready")
        return pipe.run(req.text)

    @app.post("/classify/batch", tags=["classification"])
    def classify_batch(req: BatchRequest) -> dict:
        pipe = state.pipeline
        if pipe is None:
            raise HTTPException(status_code=503, detail="Pipeline not ready")
        results = [pipe.run(item.text) for item in req.items]
        return {"n": len(results), "results": results}

    return app


app = create_app()


def main():
    parser = argparse.ArgumentParser(description="RAC for SCMS - API service")
    parser.add_argument("--host", default=os.getenv("RAC_HOST", "0.0.0.0"))
    parser.add_argument("--port", type=int, default=int(os.getenv("RAC_PORT", "8000")))
    args = parser.parse_args()
    uvicorn.run(app, host=args.host, port=args.port)


if __name__ == "__main__":
    main()
