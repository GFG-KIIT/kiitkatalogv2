from functools import lru_cache

from flashrank import Ranker, RerankRequest

from app.config import get_settings, resolve_project_path
from app.models import RetrievedChunk


@lru_cache
def get_ranker() -> Ranker:
    settings = get_settings()
    return Ranker(
        model_name=settings.reranker_model_name,
        cache_dir=resolve_project_path(settings.reranker_cache_dir),
    )


def rerank_chunks(
    query: str,
    chunks: list[RetrievedChunk],
    top_k: int | None = None,
) -> list[RetrievedChunk]:
    if not chunks:
        return []

    settings = get_settings()
    limit = top_k or settings.retrieval_top_k

    passages = [
        {
            "id": str(index),
            "text": chunk.text,
            "meta": chunk.metadata,
        }
        for index, chunk in enumerate(chunks)
    ]

    request = RerankRequest(query=query, passages=passages)
    ranked_passages = get_ranker().rerank(request)

    reranked: list[RetrievedChunk] = []
    for passage in ranked_passages[:limit]:
        original = chunks[int(passage["id"])]
        reranked.append(
            RetrievedChunk(
                text=original.text,
                score=original.score,
                rerank_score=passage.get("score"),
                metadata=original.metadata,
            )
        )

    return reranked
