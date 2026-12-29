import json
import os
import time
import urllib.request
from typing import List, Optional

from .config import AppConfig, LLMConfig
from .models import Candidate, ComplaintInput, Decision, Ontology


def _extract_json(text: str) -> dict:
    """Robustly extract a JSON dict from an LLM response."""
    text = text.strip()
    if text.startswith("```"):
        text = text.strip("`")
        if text.startswith("json"):
            text = text[4:]
    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end != -1 and end > start:
        text = text[start:end + 1]
    return json.loads(text)


class OllamaClient:
    def __init__(self, cfg: LLMConfig):
        self.cfg = cfg

    def _endpoint(self, path: str) -> str:
        return self.cfg.base_url.rstrip("/") + path

    def generate(self, prompt: str, system: Optional[str] = None) -> str:
        payload = {
            "model": self.cfg.model,
            "prompt": prompt,
            "system": system or "",
            "stream": False,
            "temperature": self.cfg.temperature,
            "options": {"num_ctx": self.cfg.num_ctx},
        }
        if self.cfg.json_format:
            payload["format"] = "json"
        try:
            return self._post(payload)
        except Exception:
            if self.cfg.json_format:
                # some local models don't support forced JSON mode
                time.sleep(3)
                payload.pop("format", None)
                return self._post(payload)
            raise

    def _post(self, payload: dict) -> str:
        req = urllib.request.Request(
            self._endpoint("/api/generate"),
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=self.cfg.timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        return data.get("response", "")


class GroqClient:
    def __init__(self, cfg: LLMConfig):
        self.cfg = cfg

    def _endpoint(self) -> str:
        return self.cfg.base_url.rstrip("/") + "/chat/completions"

    def generate(self, prompt: str, system: Optional[str] = None) -> str:
        api_key = self.cfg.api_key or os.getenv("GROQ_API_KEY")
        if not api_key:
            raise ValueError("Groq API key missing: set --llm-api-key or GROQ_API_KEY")
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        payload = {
            "model": self.cfg.model,
            "messages": messages,
            "temperature": self.cfg.temperature,
        }
        if self.cfg.json_format:
            payload["response_format"] = {"type": "json_object"}
        req = urllib.request.Request(
            self._endpoint(),
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
                "User-Agent": "RAC_FOR_CSMS/0.1",
            },
        )
        with urllib.request.urlopen(req, timeout=self.cfg.timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
        choices = data.get("choices") or []
        if not choices:
            return ""
        return ((choices[0].get("message") or {}).get("content") or "").strip()


def make_llm_client(cfg: LLMConfig):
    provider = (cfg.provider or "ollama").lower()
    if provider == "groq":
        return GroqClient(cfg)
    if provider == "ollama":
        return OllamaClient(cfg)
    raise ValueError(f"Unsupported LLM provider: {cfg.provider}")


def build_classification_prompt(
    complaint: ComplaintInput,
    candidates: List[Candidate],
    ontology: Ontology,
    min_confidence: float,
) -> str:
    lines = [
        "Tu es un classificateur de réclamations adressées aux administrations publiques marocaines.",
        "Classe la réclamation sous forme de triplet : administration, service, type de réclamation.",
        f"Seuil minimal de confiance pour accepter la décision : {min_confidence}.",
        "",
        "## Réclamation",
        complaint.text,
        "",
        "## Ontologie (combinaisons autorisées)",
    ]
    for admin, services in ontology.allowed.items():
        for service, types in services.items():
            lines.append(f"- {admin} / {service} / {', '.join(types)}")
    lines.append("")
    lines.append("## Candidats pertinents (historique et base de connaissances)")
    for c in candidates:
        label = f"{c.administration or '?'}/{c.service or '?'}/{c.complaint_type or '?'}"
        lines.append(f"- [{c.source_corpus}] {c.text[:400]} | {label} | score={c.score:.3f}")
    lines.append("")
    lines.append(
        "Réponds uniquement en JSON avec la structure : "
        '{"administration": "...", "service": "...", "complaint_type": "...", '
        '"confidence": 0.0-1.0, "explanation": "..."}. '
        "Le triplet doit obligatoirement exister dans l'ontologie ci-dessus."
    )
    return "\n".join(lines)


class RACLLMClassifier:
    def __init__(self, cfg: AppConfig):
        self.cfg = cfg
        self.client = make_llm_client(cfg.llm)

    def decide(
        self,
        complaint: ComplaintInput,
        candidates: List[Candidate],
        ontology: Ontology,
    ) -> Decision:
        prompt = build_classification_prompt(
            complaint, candidates, ontology, self.cfg.confidence.min_accept_confidence
        )
        raw = self.client.generate(prompt)
        try:
            data = _extract_json(raw)
        except (json.JSONDecodeError, ValueError):
            return Decision(
                administration="UNKNOWN",
                service="UNKNOWN",
                complaint_type="UNKNOWN",
                confidence=0.0,
                status="requires_human_review",
                explanation=f"LLM response could not be parsed: {raw[:200]}",
            )

        admin = str(data.get("administration", "")).strip()
        service = str(data.get("service", "")).strip()
        ctype = str(data.get("complaint_type", "")).strip()
        confidence = min(1.0, max(0.0, float(data.get("confidence", 0.0))))
        explanation = str(data.get("explanation", ""))

        # normalize literal "None"/"null" produced by some models
        def _clean(v: str) -> str:
            return "" if v.lower() in ("none", "null", "unknown") else v

        admin, service, ctype = _clean(admin), _clean(service), _clean(ctype)

        if not (admin and service and ctype):
            return Decision(
                administration="UNKNOWN",
                service="UNKNOWN",
                complaint_type="UNKNOWN",
                confidence=0.0,
                status="requires_human_review",
                explanation="LLM returned an empty triplet.",
            )

        from .ontology import is_valid_triplet
        if not is_valid_triplet(ontology, admin, service, ctype):
            return Decision(
                administration=admin,
                service=service,
                complaint_type=ctype,
                confidence=confidence,
                status="requires_human_review",
                explanation=explanation or "Triplet invalid selon l'ontologie.",
            )

        status = "accepted" if confidence >= self.cfg.confidence.min_accept_confidence else "requires_human_review"
        return Decision(
            administration=admin,
            service=service,
            complaint_type=ctype,
            confidence=confidence,
            status=status,
            explanation=explanation,
        )