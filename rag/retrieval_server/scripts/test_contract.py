from types import SimpleNamespace

from fastapi.testclient import TestClient
import pytest

from app.main import app
from app.services import database


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(
        "app.main.get_settings", lambda: SimpleNamespace(retrieval_api_key="test-secret")
    )
    monkeypatch.setattr("app.main.retrieve_chunks", lambda **kwargs: [])
    monkeypatch.setattr("app.main.subject_exists", lambda code: True)
    return TestClient(app, headers={"X-Retrieval-API-Key": "test-secret"})


def test_retrieve_requires_api_key(client):
    response = TestClient(app).post(
        "/api/v1/retrieve",
        json={"query": "What is UDP?", "subject_code": "OOPJ"},
    )
    assert response.status_code == 401


def test_retrieve_rejects_wrong_api_key(client):
    response = client.post(
        "/api/v1/retrieve",
        headers={"X-Retrieval-API-Key": "wrong-secret"},
        json={"query": "What is UDP?", "subject_code": "OOPJ"},
    )
    assert response.status_code == 401


def test_retrieve_fails_closed_without_configured_key(client, monkeypatch):
    monkeypatch.setattr(
        "app.main.get_settings", lambda: SimpleNamespace(retrieval_api_key="")
    )
    response = client.post(
        "/api/v1/retrieve",
        json={"query": "What is UDP?", "subject_code": "OOPJ"},
    )
    assert response.status_code == 503


def test_retrieve_requires_subject(client):
    response = client.post("/api/v1/retrieve", json={"query": "What is UDP?"})
    assert response.status_code == 422


def test_retrieve_rejects_blank_subject(client):
    response = client.post(
        "/api/v1/retrieve", json={"query": "What is UDP?", "subject_code": "   "}
    )
    assert response.status_code == 422


@pytest.mark.parametrize("query", ["   ", " \t\n "])
def test_retrieve_rejects_whitespace_only_query(client, query):
    response = client.post(
        "/api/v1/retrieve", json={"query": query, "subject_code": "OOPJ"}
    )
    assert response.status_code == 422


def test_retrieve_trims_query(client, monkeypatch):
    seen = {}
    monkeypatch.setattr("app.main.subject_exists", lambda code: True)
    monkeypatch.setattr("app.main.retrieve_chunks", lambda **kwargs: seen.update(kwargs) or [])
    response = client.post(
        "/api/v1/retrieve",
        json={"query": "  What is a class?  ", "subject_code": "OOPJ"},
    )
    assert response.status_code == 200
    assert seen["query"] == "What is a class?"
    assert response.json()["query"] == "What is a class?"


def test_retrieve_rejects_unknown_subject(client, monkeypatch):
    monkeypatch.setattr("app.main.subject_exists", lambda code: False)
    response = client.post(
        "/api/v1/retrieve", json={"query": "What is UDP?", "subject_code": "UNKNOWN"}
    )
    assert response.status_code == 404


def test_retrieve_normalizes_subject_code(client, monkeypatch):
    seen = {}
    monkeypatch.setattr("app.main.subject_exists", lambda code: True)
    monkeypatch.setattr("app.main.retrieve_chunks", lambda **kwargs: seen.update(kwargs) or [])
    response = client.post(
        "/api/v1/retrieve", json={"query": "What is UDP?", "subject_code": " oopj "}
    )
    assert response.status_code == 200
    assert seen["subject_code"] == "OOPJ"


