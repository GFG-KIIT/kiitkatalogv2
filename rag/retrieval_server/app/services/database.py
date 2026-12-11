from functools import lru_cache
import re
from typing import Any

from pymongo import MongoClient
from pymongo.collection import Collection

from app.config import get_settings
from app.models import RetrievedChunk

JSONValue = str | int | float | bool | None | list["JSONValue"] | dict[str, "JSONValue"]


@lru_cache
def get_collection() -> Collection:
    settings = get_settings()
    client = MongoClient(settings.mongodb_uri)
    if settings.mongodb_db_name:
        database = client[settings.mongodb_db_name]
    else:
        database = client.get_default_database(default="test")
    return database[settings.mongodb_collection_name]


def subject_exists(subject_code: str) -> bool:
    # Ingestion uppercases Subject.admin_name before storing it on chunks.
    pattern = f"^{re.escape(subject_code)}$"
    return get_collection().database["subjects"].find_one(
        {"admin_name": {"$regex": pattern, "$options": "i"}}, {"_id": 1}
    ) is not None


def make_json_safe(value: Any) -> JSONValue:
    if value is None or isinstance(value, str | int | float | bool):
        return value

    if isinstance(value, list):
        return [make_json_safe(item) for item in value]

    if isinstance(value, dict):
        return {str(key): make_json_safe(item) for key, item in value.items()}

    return str(value)


def vector_search(
    query_vector: list[float],
    subject_code: str,
) -> list[RetrievedChunk]:
    if not subject_code or not subject_code.strip():
        raise ValueError("subject_code is required for vector search")
    settings = get_settings()

    vector_stage: dict[str, Any] = {
        "index": settings.mongodb_vector_index,
        "path": settings.mongodb_vector_field,
        "queryVector": query_vector,
        "numCandidates": settings.retrieval_num_candidates,
        "limit": settings.retrieval_candidate_limit,
    }

    vector_stage["filter"] = {settings.mongodb_subject_field: subject_code}

    metadata_fields = (
        "subject_code", "subject_name", "subject_id", "note_id",
        "source_file", "page_number", "chunk_index",
    )

    pipeline = [
        {"$vectorSearch": vector_stage},
        {
            "$project": {
                settings.mongodb_text_field: 1,
                "score": {"$meta": "vectorSearchScore"},
                **{field: 1 for field in metadata_fields},
                "_id": 0,
            }
        },
    ]

    results = get_collection().aggregate(pipeline)
    chunks: list[RetrievedChunk] = []

    for document in results:
        metadata = {
            field: make_json_safe(document[field])
            for field in metadata_fields
            if field in document
        }

        chunks.append(
            RetrievedChunk(
                text=document.get(settings.mongodb_text_field, ""),
                score=document.get("score"),
                metadata=metadata,
            )
        )

    return chunks
