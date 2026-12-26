const isDev = process.env.NODE_ENV !== "production";

function safeMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Unknown error";
}

export function logError(scope: string, err: unknown): void {
  if (isDev) {
     
    console.error(`[${scope}]`, err);
    return;
  }
  const name = err instanceof Error ? err.name : "Error";
  // Production: name + message only. Never the full error/request object.
   
  console.error(`[${scope}] ${name}: ${safeMessage(err)}`);
}

export function logWarning(scope: string, message: string): void {
   
  console.warn(`[${scope}] ${message}`);
}