def test_vector_search_always_filters_and_limits_metadata(monkeypatch):
    captured = {}
    document = {
        "text": "UDP has an eight byte header.",
        "score": 0.8,
        "subject_code": "OOPJ",
        "subject_name": "Object Oriented Programming",
        "note_id": "note-1",
        "source_file": "note.pdf",
        "page_number": 2,
        "embedding": [0.1] * 768,
        "r2StorageKey": "private/key.pdf",
    }

    class FakeCollection:
        def aggregate(self, pipeline):
            captured["pipeline"] = pipeline
            return [document]

    monkeypatch.setattr(database, "get_collection", lambda: FakeCollection())
    monkeypatch.setattr(database, "get_settings", lambda: SimpleNamespace(
        mongodb_vector_index="vector_index",
        mongodb_vector_field="embedding",
        mongodb_subject_field="subject_code",
        mongodb_text_field="text",
        retrieval_num_candidates=100,
        retrieval_candidate_limit=20,
    ))
    chunks = database.vector_search([0.1] * 768, subject_code="OOPJ")
    stage = captured["pipeline"][0]["$vectorSearch"]
    assert stage["filter"] == {"subject_code": "OOPJ"}
    assert stage["index"] == "vector_index"
    assert stage["path"] == "embedding"
    assert len(stage["queryVector"]) == 768
    assert chunks[0].metadata["note_id"] == "note-1"
    assert "embedding" not in chunks[0].metadata
    assert "r2StorageKey" not in chunks[0].metadata


def test_vector_search_rejects_missing_subject(monkeypatch):
    monkeypatch.setattr(database, "get_collection", lambda: pytest.fail("DB touched"))
    with pytest.raises(ValueError):
        database.vector_search([0.1] * 768, subject_code="")


def test_subject_lookup_handles_admin_name_punctuation(monkeypatch):
    seen = {}

    class Subjects:
        def find_one(self, query, projection):
            seen["query"] = query
            return {"_id": "subject-1"}

    monkeypatch.setattr(
        database,
        "get_collection",
        lambda: SimpleNamespace(database={"subjects": Subjects()}),
    )
    assert database.subject_exists("AI(CSE)")
    assert seen["query"] == {
        "admin_name": {"$regex": r"^AI\(CSE\)$", "$options": "i"}
    }


def test_settings_match_ingestion_defaults(monkeypatch):
    from app.config import Settings

    monkeypatch.setenv("MONGODB_URI", "mongodb://localhost:27017/notesdb")
    monkeypatch.delenv("MONGODB_DB_NAME", raising=False)
    monkeypatch.delenv("MONGODB_COLLECTION_NAME", raising=False)
    settings = Settings(_env_file=None)
    assert settings.mongodb_collection_name == "chunks"
    assert settings.mongodb_vector_index == "vector_index"
    assert settings.mongodb_subject_field == "subject_code"
    assert settings.embedding_model_name == "nomic-ai/nomic-embed-text-v1.5"
    assert settings.embedding_dimension == 768
    assert settings.embedding_query_prefix == "search_query:"


def test_database_uses_uri_database_when_name_not_set(monkeypatch):
    monkeypatch.setattr(
        database, "get_settings", lambda: SimpleNamespace(
            mongodb_uri="mongodb://localhost:27017/notesdb",
            mongodb_db_name=None,
            mongodb_collection_name="chunks",
        ),
    )
    captured = {}

    class FakeClient:
        def __init__(self, uri):
            captured["uri"] = uri

        def get_default_database(self, default=None):
            captured["database"] = "notesdb"
            return {"chunks": object()}

        def __getitem__(self, name):
            captured["database"] = name
            return {"chunks": object()}

    monkeypatch.setattr(database, "MongoClient", FakeClient)
    database.get_collection.__wrapped__()
    assert captured == {"uri": "mongodb://localhost:27017/notesdb", "database": "notesdb"}


def test_database_falls_back_to_test_when_uri_has_no_database(monkeypatch):
    monkeypatch.setattr(
        database, "get_settings", lambda: SimpleNamespace(
            mongodb_uri="mongodb://localhost:27017",
            mongodb_db_name=None,
            mongodb_collection_name="chunks",
        ),
    )
    captured = {}

    class FakeClient:
        def __init__(self, uri):
            pass

        def get_default_database(self, default=None):
            if default is None:
                raise ValueError("URI has no database")
            captured["database"] = default
            return {"chunks": object()}

    monkeypatch.setattr(database, "MongoClient", FakeClient)
    database.get_collection.__wrapped__()
    assert captured["database"] == "test"
