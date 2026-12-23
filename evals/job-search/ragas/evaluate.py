"""Offline RAGAS scoring for a labeled job-search dump.

Recall@10 from `npm run eval:job-search` decides a retrieval change.
This script is a second opinion and is not called by POST /jobs/search.

Usage:
  python evaluate.py ../last-run.json
  python evaluate.py --synthesize jobs.json

--synthesize writes smoke-questions.json next to this file.
Those questions copy the source posts. Do not copy them into queries.json.
"""

import json
import sys
from pathlib import Path


def main() -> None:
    if len(sys.argv) < 2:
        raise SystemExit("usage: python evaluate.py <last-run.json> | python evaluate.py --synthesize <jobs.json>")
    if sys.argv[1] == "--synthesize":
        if len(sys.argv) < 3:
            raise SystemExit("usage: python evaluate.py --synthesize <jobs.json>")
        synthesize(Path(sys.argv[2]))
        return
    score(Path(sys.argv[1]))


def score(dump_path: Path) -> None:
    rows = json.loads(dump_path.read_text(encoding="utf-8"))["rows"]
    samples = []
    for row in rows:
        reference_contexts = row.get("referenceContexts") or []
        retrieved = row.get("retrievedContexts") or []
        samples.append(
            {
                "user_input": row["query"],
                "retrieved_contexts": retrieved or [" "],
                "reference": "\n\n".join(reference_contexts),
                "reference_contexts": reference_contexts,
            }
        )
    if not samples:
        raise SystemExit("dump has no rows")

    llm, embeddings = gemini()
    dataset, metrics = load_ragas(samples)
    from ragas import evaluate

    result = evaluate(dataset, metrics=metrics, llm=llm, embeddings=embeddings)
    print(result)


def synthesize(jobs_path: Path) -> None:
    from langchain_core.documents import Document
    from ragas.testset import TestsetGenerator

    jobs = json.loads(jobs_path.read_text(encoding="utf-8"))
    documents = []
    for job in jobs:
        if isinstance(job, str):
            text = job
        elif isinstance(job, dict) and "text" in job:
            text = job["text"]
        else:
            text = json.dumps(job, ensure_ascii=False)
        documents.append(Document(page_content=text))
    if not documents:
        raise SystemExit("no job posts to synthesize from")

    chat, embeddings = gemini_langchain()
    generator = TestsetGenerator.from_langchain(llm=chat, embedding_model=embeddings)
    testset = generator.generate_with_langchain_docs(documents, testset_size=min(10, len(documents)))
    output = Path(__file__).with_name("smoke-questions.json")
    if hasattr(testset, "to_json"):
        testset.to_json(output)
    else:
        output.write_text(json.dumps(testset, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"wrote {output}")
    print("smoke file only; do not copy these questions into queries.json")


def load_ragas(samples: list[dict]):
    try:
        from ragas import EvaluationDataset
        from ragas.metrics import LLMContextPrecisionWithReference, LLMContextRecall
    except ImportError as error:
        raise SystemExit(
            "Install evals/job-search/ragas/requirements.txt in its own environment. "
            f"RAGAS import failed: {error}"
        ) from error
    return (
        EvaluationDataset.from_list(samples),
        [LLMContextPrecisionWithReference(), LLMContextRecall()],
    )


def gemini():
    chat, embeddings = gemini_langchain()
    from ragas.embeddings import LangchainEmbeddingsWrapper
    from ragas.llms import LangchainLLMWrapper

    return LangchainLLMWrapper(chat), LangchainEmbeddingsWrapper(embeddings)


def gemini_langchain():
    import os
    from langchain_google_genai import ChatGoogleGenerativeAI, GoogleGenerativeAIEmbeddings

    api_key = os.environ.get("GEMINI_API_KEY")
    if not api_key:
        raise SystemExit("GEMINI_API_KEY is required for the RAGAS script")
    chat = ChatGoogleGenerativeAI(model="gemini-2.5-flash", google_api_key=api_key)
    embeddings = GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001", google_api_key=api_key)
    return chat, embeddings


if __name__ == "__main__":
    main()
