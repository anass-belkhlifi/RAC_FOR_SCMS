"""Regression tests for the decision engine used by dev.sh. No external calls."""
import json
import os
from unittest.mock import patch

import pytest

from rac_scms.api import _config_from_env
from rac_scms.llm import GroqClient
from rac_scms.pipeline import SCMSPipeline


@pytest.fixture
def settings():
    with patch.dict(os.environ, {"RAC_PORTAL_MODE": "groq"}, clear=True):
        with patch("dotenv.dotenv_values", return_value={
            "RAC_LLM_PROVIDER": "groq",
            "RAC_LLM_MODEL": "openai/gpt-oss-20b",
            "RAC_USE_LLM": "1",
            "GROQ_API_KEY": "fake-test-only",
            "RAC_EMBEDDING_FILE": "corpus_embeddings.npy",
            "RAC_EMBEDDING_IDS_FILE": "corpus_metadata.json",
        }) as values:
            yield values.return_value


def test_portal_uses_groq_with_configured_embeddings(settings):
    cfg = _config_from_env()
    assert cfg.retrieval.semantic_backend == "sentence_transformers"
    assert cfg.retrieval.embedding_file == "corpus_embeddings.npy"
    assert cfg.retrieval.embedding_ids_file == "corpus_metadata.json"
    assert cfg.llm.enabled and cfg.llm.provider == "groq"
    assert cfg.llm.model == "openai/gpt-oss-20b"


def test_groq_is_the_decider_and_its_failure_does_not_use_rules(settings):
    settings["RAC_SEMANTIC_BACKEND"] = "tfidf"  # small, deterministic local test index
    pipe = SCMSPipeline(kb_dir="kb", cfg=_config_from_env())
    reply = dict(administration="srm", service="Facturation", complaint_type="fact_eau",
                 confidence=0.93, explanation="Test LLM")
    with patch.object(GroqClient, "generate", return_value=json.dumps(reply)) as client, \
         patch.object(pipe.classifier, "decide", side_effect=AssertionError("rules used")):
        result = pipe.run("Ma facture d'eau est élevée")
        client.assert_called_once()
        assert result["decision"]["explanation"] == "Test LLM"
        assert result["classifier"]["provider"] == "groq"
        assert result["classifier"]["model"] == settings["RAC_LLM_MODEL"]
        assert settings["GROQ_API_KEY"] not in json.dumps(result)
        client.side_effect = TimeoutError
        with pytest.raises(TimeoutError):
            pipe.run("Ma facture d'eau est élevée")


@pytest.mark.parametrize("key", ["GROQ_API_KEY", "RAC_USE_LLM", "RAC_LLM_PROVIDER"])
def test_bad_portal_configuration_fails_instead_of_silently_changing_engine(settings, key):
    settings[key] = ""
    with pytest.raises(ValueError):
        _config_from_env()


def test_offline_is_explicit(settings):
    os.environ["RAC_PORTAL_MODE"] = "offline"
    cfg = _config_from_env()
    assert not cfg.llm.enabled
    assert cfg.retrieval.semantic_backend == "tfidf"


def test_health_identifies_active_decider_without_exposing_key(settings):
    import asyncio
    from rac_scms.api import create_app

    settings["RAC_SEMANTIC_BACKEND"] = "tfidf"
    settings["RAC_HISTORICAL"] = "data_reclamation.csv"
    app = create_app()

    async def check():
        async with app.router.lifespan_context(app):
            health = next(r.endpoint for r in app.routes if r.path == "/health")()
            assert health["classifier"] == {
                "provider": "groq", "model": "openai/gpt-oss-20b", "semantic_backend": "tfidf",
            }
            assert settings["GROQ_API_KEY"] not in json.dumps(health)
        assert app.state.rac.pipeline is None

    asyncio.run(check())
