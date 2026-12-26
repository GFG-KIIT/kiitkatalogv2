"use client";

import { useEffect, useId, useState } from "react";
import { useTheme } from "next-themes";
import { sanitizeSvg } from "@/lib/sanitize";

interface MermaidBlockProps {
  code: string;
}

/**
 * Renders a mermaid diagram. Callers must only mount this once the
 * ```mermaid ... ``` fence has fully closed (see lib/streamBuffer.ts).
 */
export function MermaidBlock({ code }: MermaidBlockProps) {
  const [svg, setSvg] = useState<string | null>(null);
  const [renderError, setRenderError] = useState(false);
  const reactId = useId();
  const diagramId = `mermaid-${reactId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const { resolvedTheme } = useTheme();

  useEffect(() => {
    let cancelled = false;
    import("mermaid")
      .then(async (mod) => {
        const mermaid = mod.default;
        mermaid.initialize({
          startOnLoad: false,
          theme: resolvedTheme === "dark" ? "dark" : "neutral",
          securityLevel: "strict",
          maxTextSize: 50000,
          // Dropped from Mermaid 13's types; spread so it is still passed.
          ...({ htmlLabels: false } as object),
          // Keys that a %%{init}%% directive in model output must not override.
          secure: [
            "secure", "securityLevel", "startOnLoad", "maxTextSize",
            "maxEdges", "suppressErrorRendering", "htmlLabels",
            "themeCSS", "fontFamily",
          ],
        });
        const { svg: rendered } = await mermaid.render(diagramId, code);
        if (!cancelled)
          {
           setRenderError(false);
           setSvg(sanitizeSvg(rendered));
          }
      })
      .catch(() => {
        if (!cancelled) setRenderError(true);
      });

    return () => {
      cancelled = true;
    };
  }, [code, diagramId, resolvedTheme]);

  if (renderError) {
    return (
      <pre className="my-2 overflow-x-auto rounded-md border border-border bg-background/60 p-3 font-mono text-xs text-muted-foreground">
        {code}
      </pre>
    );
  }
  if (!svg) {
    return (
      <div className="my-2 rounded-md border border-border bg-background/60 p-3 text-xs text-muted-foreground">
        Rendering diagram…
      </div>
    );
  }
  // Safe: `svg` has passed through mermaid securityLevel="strict" and sanitizeSvg().
  return (
    <div
      className="my-2 overflow-x-auto rounded-md border border-border bg-background/60 p-3"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
