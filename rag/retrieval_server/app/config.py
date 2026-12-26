from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"
PROJECT_ROOT = Path(__file__).resolve().parents[1]


class Settings(BaseSettings):
    retrieval_api_key: str = Field("", alias="RETRIEVAL_API_KEY")
    mongodb_uri: str = Field(..., alias="MONGODB_URI")
    mongodb_db_name: str | None = Field(None, alias="MONGODB_DB_NAME")
    mongodb_collection_name: str = Field("chunks", alias="MONGODB_COLLECTION_NAME")
    mongodb_vector_index: str = Field("vector_index", alias="MONGODB_VECTOR_INDEX")
    mongodb_vector_field: str = Field("embedding", alias="MONGODB_VECTOR_FIELD")
    mongodb_text_field: str = Field("text", alias="MONGODB_TEXT_FIELD")
    mongodb_subject_field: str = Field("subject_code", alias="MONGODB_SUBJECT_FIELD")

    embedding_model_name: str = Field(
        "nomic-ai/nomic-embed-text-v1.5",
        alias="EMBEDDING_MODEL_NAME",
    )
    embedding_dimension: int = Field(768, alias="EMBEDDING_DIMENSION")
    embedding_query_prefix: str = Field("search_query:", alias="EMBEDDING_QUERY_PREFIX")

    reranker_model_name: str = Field(
        "ms-marco-MiniLM-L-12-v2",
        alias="RERANKER_MODEL_NAME",
    )
    reranker_cache_dir: str = Field(".cache/flashrank", alias="RERANKER_CACHE_DIR")
    retrieval_num_candidates: int = Field(100, alias="RETRIEVAL_NUM_CANDIDATES")
    retrieval_candidate_limit: int = Field(20, alias="RETRIEVAL_CANDIDATE_LIMIT")
    retrieval_top_k: int = Field(4, alias="RETRIEVAL_TOP_K")

    model_config = SettingsConfigDict(
        env_file=ENV_FILE,
        env_file_encoding="utf-8",
        extra="ignore",
    )


@lru_cache
def get_settings() -> Settings:
    return Settings()


def resolve_project_path(path: str) -> str:
    candidate = Path(path)
    if candidate.is_absolute():
        return str(candidate)

    return str(PROJECT_ROOT / candidate)
