"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { formatInTimezone, safeFormatMoney } from "@/domain/format";
import { type AnswerValue } from "@/domain/statuses";
import type { ParticipantView } from "@/services/responses";

export function ParticipantClient({
  initialView,
  token,
  pollIntervalMs,
}: {
  initialView: ParticipantView;
  token: string;
  pollIntervalMs: number;
}) {
  const [view, setView] = useState<ParticipantView>(initialView);
  const [answer, setAnswer] = useState<AnswerValue>(initialView.viewer.answer);
  const [maxCost, setMaxCost] = useState(
    initialView.viewer.maxCost !== null ? String(initialView.viewer.maxCost) : ""
  );
  const [minSize, setMinSize] = useState(
    initialView.viewer.minSize !== null ? String(initialView.viewer.minSize) : ""
  );
  const [requiredIds, setRequiredIds] = useState<string[]>(
    initialView.viewer.requiredPersonIds
  );
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dirtyRef = useRef(false);

  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`/api/p/${encodeURIComponent(token)}`, {
          cache: "no-store",
        });
        if (!res.ok) return;
        const fresh = (await res.json()) as ParticipantView;
        setView(fresh);
        if (!dirtyRef.current) {
          setAnswer(fresh.viewer.answer);
          setMaxCost(
            fresh.viewer.maxCost !== null ? String(fresh.viewer.maxCost) : ""
          );
          setMinSize(
            fresh.viewer.minSize !== null ? String(fresh.viewer.minSize) : ""
          );
          setRequiredIds(fresh.viewer.requiredPersonIds);
        }
      } catch {
        // Ignore transient network errors during polling
      }
    }, pollIntervalMs);

    return () => clearInterval(timer);
  }, [pollIntervalMs, token]);

  function toggleRequired(personId: string) {
    dirtyRef.current = true;
    setRequiredIds((prev) =>
      prev.includes(personId)
        ? prev.filter((id) => id !== personId)
        : [...prev, personId]
    );
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setSavedNotice(null);

    try {
      const parsedMaxCost =
        answer === "yes_if" && maxCost.trim() !== ""
          ? Number.parseInt(maxCost.trim(), 10)
          : null;
      const parsedMinSize =
        answer === "yes_if" && minSize.trim() !== ""
          ? Number.parseInt(minSize.trim(), 10)
          : null;

      const res = await fetch(`/api/p/${encodeURIComponent(token)}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          answer,
          maxCost: parsedMaxCost,
          minSize: parsedMinSize,
          requiredPersonIds: answer === "yes_if" ? requiredIds : [],
        }),
      });

      const body = (await res.json()) as ParticipantView & { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Could not save your response");
        return;
      }

      dirtyRef.current = false;
      setView(body);
      setAnswer(body.viewer.answer);
      setMaxCost(body.viewer.maxCost !== null ? String(body.viewer.maxCost) : "");
      setMinSize(body.viewer.minSize !== null ? String(body.viewer.minSize) : "");
      setRequiredIds(body.viewer.requiredPersonIds);
      setSavedNotice("Response saved.");
    } catch {
      setError("Network error while saving response");
    } finally {
      setSaving(false);
    }
  }

  const otherPeople = view.people.filter((p) => p.id !== view.viewer.id);

  return (
    <div className="space-y-6">
      <header className="space-y-1.5 border-b border-[#e5e3dc] pb-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f5132]">
          Personal Invite · {view.viewer.name}
        </p>
        <h1 className="break-words font-[family-name:var(--font-instrument-serif)] text-3xl leading-tight tracking-tight text-[#14171a] sm:text-4xl">
          {view.plan.title}
        </h1>
        <p className="text-xs text-[#535b62]">
          Starts: {formatInTimezone(view.plan.startsAt, view.plan.timezone)} (
          {view.plan.timezone}) &middot; Closes:{" "}
          {formatInTimezone(view.plan.closesAt, view.plan.timezone)}
        </p>
      </header>

      <div
        data-testid="privacy-notice"
        className="rounded-lg border border-[#e5e3dc] bg-white px-3.5 py-2.5 text-xs leading-relaxed text-[#535b62]"
      >
        <strong className="font-semibold text-[#14171a]">Privacy:</strong>{" "}
        Participants see names and In/Out statuses only. Only the organiser and
        Claude can see individual limits and conditions.
      </div>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#e5e3dc] bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#535b62]">
            Your status
          </p>
          <p
            data-testid="viewer-status"
            className={`mt-1.5 font-mono text-2xl font-semibold uppercase ${
              view.viewer.status === "in"
                ? "text-[#0f5132]"
                : "text-[#9f1239]"
            }`}
          >
            {view.viewer.status}
          </p>
          {view.viewer.reasons.length > 0 ? (
            <p
              data-testid="viewer-reasons"
              className="mt-1 text-xs font-medium text-[#9f1239]"
            >
              {view.viewer.reasons.map((r) => r.message).join("; ")}
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-[#e5e3dc] bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#535b62]">
            Confirmed group
          </p>
          <p
            data-testid="participant-group-size"
            className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#14171a]"
          >
            {view.summary.groupSize} / {view.people.length}
          </p>
        </div>

        <div className="rounded-xl border border-[#e5e3dc] bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#535b62]">
            Current cost per head
          </p>
          <p
            data-testid="participant-cost-per-head"
            className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0f5132]"
          >
            {safeFormatMoney(view.summary.costPerHead, view.plan.currency)}
          </p>
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-[#e5e3dc] bg-white p-5 shadow-[0_1px_3px_rgba(20,23,26,0.05)]"
      >
        <h2 className="text-base font-semibold text-[#14171a]">
          Your response
        </h2>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {(
            [
              ["yes", "Yes (I'm in)"],
              ["yes_if", "Yes, if…"],
              ["no", "No"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              data-testid={`answer-${val}`}
              onClick={() => {
                dirtyRef.current = true;
                setAnswer(val);
              }}
              className={`rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${
                answer === val
                  ? "border-[#0f5132] bg-[#0f5132] text-white shadow-xs"
                  : "border-[#d6d3ca] bg-[#f7f6f2] text-[#14171a] hover:bg-[#f1efe9]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {answer === "yes_if" ? (
          <div className="space-y-4 rounded-lg border border-[#e5e3dc] bg-[#f7f6f2] p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="max-cost-input"
                  className="mb-1 block text-xs font-semibold text-[#535b62]"
                >
                  Max cost per head (minor units, {view.plan.currency})
                </label>
                <input
                  id="max-cost-input"
                  type="number"
                  min={0}
                  step={1}
                  value={maxCost}
                  onChange={(e) => {
                    dirtyRef.current = true;
                    setMaxCost(e.target.value);
                  }}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#14171a] focus:border-[#0f5132] focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="min-size-input"
                  className="mb-1 block text-xs font-semibold text-[#535b62]"
                >
                  Minimum group size
                </label>
                <input
                  id="min-size-input"
                  type="number"
                  min={1}
                  step={1}
                  value={minSize}
                  onChange={(e) => {
                    dirtyRef.current = true;
                    setMinSize(e.target.value);
                  }}
                  placeholder="Optional"
                  className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#14171a] focus:border-[#0f5132] focus:outline-none"
                />
              </div>
            </div>

            {otherPeople.length > 0 ? (
              <div>
                <p className="mb-2 text-xs font-semibold text-[#535b62]">
                  People who must also come
                </p>
                <div className="flex flex-wrap gap-2">
                  {otherPeople.map((person) => (
                    <label
                      key={person.id}
                      className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-[#d6d3ca] bg-white px-3 py-1.5 text-xs font-medium text-[#14171a] transition hover:border-[#0f5132]"
                    >
                      <input
                        type="checkbox"
                        checked={requiredIds.includes(person.id)}
                        onChange={() => toggleRequired(person.id)}
                        className="accent-[#0f5132]"
                      />
                      <span>{person.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {savedNotice ? (
          <p className="rounded-lg border border-[#bfe0cc] bg-[#eaf4ee] px-3 py-2 text-sm font-medium text-[#0f5132]">
            {savedNotice}
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-3 py-2 text-sm font-medium text-[#9f1239]"
          >
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          data-testid="submit-response-btn"
          className="w-full rounded-lg bg-[#14171a] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#2a2f35] disabled:opacity-50 sm:w-auto"
        >
          {saving ? "Saving..." : "Save response"}
        </button>
      </form>

      <section className="space-y-3 rounded-xl border border-[#e5e3dc] bg-white p-5 shadow-2xs">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#535b62]">
          Who is in right now
        </h2>
        <ul className="divide-y divide-[#f1efe9]">
          {view.people.map((person) => (
            <li
              key={person.id}
              data-testid={`participant-row-${person.name}`}
              className="flex items-center justify-between gap-2 py-2.5"
            >
              <span className="min-w-0 break-words text-sm font-medium text-[#14171a]">
                {person.name}
              </span>
              <span
                className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                  person.status === "in"
                    ? "border-[#bfe0cc] bg-[#eaf4ee] text-[#0f5132]"
                    : "border-[#fecdd3] bg-[#fff1f2] text-[#9f1239]"
                }`}
              >
                {person.status}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
