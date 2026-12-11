import json
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

os.environ.setdefault("MONGODB_URI", "mongodb://localhost:27017")
os.environ.setdefault("MONGODB_DB_NAME", "dummy")
os.environ.setdefault("MONGODB_COLLECTION_NAME", "dummy")

from app.models import RetrievedChunk  # noqa: E402
import app.pipeline as pipeline  # noqa: E402


def fake_generate_embedding(query: str) -> list[float]:
    return [0.0] * 768


def fake_vector_search(
    query_vector: list[float],
    subject_code: str | None = None,
) -> list[RetrievedChunk]:
    return [
        RetrievedChunk(
            text="UDP header length is 8 bytes. It contains source port, destination port, length, and checksum fields.",
            score=0.82,
            metadata={"subject_code": subject_code, "page_number": 12, "chunk_id": "cn-001"},
        ),
        RetrievedChunk(
            text="TCP provides reliable transport using sequence numbers, acknowledgements, retransmission, and flow control.",
            score=0.77,
            metadata={"subject_code": subject_code, "page_number": 18, "chunk_id": "cn-002"},
        ),
        RetrievedChunk(
            text="The IP header contains source and destination IP address fields and supports packet routing across networks.",
            score=0.73,
            metadata={"subject_code": subject_code, "page_number": 9, "chunk_id": "cn-003"},
        ),
        RetrievedChunk(
            text="UDP is connectionless and has lower overhead than TCP because it does not establish a session before sending data.",
            score=0.71,
            metadata={"subject_code": subject_code, "page_number": 13, "chunk_id": "cn-004"},
        ),
        RetrievedChunk(
            text="DNS commonly uses UDP for queries because UDP is fast and has minimal transport-layer overhead.",
            score=0.68,
            metadata={"subject_code": subject_code, "page_number": 33, "chunk_id": "cn-005"},
        ),
        RetrievedChunk(
            text="Operating systems manage memory, processes, files, and device scheduling.",
            score=0.64,
            metadata={"subject_code": subject_code, "page_number": 5, "chunk_id": "os-001"},
        ),
    ]


def main() -> None:
    pipeline.generate_embedding = fake_generate_embedding
    pipeline.vector_search = fake_vector_search
    pipeline.rerank_chunks = lambda query, chunks, top_k: chunks[:top_k]

    chunks = pipeline.retrieve_chunks(
        query="What is the UDP header length?",
        subject_code="CS2001",
        top_k=4,
    )

    assert len(chunks) == 4
    assert all(chunk.metadata["subject_code"] == "CS2001" for chunk in chunks)
    print(json.dumps([chunk.model_dump() for chunk in chunks], indent=2))


if __name__ == "__main__":
    main()
