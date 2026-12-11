# KIIT Katalog retrieval server

This folder contains a standalone Python FastAPI service that finds note passages relevant to a student's question. It returns passages and their sources; it does **not** generate an answer.

## How retrieval works

1. The server-side caller sends a question, a subject code, and an `X-Retrieval-API-Key` header to `POST /api/v1/retrieve`.
2. The server checks that the subject exists, then turns the question into a 768-dimensional vector with `nomic-ai/nomic-embed-text-v1.5` using the `search_query:` prefix.
3. MongoDB Atlas Vector Search looks in `chunks` using the `vector_index` index. Every search filters by `subject_code`, so chunks from another subject cannot enter the candidate set.
4. FlashRank reranks the candidate passages and returns the best four by default. You can request `top_k` from 1 to 10.

Each returned chunk contains its text, vector-search score, rerank score, and source information such as the note ID, filename, and page number. Embeddings, raw database documents, and storage keys are not returned.

## API

`GET /health` returns `{"status":"ok"}` when the process is running. It does not check the database or models.

`POST /api/v1/retrieve` accepts JSON:

```json
{
  "query": "What is a class?",
  "subject_code": "OOPJ",
  "top_k": 4
}
```

The caller must also send `X-Retrieval-API-Key` with the same secret configured as `RETRIEVAL_API_KEY` on this service. Missing or incorrect keys return HTTP 401. The endpoint is unavailable (HTTP 503) when the server key is unset. Keep the real key out of source control and call this service from the Next.js server, not the browser.

`query` and `subject_code` are required. Both are trimmed; the subject code is also uppercased. Missing or whitespace-only values return HTTP 422; a code absent from the database's `subjects` collection returns HTTP 404. A valid subject with no matching chunks returns `"chunks": []`.

The response has `query`, `subject_code`, and `chunks`. Each chunk has `text`, `score`, `rerank_score`, and `metadata`. The metadata is limited to `subject_code`, `subject_name`, `subject_id`, `note_id`, `source_file`, `page_number`, and `chunk_index` when those fields are present.

## Run locally

From the website repository root, in PowerShell:

```powershell
cd rag/retrieval_server
python -m venv .venv
./.venv/Scripts/python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `.env` so `MONGODB_URI` points to your Atlas **test database** and `RETRIEVAL_API_KEY` contains a long, random secret shared with the server-side caller. If you set `MONGODB_DB_NAME`, it overrides the database in the URI. The default collection is `chunks`; the default vector index is `vector_index`. Model weights download on first use. On Linux or macOS, use `.venv/bin/python` and `cp` in place of the Windows commands.

Start the server from `rag/retrieval_server/`:

```powershell
./.venv/Scripts/python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

In a second PowerShell window, check the process and send a question:

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
$body = @{ query = 'What is a class?'; subject_code = 'OOPJ'; top_k = 4 } | ConvertTo-Json
$headers = @{ 'X-Retrieval-API-Key' = (Get-Content .env | Where-Object { $_ -match '^RETRIEVAL_API_KEY=' }) -replace '^RETRIEVAL_API_KEY=', '' }
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/retrieve -Headers $headers -ContentType 'application/json' -Body $body | ConvertTo-Json -Depth 8
```

Use a subject code and question that match notes in your test database. For a real result, that database needs a matching `subjects.admin_name`, ingested chunks, and a queryable Atlas vector index. A local MongoDB instance without Atlas Vector Search cannot run the retrieval query.

## Deploying

This service runs on a VM because it loads the Nomic embedding model and FlashRank reranker in the Python process. The steps below assume a Linux VM, Python 3.11 or newer, and one Uvicorn worker. Python 3.13 has been used for the local checks in this repository.

1. Copy the repository to the VM, change to `rag/retrieval_server/`, and install the Python dependencies in a virtual environment:

   ```bash
   cd rag/retrieval_server
   python3 -m venv .venv
   .venv/bin/python -m pip install -r requirements.txt
   ```

2. Set `MONGODB_URI` to an Atlas connection string for a database with ingested chunks, a `subjects` collection, and the `vector_index` Atlas Vector Search index. Set `RETRIEVAL_API_KEY` to a long, random secret. Store both in the VM's secret manager or service environment, not in Git. Give the Next.js server the same API key so it can send `X-Retrieval-API-Key` with each request. The other settings in `.env.example` have defaults and only need changing if the database schema differs.

3. Start the service from `rag/retrieval_server/`:

   ```bash
   .venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
   ```

   The `app.main:app` path points to the FastAPI app in `app/main.py`. `0.0.0.0` allows the VM's network interface to receive requests; place the service behind HTTPS and restrict inbound access to the Next.js server or a trusted proxy. Use a process manager such as systemd to restart it after failures or VM reboots. Start with one worker because each additional worker loads its own model copies and increases RAM use.

4. Check `GET /health` on the VM. It should return `{"status":"ok"}`. Then make an authenticated request to `POST /api/v1/retrieve` using a subject code that has ingested notes and returns at least one chunk. `/health` only confirms the process is running; a retrieval with results checks the embedding model, Atlas query, and reranker. The models download on first use, so allow outbound access and expect the first retrieval to take longer. If the service cannot access Atlas or its model downloads, retrieval will fail even when `/health` succeeds.

### Memory planning

| Item | Model artifact size | Runtime note |
| --- | ---: | --- |
| Nomic `nomic-embed-text-v1.5` | [547 MB model weights](https://huggingface.co/nomic-ai/nomic-embed-text-v1.5/tree/main) | PyTorch loads the weights and needs additional memory for the model, tokenizer, and inference. |
| FlashRank `ms-marco-MiniLM-L-12-v2` | [22.7 MB compressed download](https://huggingface.co/prithivida/flashrank/blob/main/ms-marco-MiniLM-L-12-v2.zip) | The extracted model and reranking process use more RAM than the download size. |
| Python, PyTorch, FastAPI, and request buffers | Varies | Libraries and concurrent requests add to the process memory. |

These artifact sizes are **download sizes, not RAM requirements**. Start with **4 GB RAM for one worker**; **8 GB is a safer VM choice** while usage is unknown. These are planning estimates, not measured peak memory. Monitor RAM during model loading and concurrent retrieval requests, then resize the VM based on observed usage. Keep the API key on the server; never put it in browser code.

## Checks

Run these from `rag/retrieval_server/`:

```powershell
./.venv/Scripts/python.exe -m pytest -q scripts/test_contract.py
./.venv/Scripts/python.exe scripts/smoke_test.py
./.venv/Scripts/python.exe scripts/dummy_pipeline_test.py
./.venv/Scripts/python.exe scripts/local_ml_pipeline_test.py
```

The contract, smoke, and dummy checks need no database. The local ML check uses the real embedding and reranking models with fake search results. To query a configured test database without starting the API, run:

```powershell
./.venv/Scripts/python.exe scripts/test_retrieval.py "What is a class?" --subject-code OOPJ
```
