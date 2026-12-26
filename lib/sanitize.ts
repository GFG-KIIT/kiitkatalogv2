import DOMPurify from "dompurify";

const ALLOWED_TAGS = [
  "p", "br", "strong", "em", "code", "pre", "blockquote",
  "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6",
  "table", "thead", "tbody", "tr", "th", "td",
  "a", "span", "div", "hr",
  "svg", "g", "path", "rect", "circle", "ellipse", "line",
  "polyline", "polygon", "text", "tspan", "marker", "defs", "title",
];

// Removed `src` (img is forbidden) and `id` (prevents DOM clobbering).
const ALLOWED_ATTR = [
  "href", "alt", "title", "class", "target", "rel",
  "viewBox", "xmlns", "d", "fill", "stroke", "stroke-width",
  "stroke-linecap", "stroke-linejoin", "x", "y", "x1", "x2",
  "y1", "y2", "cx", "cy", "r", "rx", "ry", "points",
  "transform", "text-anchor", "dominant-baseline", "font-size",
  "marker-end",
];

const SAFE_URI_REGEXP = /^(?:https?|mailto):/i;
const CONTROL_CHARS_REGEXP = /[\u0000-\u001F\u007F]/g;

let configured = false;

function ensureHooks() {
  if (configured || typeof window === "undefined") return;
  configured = true;
  DOMPurify.addHook("afterSanitizeAttributes", (node) => {
    if (node.tagName === "A") {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer nofollow");
    }
  });
}

/**
 * Sanitizes an HTML/SVG string (e.g. rendered Mermaid SVG) before it is
 * passed to `dangerouslySetInnerHTML`. Safe to call during SSR (returns empty
 * string when `window` is unavailable).
 */
export function sanitizeHtml(dirty: string): string {
  if (typeof window === "undefined") {
    return "";
  }
  ensureHooks();
  return DOMPurify.sanitize(dirty, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOWED_URI_REGEXP: SAFE_URI_REGEXP,
    SANITIZE_NAMED_PROPS: true,
    FORBID_TAGS: ["script", "style", "iframe", "object", "embed", "form", "img"],
    FORBID_ATTR: ["onerror", "onload", "onclick", "onmouseover", "srcdoc"],
  });
}

/**
 * Sanitizes rendered Mermaid SVG. Unlike sanitizeHtml(), this keeps <style>
 * and `id`: Mermaid needs them for theme colours and arrowheads.
 * External CSS loads (@import, non-local url()) are stripped.
 */
export function sanitizeSvg(dirty: string): string {
  if (typeof window === "undefined") {
    return "";
  }
  ensureHooks();
  return DOMPurify.sanitize(dirty, {
    USE_PROFILES: { svg: true, svgFilters: true },
    FORBID_TAGS: ["foreignObject", "image"],
  })
    .replace(/@import[^;}<]*;?/gi, "")
    .replace(/url\(\s*(?!["']?#)[^)]*\)/gi, "none");
}

/**
 * Validates URLs rendered directly by react-markdown (`a` override).
 * Blocks control-character obfuscation, protocol-relative `//` URLs,
 * and dangerous schemes (`javascript:`, `data:`, `vbscript:`).
 * Allows `http:`, `https:`, `mailto:`, and safe same-origin relative paths (`/subject/...`).
 */
export function isSafeUrl(href: string | undefined): boolean {
  if (!href) return false;
  const cleaned = href.replace(CONTROL_CHARS_REGEXP, "").trim();
  if (!cleaned) return false;
  if (cleaned.startsWith("/") && !cleaned.startsWith("//")) {
    return true;
  }
  return SAFE_URI_REGEXP.test(cleaned);
}
