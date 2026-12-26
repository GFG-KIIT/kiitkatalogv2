"""
KiitKatalog - MongoDB Atlas Vector Search & Standard Index Initializer

Creates the required Atlas Vector Search Index (`vector_index`) on the `chunks` collection
for nomic-embed-text-v1.5 (768-dim, cosine similarity) and any standard metadata indexes.

Note:
  - You only need to run this script ONCE during initial database setup.
  - MongoDB Atlas automatically indexes any new documents inserted in future ingestion runs.
  - Recommended order: Run ingestion on at least 1 note first (so the `chunks` collection exists),
    then run this script once.

Usage:
  python create_vector_index.py
  python create_vector_index.py --db production --collection chunks
"""

import os
import sys
import time
import argparse
import certifi
from pymongo import MongoClient
from pymongo.operations import SearchIndexModel
from dotenv import load_dotenv

load_dotenv()


def parse_args():
    parser = argparse.ArgumentParser(description="Initialize MongoDB Vector Search & Metadata Indexes")
    parser.add_argument("--db", type=str, default=None, help="Target database name (defaults to MONGODB_DB_NAME or URI database or 'test')")
    parser.add_argument("--collection", type=str, default="chunks", help="Target collection name (default: 'chunks')")
    parser.add_argument("--index-name", type=str, default="vector_index", help="Atlas Vector Search index name (default: 'vector_index')")
    return parser.parse_args()


def init_indexes():
    args = parse_args()
    
    mongo_uri = os.getenv("MONGODB_URI")
    if not mongo_uri:
        print("[!] ERROR: MONGODB_URI is not set in environment or .env file.")
        sys.exit(1)

    try:
        client = MongoClient(mongo_uri, tlsCAFile=certifi.where())
    except Exception:
        client = MongoClient(mongo_uri)
    
    # Determine database
    if args.db:
        db_name = args.db
    elif os.getenv("MONGODB_DB_NAME"):
        db_name = os.getenv("MONGODB_DB_NAME")
    else:
        default_db = client.get_default_database()
        db_name = default_db.name if default_db is not None else "test"

    db = client[db_name]
    chunks_col = db[args.collection]

    print("=" * 65)
    print(f"🚀 Initializing Indexes for MongoDB: '{db_name}.{args.collection}'")
    print("=" * 65)

    # 1. Standard compound and lookup indexes
    print("\n[*] Creating standard metadata indexes...")
    try:
        chunks_col.create_index([("note_id", 1)], name="idx_note_id")
        chunks_col.create_index([("subject_code", 1)], name="idx_subject_code")
        chunks_col.create_index([("chunk_index", 1)], name="idx_chunk_index")
        print("  [✓] Standard indexes created: 'idx_note_id', 'idx_subject_code', 'idx_chunk_index'.")
    except Exception as e:
        print(f"  [!] Note on standard indexes: {e}")

    # 2. Check if Atlas Search Index already exists
    print(f"\n[*] Checking Atlas Vector Search index '{args.index_name}'...")
    existing_indexes = []
    try:
        existing_indexes = list(chunks_col.list_search_indexes())
    except Exception as e:
        print(f"  [!] Note while querying existing search indexes: {e}")

    found_idx = next((idx for idx in existing_indexes if idx.get("name") == args.index_name), None)

    if found_idx:
        print(f"  [i] Index '{args.index_name}' already exists (Status: {found_idx.get('status')}, Queryable: {found_idx.get('queryable')}).")
        if found_idx.get("queryable"):
            print("\n[✓] Vector Search Index is ALREADY ACTIVE and READY for queries!")
            return
    else:
        # 3. Define Vector Search Index Schema
        # 768 dimensions for nomic-ai/nomic-embed-text-v1.5
        search_index_definition = {
            "fields": [
                {
                    "type": "vector",
                    "path": "embedding",
                    "numDimensions": 768,
                    "similarity": "cosine"
                },
                {
                    "type": "filter",
                    "path": "subject_code"
                },
                {
                    "type": "filter",
                    "path": "note_id"
                }
            ]
        }

        search_index_model = SearchIndexModel(
            definition=search_index_definition,
            name=args.index_name,
            type="vectorSearch"
        )

        print(f"  [*] Submitting '{args.index_name}' creation request to MongoDB Atlas...")
        try:
            res = chunks_col.create_search_index(model=search_index_model)
            print(f"  [✓] Creation request accepted. Index name: '{res}'")
        except Exception as e:
            print(f"  [!] Failed to create search index via API: {e}")
            print("\n  If your cluster does not support programmatic index creation,")
            print("  create it manually in the Atlas Web UI with this JSON:")
            import json
            print(json.dumps(search_index_definition, indent=2))
            return

    # 4. Poll until the index becomes ACTIVE and queryable
    print("\n[*] Waiting for Atlas Vector Search index to build and become queryable...")
    start_time = time.time()
    while True:
        try:
            indexes = list(chunks_col.list_search_indexes(args.index_name))
            if indexes:
                curr = indexes[0]
                status = curr.get("status", "BUILDING")
                is_queryable = curr.get("queryable", False)

                if is_queryable or status == "READY":
                    print(f"\n[✓] SUCCESS: Index '{args.index_name}' is ACTIVE and ready for vector search!")
                    break
                else:
                    elapsed = int(time.time() - start_time)
                    print(f"  ... Status: {status} (elapsed: {elapsed}s)", end="\r", flush=True)
        except Exception as e:
            print(f"  ... waiting for index status ({e})", end="\r", flush=True)

        time.sleep(4)

    print("\n" + "=" * 65)
    print("✨ Index setup complete! You can now run vector searches.")
    print("=" * 65)


if __name__ == "__main__":
    init_indexes()
