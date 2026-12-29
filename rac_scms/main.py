import argparse
import json
from collections import defaultdict

import numpy as np

from .pipeline import SCMSPipeline
from .evaluate import evaluate, evaluate_samples
from .config import AppConfig, LLMConfig
from .data_loader import load_historical_auto
from .kb_parser import load_knowledge_from_dir
from .retrieval_eval import evaluate_retrieval, ablate_retrieval
from .retrieval_eval import split_records


def main():
    parser = argparse.ArgumentParser(description="RAC for SCMS - classification pipeline")
    parser.add_argument("--historical", default=None, help="Historical complaints (JSON or CSV, auto-detected)")
    parser.add_argument("--knowledge", default=None, help="Knowledge base JSON file")
    parser.add_argument("--kb-dir", default=None, help="Knowledge base markdown directory")
    parser.add_argument("--ontology", default=None, help="Ontology JSON file (optional if --kb-dir given)")
    parser.add_argument("--complaint", default=None)
    parser.add_argument("--eval", dest="eval_path", default=None, help="Labeled JSON eval file")
    parser.add_argument("--split-eval", action="store_true", help="Split --historical train/test; classify on test (per language)")
    parser.add_argument("--retrieval-eval", action="store_true", help="Evaluate retrieval quality on the historical file (split train/test)")
    parser.add_argument("--ablate", action="store_true", help="With --retrieval-eval: hybrid vs BM25 vs semantic")
    parser.add_argument("--ratio", type=float, default=0.8, help="Train ratio for retrieval/classification eval split")
    parser.add_argument("--seed", type=int, default=42, help="Seed for reproducible split")
    parser.add_argument("--sample", type=int, default=None, help="Limit test set to N complaints (stratified by language)")
    parser.add_argument("--language", default=None, help="Restrict eval to one language (fr/ar/dr)")
    parser.add_argument("--use-llm", action="store_true", help="Enable LLM final arbitration")
    parser.add_argument("--llm-provider", default="ollama", choices=["ollama", "groq"], help="LLM provider")
    parser.add_argument("--llm-base-url", default=None, help="Provider base URL (default depends on provider)")
    parser.add_argument("--llm-model", default=None, help="Model name (default depends on provider)")
    parser.add_argument("--llm-api-key", default=None, help="API key for API providers (or set GROQ_API_KEY)")
    parser.add_argument("--llm-temperature", type=float, default=0.0)
    parser.add_argument("--llm-timeout", type=int, default=120, help="Timeout (s) per LLM call")
    parser.add_argument("--semantic-backend", default=None, help="sentence_transformers (default) | tfidf")
    parser.add_argument("--embedding-model", default=None, help="SentenceTransformer model name")
    parser.add_argument("--embedding-file", default=None, help="Chemin .npy d'embeddings précalculés (corpus)")
    parser.add_argument("--embedding-ids-file", default=None, help=".json des ids alignés au .npy")
    args = parser.parse_args()

    cfg = AppConfig()
    if args.use_llm:
        provider = args.llm_provider
        default_base_url = "https://api.groq.com/openai/v1" if provider == "groq" else "http://localhost:11435"
        default_model = "openai/gpt-oss-20b" if provider == "groq" else "mistral:latest"
        cfg.llm = LLMConfig(
            enabled=True,
            provider=provider,
            base_url=args.llm_base_url or default_base_url,
            model=args.llm_model or default_model,
            api_key=args.llm_api_key,
            temperature=args.llm_temperature,
        )
        if args.llm_timeout:
            cfg.llm.timeout = args.llm_timeout
    if args.semantic_backend:
        cfg.retrieval.semantic_backend = args.semantic_backend
    if args.embedding_model:
        cfg.retrieval.embedding_model = args.embedding_model
    if args.embedding_file:
        cfg.retrieval.embedding_file = args.embedding_file
    if args.embedding_ids_file:
        cfg.retrieval.embedding_ids_file = args.embedding_ids_file

    def _filter_samples(samples):
        if args.language:
            return [s for s in samples if (s.get("language") or "") == args.language]
        return samples

    def _stratified_sample(samples, n, seed):
        if n is None or len(samples) <= n:
            return samples
        rng = np.random.default_rng(seed + 1)  # split_records uses `seed`; offset avoids overlap
        groups = defaultdict(list)
        for s in samples:
            groups[s.get("language") or "?"].append(s)
        fracs = {lang: len(items) / len(samples) for lang, items in groups.items()}
        n_per = {lang: int(fracs[lang] * n) for lang in groups}
        remaining = n - sum(n_per.values())
        # largest-remainder allocation of the leftover count
        for lang in sorted(groups, key=lambda lg: fracs[lg] * n - int(fracs[lg] * n), reverse=True)[:remaining]:
            n_per[lang] += 1
        out = []
        for lang, items in groups.items():
            idx = rng.permutation(len(items))
            out.extend(items[i] for i in sorted(int(idx[i]) for i in range(n_per[lang])))
        return out[:n]

    if args.retrieval_eval:
        hist = load_historical_auto(args.historical)
        kn, _ = load_knowledge_from_dir(args.kb_dir)
        if args.language:
            hist = [h for h in hist if (h.language or "") == args.language]
        if args.ablate:
            report = ablate_retrieval(hist, kn, cfg.retrieval, ratio=args.ratio, seed=args.seed)
        else:
            report = evaluate_retrieval(hist, kn, cfg.retrieval, ratio=args.ratio, seed=args.seed)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return

    if args.split_eval:
        hist = load_historical_auto(args.historical)
        train, test = split_records(hist, ratio=args.ratio, seed=args.seed)
        pipeline = SCMSPipeline(
            kb_dir=args.kb_dir,
            knowledge_path=args.knowledge,
            ontology_path=args.ontology,
            cfg=cfg,
            historical_records=train,
        )
        samples = [{
            "text": h.text,
            "language": h.language,
            "administration": h.administration,
            "service": h.service,
            "complaint_type": h.complaint_type,
        } for h in test]
        samples = _filter_samples(samples)
        if args.sample:
            samples = _stratified_sample(samples, args.sample, args.seed)
        metrics = evaluate_samples(pipeline, samples)
        print(json.dumps(metrics, ensure_ascii=False, indent=2))
        return

    pipeline = SCMSPipeline(
        historical_path=args.historical,
        kb_dir=args.kb_dir,
        knowledge_path=args.knowledge,
        ontology_path=args.ontology,
        cfg=cfg,
    )

    if args.eval_path:
        metrics = evaluate(pipeline, args.eval_path)
        print(json.dumps(metrics, ensure_ascii=False, indent=2))
        return

    if not args.complaint:
        raise ValueError("Provide --complaint, --eval, --split-eval or --retrieval-eval")
    out = pipeline.run(args.complaint)
    print(json.dumps(out, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()