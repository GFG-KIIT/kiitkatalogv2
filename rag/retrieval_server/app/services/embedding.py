from functools import lru_cache

from sentence_transformers import SentenceTransformer

from app.config import get_settings


@lru_cache
def get_embedding_model() -> SentenceTransformer:
    settings = get_settings()
    return SentenceTransformer(
        settings.embedding_model_name,
        trust_remote_code=True,
        truncate_dim=settings.embedding_dimension,
    )


def generate_embedding(query: str) -> list[float]:
    settings = get_settings()
    model = get_embedding_model()
    prefixed_query = f"{settings.embedding_query_prefix} {query.strip()}"

    vector = model.encode(
        prefixed_query,
        normalize_embeddings=True,
        convert_to_numpy=True,
    )

    return vector.astype(float).tolist()
