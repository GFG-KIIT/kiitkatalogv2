const UNITS = ['B', 'KB', 'MB', 'GB', 'TB'] as const

/**
 * Formats a byte count as a human-readable string (e.g. "4.2 MB").
 * Returns "unknown" for null/undefined — file_size_bytes is nullable
 * on Note, and null means "not yet measured", not zero.
 */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return 'unknown'
  if (bytes === 0) return '0 B'

  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1)
  const value = bytes / Math.pow(1024, exponent)

  return `${exponent === 0 ? value : value.toFixed(1)} ${UNITS[exponent]}`
}
