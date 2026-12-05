"""
KiitKatalog Cloud VM Automated Ingestion Engine (ingestion_vm.py)

Features:
1. Dynamic Academic Hierarchy Discovery: Note -> NotesSet -> Subject (admin_name, display_name)
2. Cloudflare R2 Presigned URL & S3/CDN Download Resolver
3. Stateful LlamaCloud API Key Rotation & Quota Failover (Agentic tier)
4. AST Syntax-Aware Dynamic Markdown Chunker (preserves Mermaid diagrams, code blocks, tables)
5. Idempotent MongoDB chunk storage and note lifecycle tracking

Usage:
  # Ingest 3 notes (default testing limit):
  python ingestion.py --limit 3

  # Ingest ALL pending notes in the database (Special CLI Arg):
  python ingestion.py --all

  # Ingest a specific note by ID:
  python ingestion.py --note-id 6a7e080b2c7786b0a0fd54e4
"""

import os
import sys
import re
import time
import json
import argparse
import tempfile
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from typing import List, Dict, Any, Optional, Tuple
from bson import ObjectId
from pymongo import MongoClient
from dotenv import load_dotenv

# Load local environment variables
load_dotenv()


# ============================================================
# 1. R2 PRESIGNED URL & DOWNLOAD RESOLVER
# ============================================================

