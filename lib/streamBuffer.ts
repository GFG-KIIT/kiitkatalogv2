export interface BufferedSegments {
  /** Text safe to render right now (all fences/math blocks in it are closed). */
  renderable: string;
  /** Trailing text still inside an open ```mermaid, ``` (generic fence), or $$ block. */
  pending: string;
}

const FENCE = "```";
const MATH_FENCE = "$$";

/**
 * Splits `fullText` at the last point where all block-level delimiters are
 * balanced, so callers can render `renderable` immediately and hold `pending`
 * back until more tokens arrive.
 */
export function splitStreamBuffer(fullText: string): BufferedSegments {
  const lastFenceOpenIdx = findLastUnclosed(fullText, FENCE);
  const lastMathOpenIdx = findLastUnclosed(fullText, MATH_FENCE);

  const candidates = [lastFenceOpenIdx, lastMathOpenIdx].filter(
    (i) => i !== -1
  );

  if (candidates.length === 0) {
    return { renderable: fullText, pending: "" };
  }

  const splitAt = Math.min(...candidates);
  return {
    renderable: fullText.slice(0, splitAt),
    pending: fullText.slice(splitAt),
  };
}

function findLastUnclosed(text: string, delimiter: string): number {
  const indices: number[] = [];
  let idx = text.indexOf(delimiter);
  while (idx !== -1) {
    indices.push(idx);
    idx = text.indexOf(delimiter, idx + delimiter.length);
  }
  if (indices.length % 2 === 0) return -1;
  return indices[indices.length - 1];
}
