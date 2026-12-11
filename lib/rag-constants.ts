// ============================================================
// RAG INGESTION PIPELINE CONSTANTS
// ============================================================
// Shared between the admin management routes (app/api/admin/rag/*)
// and the ingestion pipeline that will claim work from this queue.
// Keep these here — not scattered as magic numbers — since both
// sides must agree on them exactly.
//
// Note.rag_processing_status is a three-value enum: 'unmarked' |
// 'pending' | 'done'. There is deliberately no 'processing' or
// 'failed' value:
//   - in-flight   = status 'pending' + a fresh (non-stale) lease
//   - failed      = status 'pending' + rag_attempts >= RAG_RETRY_CAP
// Both are derived from these constants at query time, never stored.
// ============================================================

// A 'pending' note whose rag_attempts has reached this cap is
// considered permanently failed until an admin resets it.
export const RAG_RETRY_CAP = 3;

// A 'pending' note whose rag_claimed_at lease is older than this is
// considered stale — safe to reclaim (pipeline) or unmark (admin),
// since the worker that claimed it is assumed dead/crashed.
export const RAG_LEASE_STALE_MS = 15 * 60 * 1000; // 15 minutes

export type LeaseState = 'none' | 'active' | 'stale';

/**
 * Derives the current lease state from rag_claimed_at.
 * 'none'   — never claimed (rag_claimed_at is null)
 * 'active' — claimed within the last RAG_LEASE_STALE_MS
 * 'stale'  — claimed, but the lease has expired
 */
export function getLeaseState(claimedAt: Date | string | null | undefined): LeaseState {
  if (!claimedAt) return 'none';
  const age = Date.now() - new Date(claimedAt).getTime();
  return age > RAG_LEASE_STALE_MS ? 'stale' : 'active';
}

/**
 * True when a note's lease is safe to touch (unmark/reclaim) —
 * i.e. it is not actively held by a live worker.
 */
export function isLeaseFree(claimedAt: Date | string | null | undefined): boolean {
  return getLeaseState(claimedAt) !== 'active';
}