def resolve_download_url(note: Dict[str, Any]) -> str:
    """
    Resolves the accessible download URL for a note:
    1. Direct file_url if HTTP(S)
    2. Backend /api/r2-read-url endpoint with r2StorageKey
    3. R2_PUBLIC_URL / R2_CUSTOM_DOMAIN public bucket domain
    4. Direct Boto3 R2 S3 Presigner (if AWS/R2 keys are present in env)
    """
    # 1. Check direct file_url if already a full HTTP(S) link
    file_url = note.get("file_url", "").strip() if isinstance(note.get("file_url"), str) else ""
    if file_url and (file_url.startswith("http://") or file_url.startswith("https://")):
        return file_url

    r2_key = note.get("r2StorageKey") or note.get("r2_storage_key") or ""
    r2_key = str(r2_key).strip()

    if not r2_key:
        raise ValueError(f"Note {note.get('_id')} has no valid 'r2StorageKey' or 'file_url'.")

    # 2. Query Backend R2 Presigned URL Endpoint
    base_url = os.getenv("API_BASE_URL") or os.getenv("BACKEND_URL") or os.getenv("R2_PRESIGNED_ENDPOINT")
    if base_url:
        clean_base = base_url.rstrip("/")
        if not clean_base.endswith("/api/r2-read-url") and "/api/" not in clean_base:
            endpoint = f"{clean_base}/api/r2-read-url?key={urllib.parse.quote(r2_key)}"
        elif "?" not in clean_base:
            endpoint = f"{clean_base}?key={urllib.parse.quote(r2_key)}"
        else:
            endpoint = f"{clean_base}&key={urllib.parse.quote(r2_key)}"

        try:
            req = urllib.request.Request(
                endpoint,
                headers={
                    "User-Agent": "KiitKatalog-Ingestion-VM/2.0",
                    "Accept": "application/json"
                }
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                signed_url = (
                    data.get("url") or 
                    data.get("presigned_url") or 
                    data.get("download_url") or 
                    data.get("read_url") or
                    data.get("signedUrl")
                )
                if signed_url:
                    return signed_url
        except Exception as e:
            print(f"  [!] Warning: API Presigned endpoint error ({endpoint}): {e}")

    # 3. Direct Public R2 CDN domain fallback
    pub_domain = os.getenv("R2_PUBLIC_URL") or os.getenv("R2_CUSTOM_DOMAIN")
    if pub_domain:
        clean_pub = pub_domain.rstrip("/")
        clean_key = r2_key.lstrip("/")
        return f"{clean_pub}/{clean_key}"

    # 4. Direct Boto3 R2 S3 Presigner (if AWS/R2 env vars are present)
    r2_account_id = os.getenv("R2_ACCOUNT_ID")
    r2_access_key = os.getenv("R2_ACCESS_KEY_ID")
    r2_secret_key = os.getenv("R2_SECRET_ACCESS_KEY")
    r2_bucket = os.getenv("R2_BUCKET_NAME", "kiitkatalog")

    if r2_account_id and r2_access_key and r2_secret_key:
        try:
            import boto3
            from botocore.config import Config
            s3_client = boto3.client(
                "s3",
                endpoint_url=f"https://{r2_account_id}.r2.cloudflarestorage.com",
                aws_access_key_id=r2_access_key,
                aws_secret_access_key=r2_secret_key,
                config=Config(signature_version="s3v4")
            )
            signed_url = s3_client.generate_presigned_url(
                "get_object",
                Params={"Bucket": r2_bucket, "Key": r2_key},
                ExpiresIn=3600
            )
            return signed_url
        except Exception as e:
            print(f"  [!] Direct boto3 R2 signing failed: {e}")

    raise ValueError(
        f"Unable to resolve download URL for r2StorageKey '{r2_key}'. "
        f"Please set API_BASE_URL, R2_PUBLIC_URL, or R2 credentials in .env"
    )


# ============================================================
# 2. AST SYNTAX-AWARE DYNAMIC MARKDOWN CHUNKER
# ============================================================

def classify_block(block: str) -> Tuple[str, bool]:
    """Identifies if a block is an atomic unit that must not be split across chunks."""
    stripped = block.strip()
    if stripped.startswith("```mermaid"):
        return "mermaid", True
    elif stripped.startswith("```"):
        return "code", True
    elif stripped.startswith("|") and ("|" in stripped[1:]):
        return "table", True
    return "text", False


def chunk_markdown_with_overlap(
    markdown_full: str, 
    max_tokens: int = 700, 
    overlap_tokens: int = 100
) -> List[Dict[str, Any]]:
    """
    Chunks markdown text continuously with sliding overlap while tracking page numbers
    and preserving atomic blocks (Mermaid diagrams, tables, and code snippets).
    """
    raw_pages = re.split(r"\n---\n|\f", markdown_full)
    tagged_doc = ""
    for page_idx, page_content in enumerate(raw_pages, start=1):
        if page_content.strip():
            tagged_doc += f"\n\n<!-- PAGE_MARKER: {page_idx} -->\n\n" + page_content

    summary_prefix_pat = r"(?:<!--\s*SUMMARY:[\s\S]*?-->\s*|(?:>\s*)?\*\*Summary:\*\*[^\n]+\n\s*)?"
    pattern = rf"(<!-- PAGE_MARKER: \d+ -->|{summary_prefix_pat}```[\s\S]*?```|{summary_prefix_pat}\|[\s\S]*?\|\n\n|(?=^#{{1,4}}\s))"
    raw_blocks = [b.strip() for b in re.split(pattern, tagged_doc, flags=re.MULTILINE) if b.strip()]

    chunks: List[Dict[str, Any]] = []
    current_blocks: List[str] = []
    current_tokens = 0
    current_page = 1
    chunk_pages: set = set()

    for block in raw_blocks:
        page_match = re.match(r"<!-- PAGE_MARKER: (\d+) -->", block)
        if page_match:
            current_page = int(page_match.group(1))
            continue

        chunk_pages.add(current_page)
        block_type, is_atomic = classify_block(block)
        block_tokens = max(1, len(block) // 4)

        # Atomic unit (Mermaid, Table, Code Block)
        if is_atomic:
            if current_blocks:
                combined = "\n\n".join(current_blocks).strip()
                sorted_pages = sorted(list(chunk_pages))
                chunks.append({
                    "text": combined,
                    "token_count": max(1, len(combined) // 4),
                    "block_type": "text",
                    "is_atomic": False,
                    "page_number": sorted_pages[0],
                    "end_page_number": sorted_pages[-1],
                    "pages": sorted_pages
                })
                current_blocks = []
                current_tokens = 0
                chunk_pages = {current_page}

            chunks.append({
                "text": block,
                "token_count": block_tokens,
                "block_type": block_type,
                "is_atomic": True,
                "page_number": current_page,
                "end_page_number": current_page,
                "pages": [current_page]
            })
            continue

        # Standard text accumulation with sliding overlap
        if current_tokens + block_tokens <= max_tokens:
            current_blocks.append(block)
            current_tokens += block_tokens
        else:
            if current_blocks:
                combined = "\n\n".join(current_blocks).strip()
                sorted_pages = sorted(list(chunk_pages))
                chunks.append({
                    "text": combined,
                    "token_count": max(1, len(combined) // 4),
                    "block_type": "text",
                    "is_atomic": False,
                    "page_number": sorted_pages[0],
                    "end_page_number": sorted_pages[-1],
                    "pages": sorted_pages
                })

                # Sliding overlap: Carry forward trailing blocks
                overlap_blocks = []
                overlap_accum = 0
                for b in reversed(current_blocks):
                    b_tok = max(1, len(b) // 4)
                    if overlap_accum + b_tok <= overlap_tokens:
                        overlap_blocks.insert(0, b)
                        overlap_accum += b_tok
                    else:
                        break
                current_blocks = overlap_blocks
                current_tokens = overlap_accum
                chunk_pages = {current_page}

            current_blocks.append(block)
            current_tokens += block_tokens

    if current_blocks:
        combined = "\n\n".join(current_blocks).strip()
        sorted_pages = sorted(list(chunk_pages)) if chunk_pages else [current_page]
        chunks.append({
            "text": combined,
            "token_count": max(1, len(combined) // 4),
            "block_type": "text",
            "is_atomic": False,
            "page_number": sorted_pages[0],
            "end_page_number": sorted_pages[-1],
            "pages": sorted_pages
        })

    return chunks


# ============================================================
# 3. STATEFUL LLAMACLOUD API KEY ROTATOR
# ============================================================

DEFAULT_PARSING_INSTRUCTION = (
    "These documents are academic lecture notes, textbooks, and university study materials.\n"
    "1. Extract all text clearly and preserve section headers (#, ##, ###) and hierarchy.\n"
    "2. Format tables as clean Markdown tables.\n"
    "3. IMPORTANT: For every flowchart, Mermaid diagram, chart, architectural figure, matrix/code snippet, or complex table, add a concise 1-2 sentence semantic summary header right above it:\n"
    "**Summary:** [Explain purpose, key concepts, and technical takeaway of this diagram/table/matrix]\n"
    "4. For regular sections, ensure key concepts and terminology are clearly formatted."
)



class LlamaCloudRotator:
    """
    Stateful API Key Rotator.
    Rotates to the next key on quota/rate-limit errors and remembers
    the active key index across document iterations.
    """
    def __init__(self, raw_keys: str, parsing_instruction: Optional[str] = None):
        self.keys = [k.strip() for k in raw_keys.split(",") if k.strip()]
        if not self.keys:
            raise ValueError("No LlamaCloud API keys found. Please set LLAMA_CLOUD_API_KEY in .env")
        self.active_index = 0
        self.parsing_instruction = parsing_instruction or DEFAULT_PARSING_INSTRUCTION

    def parse(self, file_path: str):
        try:
            from llama_cloud import LlamaCloud
        except ImportError:
            raise ImportError("llama-cloud package not installed. Run: pip install llama-cloud")

        total_keys = len(self.keys)
        attempts = 0
        last_err = None

        while attempts < total_keys:
            key = self.keys[self.active_index]
            masked = key[:6] + "..." + key[-4:] if len(key) > 10 else "***"
            print(f"  [*] LlamaCloud using key {self.active_index + 1}/{total_keys} ({masked})...")
            try:
                client = LlamaCloud(api_key=key)
                with open(file_path, "rb") as f:
                    file_obj = client.files.create(file=f, purpose="parse")
                result = client.parsing.parse(
                    file_id=file_obj.id,
                    tier="agentic",
                    version="latest",
                    agentic_options={"custom_prompt": self.parsing_instruction},
                    expand=["markdown_full", "text_full"],
                    verbose=False
                )
                print(f"  [✓] Parsed successfully with key {self.active_index + 1}/{total_keys}.")
                return result
            except Exception as e:
                last_err = e
                print(f"  [!] Key {self.active_index + 1} failed: {e}")
                # Rotate index to next key
                self.active_index = (self.active_index + 1) % total_keys
                attempts += 1
                if attempts < total_keys:
                    print(f"  [*] Rotating to next API key ({self.active_index + 1}/{total_keys})...")

        raise RuntimeError(f"All {total_keys} LlamaCloud API key(s) exhausted. Last error: {last_err}")


# ============================================================
# 4. NOMIC EMBEDDING ENGINE
# ============================================================

class EmbeddingEngine:
    """
    Batched embedding generator using nomic-embed-text-v1.5.
    Applies the required 'search_document:' prefix for document chunks.
    """
    def __init__(
        self, 
        model_name: str = "nomic-ai/nomic-embed-text-v1.5", 
        dimension: int = 768,
        doc_prefix: str = "search_document:"
    ):
        self.model_name = model_name
        self.dimension = dimension
        self.doc_prefix = doc_prefix
        self._model = None

    @property
    def model(self):
        if self._model is None:
            try:
                from sentence_transformers import SentenceTransformer
            except ImportError:
                raise ImportError("sentence-transformers is required. Run: pip install sentence-transformers")
            print(f"  [*] Loading embedding model '{self.model_name}' (dim={self.dimension})...")
            self._model = SentenceTransformer(
                self.model_name,
                trust_remote_code=True,
                truncate_dim=self.dimension
            )
            print(f"  [✓] Embedding model '{self.model_name}' loaded successfully.")
        return self._model

    def generate_embeddings(self, texts: List[str], batch_size: int = 32) -> List[List[float]]:
        if not texts:
            return []
        
        prefixed_texts = [f"{self.doc_prefix} {t.strip()}" for t in texts]
        vectors = self.model.encode(
            prefixed_texts,
            batch_size=batch_size,
            normalize_embeddings=True,
            show_progress_bar=False,
            convert_to_numpy=True
        )
        return [v.astype(float).tolist() for v in vectors]


# ============================================================
# 5. INGESTION ENGINE
# ============================================================

def clean_for_embedding(text: str) -> str:
    """
    Cleans text/markdown to eliminate token noise for vector embeddings
    while retaining semantic and structural context.
    """
    # 1. Remove HTML comments and raw tags
    text = re.sub(r"<!--[\s\S]*?-->", "", text)
    text = re.sub(r"<[^>]+>", "", text)

    # 2. Convert markdown links [text](url) -> text
    text = re.sub(r"\[([^\]]+)\]\([^)]+\)", r"\1", text)

    # 3. Remove image embeds ![alt](url)
    text = re.sub(r"!\[[^\]]*\]\([^)]+\)", "", text)

    # 4. Remove horizontal rules & decorative dividers (---, ***, ===)
    text = re.sub(r"^[ \t]*[-*_]{3,}[ \t]*$", "", text, flags=re.MULTILINE)

    # 5. Normalize excess whitespace/blank lines
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def generate_fallback_summary(raw_text: str, block_type: str) -> Optional[str]:
    """Generates an intelligent semantic summary for atomic blocks (Mermaid, Table, Code) when parser omits it."""
    if block_type == "mermaid":
        # Extract node descriptions inside brackets [], (()), (), {}, etc.
        nodes = re.findall(r"\[([^\]]+)\]|\(\(([^)]+)\)\)|\(([^)]+)\)|\{([^}]+)\}", raw_text)
        labels = []
        for match in nodes:
            for m in match:
                clean_m = m.strip()
                if clean_m and clean_m not in labels and not clean_m.isdigit() and len(clean_m) > 1:
                    labels.append(clean_m)
        if labels:
            return f"Flowchart/diagram workflow representing: {' -> '.join(labels[:8])}"
        return "Flowchart diagram illustrating conceptual workflow."

    elif block_type == "table":
        # Extract headers from markdown table
        lines = [l.strip() for l in raw_text.splitlines() if l.strip().startswith("|")]
        if lines:
            headers = [h.strip() for h in lines[0].split("|") if h.strip() and not re.match(r"^:?-+:?$", h.strip())]
            if headers:
                return f"Data table with attributes: {', '.join(headers[:8])}"
        return "Structured data table."

    elif block_type == "code":
        first_line = raw_text.strip().splitlines()[0].replace("```", "").strip()
        lang = first_line if first_line else "snippet"
        return f"Code implementation ({lang})"

    return None


def extract_summary_and_clean_text(raw_text: str, block_type: str) -> Tuple[str, Optional[str]]:
    """
    Extracts embedded <!-- SUMMARY: ... --> or **Summary:** ... commentary if present.
    Falls back to intelligent structural summary for atomic blocks (Mermaid/Table/Code).
    Returns (cleaned_text, summary_str).
    """
    # 1. Check HTML comment format: <!-- SUMMARY: ... -->
    summary_match = re.search(r"<!--\s*SUMMARY:\s*([\s\S]*?)\s*-->", raw_text, re.IGNORECASE)
    if summary_match:
        summary = summary_match.group(1).strip()
        cleaned_text = re.sub(r"<!--\s*SUMMARY:\s*[\s\S]*?\s*-->\n*", "", raw_text).strip()
        return cleaned_text, summary

    # 2. Check Markdown bold prefix: **Summary:** ... or > **Summary:** ...
    summary_md_match = re.search(r"(?:^|\n)(?:>\s*)?\*\*Summary:\*\*\s*([^\n]+(?:\n(?!\n|```|\|)[^\n]+)*)", raw_text, re.IGNORECASE)
    if summary_md_match:
        summary = summary_md_match.group(1).strip()
        cleaned_text = re.sub(r"(?:^|\n)(?:>\s*)?\*\*Summary:\*\*\s*[^\n]+(?:\n(?!\n|```|\|)[^\n]+)*\n*", "\n", raw_text).strip()
        return cleaned_text, summary

    # 3. Automatic fallback for atomic blocks (Mermaid, Table, Code) if parser omitted summary header
    fallback = generate_fallback_summary(raw_text, block_type)
    return raw_text.strip(), fallback


class IngestionEngine:
    def __init__(self):
        mongo_uri = os.getenv("MONGODB_URI")
        if not mongo_uri:
            raise ValueError("MONGODB_URI is required in .env or environment.")

        self.client = MongoClient(mongo_uri)
        env_db = os.getenv("MONGODB_DB_NAME")
        if env_db:
            self.db = self.client[env_db]
        else:
            default_db = self.client.get_default_database()
            self.db = default_db if default_db is not None else self.client["test"]

        self.collection_name = os.getenv("MONGODB_COLLECTION_NAME", "chunks")
        self.chunks_col = self.db[self.collection_name]

        raw_keys = os.getenv("LLAMA_CLOUD_API_KEY", "")
        self.rotator = LlamaCloudRotator(raw_keys)

        model_name = os.getenv("EMBEDDING_MODEL_NAME", "nomic-ai/nomic-embed-text-v1.5")
        dim = int(os.getenv("EMBEDDING_DIMENSION", "768"))
        self.embedder = EmbeddingEngine(model_name=model_name, dimension=dim)

        print("=" * 70)
        print(" 🚀 KiitKatalog Autonomous Ingestion Engine Initialized")
        print("=" * 70)
        print(f" [💾 Database]:             '{self.db.name}'")
        print(f" [🔑 LlamaCloud Keys]:      {len(self.rotator.keys)} configured with auto-rotation")
        print(f" [🧠 Embedding Model]:      '{model_name}' ({dim}-dim)")
        print("=" * 70)

    def resolve_dynamic_metadata(self, note: Dict[str, Any]) -> Dict[str, Any]:
        """
        Dynamically extracts the complete academic metadata graph from the DB:
        Note -> NotesSet -> Subject
        """
        note_id = note["_id"]
        notes_set_id = note.get("notes_set_id")
        
        meta = {
            "note_id": ObjectId(note_id) if isinstance(note_id, str) else note_id,
            "title": note.get("title", f"{note_id}.pdf"),
            "chapter": note.get("chapter", "").strip(),
            "description": note.get("description", "").strip(),
            "content_type": note.get("content_type", "teacher-material"),
            "file_type": note.get("file_type", "pdf"),
            "r2StorageKey": note.get("r2StorageKey", ""),
            "upvote_count": note.get("upvote_count", 0),
            "notes_set_id": None,
            "notes_set_name": "General Notes",
            "subject_id": None,
            "subject_code": "GENERAL",
            "subject_name": "General Subject",
            "subject_description": "",
            "subject_aliases": []
        }

        if notes_set_id:
            ns_oid = ObjectId(notes_set_id) if isinstance(notes_set_id, str) else notes_set_id
            meta["notes_set_id"] = ns_oid
            notes_set = self.db.notes_sets.find_one({"_id": ns_oid})
            
            if notes_set:
                meta["notes_set_name"] = notes_set.get("display_name", meta["notes_set_name"])
                subject_id = notes_set.get("subject_id")
                
                if subject_id:
                    s_oid = ObjectId(subject_id) if isinstance(subject_id, str) else subject_id
                    meta["subject_id"] = s_oid
                    
                    subject = self.db.subjects.find_one({"_id": s_oid})
                    if subject:
                        meta["subject_code"] = subject.get("admin_name", "GENERAL").upper().strip()
                        meta["subject_name"] = subject.get("display_name", "General Subject").strip()
                        meta["subject_description"] = subject.get("description", "").strip()
                        meta["subject_aliases"] = subject.get("aliases", [])

        return meta

    def process_single_note(self, note: Dict[str, Any]) -> bool:
        """Processes a single note document through download, parsing, chunking, embedding, and storage."""
        meta = self.resolve_dynamic_metadata(note)
        note_id = meta["note_id"]
        title = meta["title"]
        source_filename = title if title.endswith(".pdf") else f"{title}.pdf"

        print(f"\n[{datetime.now(timezone.utc).strftime('%H:%M:%S')}] 📄 Processing Note: '{title}'")
        print(f"  • Note ID:     {note_id}")
        print(f"  • Notes Set:   {meta['notes_set_name']} (ID: {meta['notes_set_id']})")
        print(f"  • Subject:     {meta['subject_name']} [{meta['subject_code']}] (ID: {meta['subject_id']})")
        print(f"  • R2 Key:      {meta['r2StorageKey'] or '(None)'}")

        temp_pdf = None
        try:
            # 1. Resolve Accessible PDF Download URL
            download_url = resolve_download_url(note)
            print(f"  [*] Downloading PDF from: {download_url[:75]}...")

            with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
                temp_pdf = tmp.name
                urllib.request.urlretrieve(download_url, temp_pdf)

            # 2. Parse PDF with LlamaCloud (with stateful rotation and parsing_instruction)
            parse_result = self.rotator.parse(temp_pdf)
            markdown_full = parse_result.markdown_full or ""
            print(f"  [✓] PDF parsed successfully ({len(markdown_full)} characters).")

            # 3. Dynamic Syntax-Aware AST Chunking
            raw_chunks = chunk_markdown_with_overlap(markdown_full, max_tokens=700, overlap_tokens=100)
            print(f"  [✓] Generated {len(raw_chunks)} dynamic chunks (atomic tables/diagrams preserved).")

            if not raw_chunks:
                print(f"  [!] Warning: No chunks generated for Note '{title}'.")
                return True

            # 4. Prepare Embeddings Target Texts (Decoupled Semantic Text vs Raw Content)
            # For atomic blocks (tables/mermaid/diagrams): Embed summary or descriptive header
            # For text chunks: Embed the text itself with academic context
            embedding_input_texts: List[str] = []
            cleaned_chunks: List[Dict[str, Any]] = []

            for c in raw_chunks:
                raw_chunk_text = c["text"]
                block_type = c["block_type"]
                cleaned_text, summary = extract_summary_and_clean_text(raw_chunk_text, block_type)

                # Context prefix gives strong academic signal for vector search
                academic_prefix = f"Subject: {meta['subject_name']} ({meta['subject_code']}) | Module: {meta['chapter']}"
                
                if summary:
                    # Non-text / atomic block with high-semantic summary
                    embed_text = f"{academic_prefix} | {block_type.capitalize()}: {summary}"
                elif c["is_atomic"]:
                    # Non-text block without explicit summary: use clean text / code snippet
                    embed_text = f"{academic_prefix} | {block_type.capitalize()}: {cleaned_text[:500]}"
                else:
                    # Regular text chunk
                    embed_text = f"{academic_prefix}\n{cleaned_text}"

                # Sanitize embedding string to eliminate formatting noise
                embed_text = clean_for_embedding(embed_text)

                embedding_input_texts.append(embed_text)
                cleaned_chunks.append({
                    **c,
                    "text": cleaned_text,
                    "summary": summary
                })

            # 5. Generate Vector Embeddings using Nomic v1.5
            print(f"  [*] Generating Nomic vector embeddings for {len(embedding_input_texts)} chunks...")
            vectors = self.embedder.generate_embeddings(embedding_input_texts, batch_size=32)
            print(f"  [✓] Successfully generated {len(vectors)} embeddings.")

            # 6. Build Enriched Target MongoDB Documents
            now = datetime.now(timezone.utc)
            chunk_docs = []
            for idx, (c, vec) in enumerate(zip(cleaned_chunks, vectors)):
                chunk_docs.append({
                    "subject_code": meta["subject_code"],
                    "subject_name": meta["subject_name"],
                    "subject_description": meta["subject_description"],
                    "subject_id": meta["subject_id"],
                    "notes_set_name": meta["notes_set_name"],
                    "notes_set_id": meta["notes_set_id"],
                    "note_id": note_id,
                    "source_file": source_filename,
                    "module_name": meta["chapter"],
                    "content_type": meta["content_type"],
                    "file_type": meta["file_type"],
                    "page_number": c["page_number"],
                    "end_page_number": c["end_page_number"],
                    "pages": c["pages"],
                    "text": c["text"],                 # Raw content (table/mermaid/markdown) for LLM
                    "summary": c["summary"],           # Semantic summary (for tables/mermaid/diagrams)
                    "embedding": vec,                  # 768-dim vector for Atlas Vector Search
                    "token_count": c["token_count"],
                    "chunk_index": idx,
                    "block_type": c["block_type"],
                    "is_atomic": c["is_atomic"],
                    "createdAt": now,
                    "updatedAt": now
                })

            # 7. Idempotent Target DB Insertion
            self.chunks_col.delete_many({"note_id": note_id})
            if chunk_docs:
                self.chunks_col.insert_many(chunk_docs)

            # 8. Update Note Status in Target DB (strictly rag_processing_status only)
            self.db.notes.update_one(
                {"_id": note_id},
                {
                    "$set": {
                        "rag_processing_status": "completed"
                    }
                },
                upsert=True
            )

            print(f"  [✓] SUCCESS: Stored {len(chunk_docs)} embedded chunks into '{self.db.name}.chunks'.")
            return True

        except Exception as e:
            print(f"  [!] FAILED to process Note '{title}': {e}")
            self.db.notes.update_one(
                {"_id": note_id},
                {
                    "$set": {
                        "rag_processing_status": "failed"
                    }
                },
                upsert=True
            )
            return False

        finally:
            if temp_pdf and os.path.exists(temp_pdf):
                try:
                    os.remove(temp_pdf)
                except Exception:
                    pass

    def run(self, limit: int = 3, note_id: Optional[str] = None):
        """Fetches up to `limit` notes and processes them."""
        if note_id:
            query = {"_id": ObjectId(note_id)}
        else:
            query = {
                "$or": [
                    {"rag_processing_status": {"$in": ["pending", "failed"]}},
                    {"rag_processing_status": {"$exists": False}}
                ],
                "is_active": True
            }

        print(f"\n[*] Querying up to {limit} note(s) from Database: '{self.db.name}'...")
        cursor = self.db.notes.find(query).limit(limit)
        notes = list(cursor)

        if not notes:
            print(f"[✓] No pending notes found. Everything in '{self.db.name}' is up to date!")
            return 0

        print(f"[*] Found {len(notes)} note(s) ready for ingestion.")
        successful = 0
        for i, note in enumerate(notes, start=1):
            print(f"\n--- Note {i}/{len(notes)} ---")
            if self.process_single_note(note):
                successful += 1

        print("\n" + "=" * 70)
        print(f"[✓] BATCH COMPLETED: {successful}/{len(notes)} notes successfully processed & stored.")
        print(f"    Database: '{self.db.name}' | Collection: 'chunks'")
        print("=" * 70)
        return successful

    def run_all(self, batch_size: int = 10):
        """Loops through ALL pending notes in the database until complete."""
        base_query = {
            "$or": [
                {"rag_processing_status": {"$in": ["pending", "failed"]}},
                {"rag_processing_status": {"$exists": False}}
            ],
            "is_active": True
        }
        initial_total = self.db.notes.count_documents(base_query)
        if initial_total == 0:
            print(f"\n[✓] No pending notes found. Everything in '{self.db.name}' is up to date!")
            return 0

        print(f"\n[*] STARTING FULL INGESTION FOR {initial_total} PENDING NOTE(S)...")
        total_attempted = 0
        total_successful = 0
        iteration = 1
        seen_note_ids = set()

        while total_attempted < initial_total:
            batch_query = {
                **base_query,
                "_id": {"$nin": list(seen_note_ids)} if seen_note_ids else {"$exists": True}
            }
            cursor = self.db.notes.find(batch_query).limit(batch_size)
            batch = list(cursor)
            if not batch:
                break

            remaining_in_run = max(0, initial_total - total_attempted)
            print(f"\n>>> Batch #{iteration} | Remaining Notes: {remaining_in_run}")

            for note in batch:
                note_id = note.get("_id")
                seen_note_ids.add(note_id)
                total_attempted += 1

                print(f"\n--- Note [{total_attempted}/{initial_total}] ---")
                if self.process_single_note(note):
                    total_successful += 1

            iteration += 1

        print("\n" + "=" * 70)
        print(f"[✓] INGESTION FINISHED! Successfully processed: {total_successful}/{total_attempted} (Total in DB: {initial_total})")
        print(f"    Database: '{self.db.name}' | Collection: 'chunks'")
        print("=" * 70)
        return total_successful


# ============================================================
# 6. CLEAN CLI ENTRYPOINT
# ============================================================

def parse_args():
    parser = argparse.ArgumentParser(description="KiitKatalog Cloud VM Automated Ingestion Engine")
    parser.add_argument("--all", action="store_true", help="Process ALL pending notes in the database until finished")
    parser.add_argument("--limit", type=int, default=3, help="Number of notes to process (default: 3 when --all is not set)")
    parser.add_argument("--note-id", type=str, default=None, help="Process a single specific note by MongoDB _id")
    return parser.parse_args()


def main():
    args = parse_args()
    engine = IngestionEngine()

    if args.all:
        engine.run_all(batch_size=10)
    else:
        engine.run(limit=args.limit, note_id=args.note_id)


if __name__ == "__main__":
    main()

