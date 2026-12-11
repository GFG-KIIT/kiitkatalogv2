from app.config import get_settings
from app.models import RetrievedChunk
from app.services.database import vector_search
from app.services.embedding import generate_embedding
from app.services.reranker import rerank_chunks


def retrieve_chunks(
    query: str,
    subject_code: str,
    top_k: int | None = None,
) -> list[RetrievedChunk]:
    settings = get_settings()
    final_top_k = top_k or settings.retrieval_top_k

    query_vector = generate_embedding(query)
    candidate_chunks = vector_search(query_vector, subject_code=subject_code)
    return rerank_chunks(query, candidate_chunks, top_k=final_top_k)
