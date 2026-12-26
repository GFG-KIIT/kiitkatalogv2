/**
 * Server-side runtime feature flag for the AI assistant.
 * Reads `process.env.AI_ENABLED` on each request (never `NEXT_PUBLIC_*`)
 * so the feature can be toggled in environment settings without a rebuild/redeploy.
 */
export function isAiEnabled(): boolean {
  if (typeof window !== "undefined") {
    throw new Error("isAiEnabled() must only be called on the server.");
  }
  return process.env.AI_ENABLED?.trim().toLowerCase() === "true";
}
