import React from "react";

export function HighlightText({
  text,
  query,
}: {
  text: string | null | undefined;
  query: string;
}) {
  const safeText = text ?? "";
  const trimmed = query.trim();
  if (!trimmed || !safeText) return <>{safeText}</>;

  const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escaped})`, "gi");
  const parts = safeText.split(regex);

  return (
    <>
      {parts.map((part, i) =>
        part.toLowerCase() === trimmed.toLowerCase() ? (
          <mark
            key={i}
            className="bg-amber-300/60 dark:bg-amber-400/30 text-slate-950 dark:text-amber-200 rounded px-0.5 font-semibold"
          >
            {part}
          </mark>
        ) : (
          <React.Fragment key={i}>{part}</React.Fragment>
        )
      )}
    </>
  );
}

