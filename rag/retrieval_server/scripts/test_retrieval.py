import argparse
import json
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from app.pipeline import retrieve_chunks  # noqa: E402


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Run the retrieval pipeline once.")
    parser.add_argument("query", help="Finalized standalone query to retrieve for.")
    parser.add_argument("--subject-code", required=True, help="Subject admin_name code to filter by.")
    parser.add_argument("--top-k", type=int, default=None, help="Final chunks to return.")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    chunks = retrieve_chunks(
        query=args.query,
        subject_code=args.subject_code,
        top_k=args.top_k,
    )

    print(json.dumps([chunk.model_dump() for chunk in chunks], indent=2))


if __name__ == "__main__":
    main()
