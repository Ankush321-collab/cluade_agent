"use client";

import { useState } from "react";

export function CopyField({
  label,
  value,
  testId,
}: {
  label: string;
  value: string;
  testId?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-lg border border-[#e5e3dc] bg-[#f7f6f2] p-3">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#535b62]">
          {label}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="shrink-0 rounded-md border border-[#d6d3ca] bg-white px-2.5 py-1 text-xs font-medium text-[#14171a] shadow-2xs transition hover:bg-[#f1efe9]"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p
        data-testid={testId}
        className="break-all font-mono text-xs leading-relaxed text-[#14171a]"
      >
        {value}
      </p>
    </div>
  );
}
