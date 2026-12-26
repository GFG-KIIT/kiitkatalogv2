import secrets

from fastapi import Depends, FastAPI, Header, HTTPException

from app.config import get_settings
from app.models import RetrieveRequest, RetrieveResponse
from app.pipeline import retrieve_chunks
from app.services.database import subject_exists

app = FastAPI(title="KiitKatalog Retrieval Server")


def require_retrieval_api_key(
    x_retrieval_api_key: str | None = Header(default=None),
) -> None:
    expected_key = get_settings().retrieval_api_key
    if not expected_key:
        raise HTTPException(status_code=503, detail="Retrieval API key is not configured")
    if x_retrieval_api_key is None or not secrets.compare_digest(
        x_retrieval_api_key, expected_key
    ):
        raise HTTPException(status_code=401, detail="Invalid retrieval API key")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/api/v1/retrieve", response_model=RetrieveResponse)
def retrieve(
    request: RetrieveRequest,
    _: None = Depends(require_retrieval_api_key),
) -> RetrieveResponse:
    if not subject_exists(request.subject_code):
        raise HTTPException(status_code=404, detail="Unknown subject_code")

    chunks = retrieve_chunks(
        query=request.query,
        subject_code=request.subject_code,
        top_k=request.top_k,
    )

    return RetrieveResponse(
        query=request.query,
        subject_code=request.subject_code,
        chunks=chunks,
    )
