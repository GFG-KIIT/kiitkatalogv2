# KiitKatalog RAG

Repository containing the end-to-end Retrieval-Augmented Generation (RAG) backend for KiitKatalog, including:
1. **Ingestion Engine (`ingestion.py`)**: PDF extraction, AST-aware markdown chunking, and metadata storage in MongoDB.
2. **Index Initializer (`create_vector_index.py`)**: Vector and metadata index creation on MongoDB Atlas.
3. **Retrieval Microservice (`retrieval_server/`)**: FastAPI server providing high-speed semantic search, Atlas vector retrieval, and FlashRank cross-encoder reranking.

---

## Execution Order: Does `create_vector_index.py` run before or after ingestion?

> [!IMPORTANT]
> **Key Takeaway:** You only need to run `create_vector_index.py` **ONCE** during initial database setup. You do **NOT** need to rerun it after each ingestion!

### Why?
* **Dynamic Indexing:** MongoDB Atlas Vector Search indexes are dynamic. Once `vector_index` is created and reaches the `ACTIVE` (queryable) state, MongoDB Atlas automatically indexes any new chunk documents inserted by subsequent `ingestion.py` runs in near real-time.
* **Collection Prerequisite:** Running `create_vector_index.py` requires the target collection (`chunks`) to exist in MongoDB. Running ingestion first guarantees that the collection and sample documents are already present.

### Recommended First-Time Setup Workflow:

```bash
# Step 1: Ingest an initial batch of notes (creates the 'chunks' collection)
python ingestion.py --limit 3

# Step 2: Initialize Atlas Vector Search & standard metadata indexes (RUN ONCE)
python create_vector_index.py

# Step 3: Wait until the script confirms the index is ACTIVE and queryable.
```

### Subsequent Ingestion Runs (Routine Work):

For any future runs or continuous VM ingestion jobs, **only run `ingestion.py`**:
```bash
# Ingest all remaining pending notes
python ingestion.py --all

# Or ingest a specific note
python ingestion.py --note-id <NOTE_OBJECT_ID>
```
*(No need to rerun `create_vector_index.py`! MongoDB Atlas keeps the vector index in sync automatically).*

---

## Environment Configuration

Copy `.env.example` to `.env` in the root directory:

```env
# Comma-separated LlamaCloud API keys for automatic failover / quota fallback
LLAMA_CLOUD_API_KEY=llx-key1,llx-key2

# MongoDB Atlas connection string (must have Atlas Vector Search enabled cluster - M10+ or Atlas Free Tier vector support)
MONGODB_URI=mongodb+srv://<user>:<password>@cluster.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB_NAME=test  # Or your target production database name

# Cloudflare R2 Credentials
R2_ACCOUNT_ID=your_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_BUCKET_NAME=your_r2_bucket_name
```

Install requirements:
```bash
pip install -r requirements.txt
```

---

## CLI Reference

### 1. Ingestion Engine (`ingestion.py`)

Parses academic PDFs, discovers academic hierarchy (`Note` -> `NotesSet` -> `Subject`), chunks markdown with AST-awareness (preserving tables, code blocks, and diagrams), and stores chunks in MongoDB.

```bash
# Ingest 3 notes (default testing limit)
python ingestion.py --limit 3

# Ingest all uningested/pending notes across the database
python ingestion.py --all

# Ingest a specific note by its MongoDB ObjectId
python ingestion.py --note-id 6a7e080b2c7786b0a0fd54e4
```

### 2. Vector & Metadata Index Initializer (`create_vector_index.py`)

Configures:
* **Standard B-Tree Indexes:** `idx_note_id`, `idx_subject_code`, `idx_chunk_index`.
* **Atlas Vector Search Index (`vector_index`):**
  * Vector path: `embedding` (768 dimensions, cosine similarity for `nomic-embed-text-v1.5`).
  * Filter fields: `subject_code`, `note_id`.

```bash
# Run against the default database from MONGODB_DB_NAME / MONGODB_URI
python create_vector_index.py

# Run against custom database or collection
python create_vector_index.py --db production --collection chunks --index-name vector_index
```

---

## 🔍 Retrieval Server

For documentation on setting up, testing, and running the FastAPI query retrieval and reranking microservice, see `retrieval_server/README.md`