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
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
          PakkaPlan Invite for {view.viewer.name}
        </p>
        <h1 className="break-words text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
          {view.plan.title}
        </h1>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">
          Starts: {formatInTimezone(view.plan.startsAt, view.plan.timezone)} (
          {view.plan.timezone}) &middot; Closes:{" "}
          {formatInTimezone(view.plan.closesAt, view.plan.timezone)}
        </p>
      </header>

      <div
        data-testid="privacy-notice"
        className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300"
      >
        Privacy: Participants see names and In/Out statuses only. Only the
        organiser and Claude can see individual limits and conditions.
      </div>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-xs uppercase tracking-wide text-zinc-500">
            Your status
          </p>
          <p
            data-testid="viewer-status"
            className={`mt-1 text-xl font-semibold uppercase ${
              view.viewer.status === "in"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {view.viewer.status}
          </p>
          {view.viewer.reasons.length > 0 ? (
            <p
              data-testid="viewer-reasons"
              className="mt-1 text-xs text-rose-600 dark:text-rose-400"
            >
              {view.viewer.reasons.map((r) => r.message).join("; ")}
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-xs uppercase tracking-wide text-zinc-500">
            Confirmed group
          </p>
          <p
            data-testid="participant-group-size"
            className="mt-1 text-xl font-semibold text-zinc-900 dark:text-zinc-100"
          >
            {view.summary.groupSize} / {view.people.length}
          </p>
        </div>

        <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-xs uppercase tracking-wide text-zinc-500">
            Current cost per head
          </p>
          <p
            data-testid="participant-cost-per-head"
            className="mt-1 text-xl font-semibold text-zinc-900 dark:text-zinc-100"
          >
            {safeFormatMoney(view.summary.costPerHead, view.plan.currency)}
          </p>
        </div>
      </section>

      <form
        onSubmit={handleSubmit}
        className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950"
      >
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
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
              className={`rounded-lg border px-3 py-2 text-sm font-medium transition ${
                answer === val
                  ? "border-emerald-600 bg-emerald-600 text-white"
                  : "border-zinc-300 bg-white text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {answer === "yes_if" ? (
          <div className="space-y-4 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="max-cost-input"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div>
                <label
                  htmlFor="min-size-input"
                  className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            {otherPeople.length > 0 ? (
              <div>
                <p className="mb-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  People who must also come
                </p>
                <div className="flex flex-wrap gap-2">
                  {otherPeople.map((person) => (
                    <label
                      key={person.id}
                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-xs text-zinc-800 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200"
                    >
                      <input
                        type="checkbox"
                        checked={requiredIds.includes(person.id)}
                        onChange={() => toggleRequired(person.id)}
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
          <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
            {savedNotice}
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
          >
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={saving}
          data-testid="submit-response-btn"
          className="w-full rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 sm:w-auto dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
        >
          {saving ? "Saving..." : "Save response"}
        </button>
      </form>

      <section className="space-y-2 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Who is in right now
        </h2>
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {view.people.map((person) => (
            <li
              key={person.id}
              data-testid={`participant-row-${person.name}`}
              className="flex items-center justify-between gap-2 py-2"
            >
              <span className="min-w-0 break-words text-sm text-zinc-900 dark:text-zinc-100">
                {person.name}
              </span>
              <span
                className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase ${
                  person.status === "in"
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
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
