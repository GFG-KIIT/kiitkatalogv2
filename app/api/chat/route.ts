import { NextResponse } from "next/server";
import { isAiEnabled } from "@/lib/feature-flags";

export async function POST() {
  if (!isAiEnabled()) {
    return NextResponse.json(
      { error: "AI assistant is disabled." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    {
      error:
        "AI chat backend is not configured yet. Wire the Gemini RAG pipeline here.",
    },
    { status: 501 }
  );
}
