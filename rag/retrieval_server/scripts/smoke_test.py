import sys
from pathlib import Path
from types import SimpleNamespace

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.models import RetrievedChunk  # noqa: E402


def fake_retrieve_chunks(
    query: str,
    subject_code: str | None = None,
    top_k: int | None = None,
) -> list[RetrievedChunk]:
    return [
        RetrievedChunk(
            text="This is a fake retrieved chunk for smoke testing.",
            score=0.91,
            rerank_score=0.87,
            metadata={
                "subject_code": subject_code,
                "source_file": "smoke-test.pdf",
                "page_number": 1,
            },
        )
    ][: top_k or 1]


def main() -> None:
    import app.main as main_module

    main_module.retrieve_chunks = fake_retrieve_chunks
    main_module.subject_exists = lambda code: code == "CS2001"
    main_module.get_settings = lambda: SimpleNamespace(retrieval_api_key="test-secret")
    client = TestClient(app, headers={"X-Retrieval-API-Key": "test-secret"})

    health_response = client.get("/health")
    assert health_response.status_code == 200
    assert health_response.json() == {"status": "ok"}

    retrieve_response = client.post(
        "/api/v1/retrieve",
        json={
            "query": "What is UDP header length?",
            "subject_code": "CS2001",
            "top_k": 1,
        },
    )

    assert retrieve_response.status_code == 200
    body = retrieve_response.json()
    assert body["query"] == "What is UDP header length?"
    assert body["subject_code"] == "CS2001"
    assert len(body["chunks"]) == 1
    assert body["chunks"][0]["text"]

    missing_subject = client.post(
        "/api/v1/retrieve", json={"query": "What is UDP header length?"}
    )
    assert missing_subject.status_code == 422

    unknown_subject = client.post(
        "/api/v1/retrieve",
        json={"query": "What is UDP header length?", "subject_code": "UNKNOWN"},
    )
    assert unknown_subject.status_code == 404

    print("Smoke test passed: FastAPI app and retrieve route are working.")


if __name__ == "__main__":
    main()
