from typing import Any

from pydantic import BaseModel, Field, field_validator


class RetrieveRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=2000)
    subject_code: str = Field(..., min_length=1, max_length=50)
    top_k: int | None = Field(default=None, ge=1, le=10)

    @field_validator("query")
    @classmethod
    def normalize_query(cls, value: str) -> str:
        query = value.strip()
        if not query:
            raise ValueError("query must not be blank")
        return query

    @field_validator("subject_code")
    @classmethod
    def normalize_subject_code(cls, value: str) -> str:
        code = value.strip().upper()
        if not code:
            raise ValueError("subject_code must not be blank")
        return code


class RetrievedChunk(BaseModel):
    text: str
    score: float | None = None
    rerank_score: float | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class RetrieveResponse(BaseModel):
    query: str
    subject_code: str
    chunks: list[RetrievedChunk]
