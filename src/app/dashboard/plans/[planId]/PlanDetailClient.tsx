"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { formatInTimezone, safeFormatMoney } from "@/domain/format";
import type { PlanStatusResult } from "@/services/plans";

export function PlanDetailClient({
  initialData,
  token,
  pollIntervalMs,
  maxTextLength,
}: {
  initialData: PlanStatusResult;
  token: string;
  pollIntervalMs: number;
  maxTextLength: number;
}) {
  const [data, setData] = useState<PlanStatusResult>(initialData);
  const [title, setTitle] = useState(initialData.plan.title);
  const [sharedCost, setSharedCost] = useState(
    String(initialData.plan.sharedCost)
  );
  const [fixedCost, setFixedCost] = useState(String(initialData.plan.fixedCost));
  const [renameDrafts, setRenameDrafts] = useState<Record<string, string>>(() =>
    Object.fromEntries(initialData.people.map((p) => [p.id, p.name]))
  );
  const [newPersonName, setNewPersonName] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/plans/${encodeURIComponent(data.plan.id)}?token=${encodeURIComponent(token)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return;
        const fresh = (await res.json()) as PlanStatusResult;
        setData((prev) => {
          if (fresh.plan.version !== prev.plan.version) {
            setTitle(fresh.plan.title);
            setSharedCost(String(fresh.plan.sharedCost));
            setFixedCost(String(fresh.plan.fixedCost));
            setRenameDrafts(
              Object.fromEntries(fresh.people.map((p) => [p.id, p.name]))
            );
          }
          return fresh;
        });
      } catch {
        // Ignore transient polling hiccups
      }
    }, pollIntervalMs);

    return () => clearInterval(timer);
  }, [data.plan.id, pollIntervalMs, token]);

  async function patchPlan(payload: Record<string, unknown>, okNotice: string) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/plans/${encodeURIComponent(data.plan.id)}?token=${encodeURIComponent(token)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedVersion: data.plan.version,
            ...payload,
          }),
        }
      );
      const body = (await res.json()) as PlanStatusResult & { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Update failed");
        return;
      }
      setData(body);
      setTitle(body.plan.title);
      setSharedCost(String(body.plan.sharedCost));
      setFixedCost(String(body.plan.fixedCost));
      setRenameDrafts(
        Object.fromEntries(body.people.map((p) => [p.id, p.name]))
      );
      setMessage(okNotice);
    } catch {
      setError("Network error while saving changes");
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePlan(event: FormEvent) {
    event.preventDefault();
    const renamePeople = data.people
      .filter((p) => {
        const draft = renameDrafts[p.id]?.trim();
        return draft && draft !== p.name;
      })
      .map((p) => ({ personId: p.id, name: renameDrafts[p.id]!.trim() }));

    await patchPlan(
      {
        title,
        sharedCost: Number.parseInt(sharedCost || "0", 10),
        fixedCost: Number.parseInt(fixedCost || "0", 10),
        renamePeople,
      },
      "Plan saved and group recalculated."
    );
  }

  async function handleAddPerson(event: FormEvent) {
    event.preventDefault();
    const trimmed = newPersonName.trim();
    if (!trimmed) return;
    await patchPlan({ addPeople: [{ name: trimmed }] }, `Added ${trimmed}.`);
    setNewPersonName("");
  }

  async function handleRemovePerson(personId: string, name: string) {
    await patchPlan({ removePersonIds: [personId] }, `Removed ${name}.`);
  }

  async function handlePublish() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch(
        `/api/plans/${encodeURIComponent(data.plan.id)}/publish?token=${encodeURIComponent(token)}`,
        { method: "POST" }
      );
      const body = (await res.json()) as { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Failed to publish plan");
        return;
      }
      const refresh = await fetch(
        `/api/plans/${encodeURIComponent(data.plan.id)}?token=${encodeURIComponent(token)}`,
        { cache: "no-store" }
      );
      if (refresh.ok) {
        setData((await refresh.json()) as PlanStatusResult);
      }
      setMessage("Plan published — personal participant links are ready.");
    } catch {
      setError("Network error while publishing");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#e5e3dc] pb-5">
        <div className="min-w-0 space-y-1.5">
          <Link
            href={`/dashboard?token=${encodeURIComponent(token)}`}
            className="inline-flex items-center text-xs font-semibold text-[#0f5132] hover:underline"
          >
            &larr; All plans
          </Link>
          <h1
            data-testid="plan-heading"
            className="break-words font-[family-name:var(--font-instrument-serif)] text-3xl leading-tight tracking-tight text-[#14171a] sm:text-4xl"
          >
            {data.plan.title}
          </h1>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#535b62]">
            <span>
              Starts: {formatInTimezone(data.plan.startsAt, data.plan.timezone)} (
              {data.plan.timezone})
            </span>
            <span>&middot;</span>
            <span>
              Closes: {formatInTimezone(data.plan.closesAt, data.plan.timezone)}
            </span>
            <span className="rounded border border-[#e5e3dc] bg-white px-1.5 py-0.5 font-mono text-[11px] text-[#535b62]">
              v{data.plan.version}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handlePublish}
          disabled={busy}
          data-testid="publish-plan-btn"
          className="shrink-0 rounded-lg bg-[#0f5132] px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#0b3d26] disabled:opacity-50"
        >
          {data.plan.published ? "Published (refresh links)" : "Publish plan"}
        </button>
      </div>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#e5e3dc] bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#535b62]">
            Confirmed group
          </p>
          <p
            data-testid="group-size"
            className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#14171a]"
          >
            {data.groupSize} / {data.people.length}
          </p>
        </div>
        <div className="rounded-xl border border-[#e5e3dc] bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#535b62]">
            Cost per head
          </p>
          <p
            data-testid="cost-per-head"
            className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#0f5132]"
          >
            {safeFormatMoney(data.costPerHead, data.plan.currency)}
          </p>
        </div>
        <div className="rounded-xl border border-[#e5e3dc] bg-white p-4 shadow-2xs">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#535b62]">
            Total for group
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#14171a]">
            {safeFormatMoney(data.totalCostForGroup, data.plan.currency)}
          </p>
        </div>
      </section>

      {message ? (
        <p className="rounded-lg border border-[#bfe0cc] bg-[#eaf4ee] px-3.5 py-2.5 text-sm font-medium text-[#0f5132]">
          {message}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-3.5 py-2.5 text-sm font-medium text-[#9f1239]"
        >
          {error}
        </p>
      ) : null}

      <form
        onSubmit={handleSavePlan}
        className="space-y-5 rounded-xl border border-[#e5e3dc] bg-white p-5 shadow-[0_1px_3px_rgba(20,23,26,0.05)]"
      >
        <div className="flex items-center justify-between border-b border-[#f1efe9] pb-3">
          <h2 className="text-base font-semibold text-[#14171a]">
            Edit plan &amp; names
          </h2>
          <span className="text-xs text-[#767e86]">
            Optimistic lock protected
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="sm:col-span-3">
            <label
              htmlFor="edit-title"
              className="mb-1 block text-xs font-semibold text-[#535b62]"
            >
              Title
            </label>
            <input
              id="edit-title"
              type="text"
              required
              maxLength={maxTextLength}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 text-sm text-[#14171a] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="edit-shared-cost"
              className="mb-1 block text-xs font-semibold text-[#535b62]"
            >
              Shared cost (minor units)
            </label>
            <input
              id="edit-shared-cost"
              type="number"
              min={0}
              step={1}
              required
              value={sharedCost}
              onChange={(e) => setSharedCost(e.target.value)}
              className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#14171a] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="edit-fixed-cost"
              className="mb-1 block text-xs font-semibold text-[#535b62]"
            >
              Fixed cost per person (minor units)
            </label>
            <input
              id="edit-fixed-cost"
              type="number"
              min={0}
              step={1}
              required
              value={fixedCost}
              onChange={(e) => setFixedCost(e.target.value)}
              className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#14171a] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={busy}
              data-testid="save-plan-btn"
              className="w-full rounded-lg bg-[#14171a] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2a2f35] disabled:opacity-50"
            >
              Save changes
            </button>
          </div>
        </div>

        <div className="space-y-3 pt-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[#535b62]">
            People &amp; conditions (organiser view)
          </h3>
          {data.people.length === 0 ? (
            <p className="text-sm text-[#767e86]">No people invited yet.</p>
          ) : (
            <div className="space-y-2.5">
              {data.people.map((person) => (
                <div
                  key={person.id}
                  data-testid={`person-row-${person.id}`}
                  className="rounded-lg border border-[#e5e3dc] bg-[#f7f6f2]/60 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        aria-label={`Name for ${person.name}`}
                        maxLength={maxTextLength}
                        value={renameDrafts[person.id] ?? person.name}
                        onChange={(e) =>
                          setRenameDrafts((prev) => ({
                            ...prev,
                            [person.id]: e.target.value,
                          }))
                        }
                        className="w-full rounded-md border border-[#d6d3ca] bg-white px-2.5 py-1.5 text-sm font-semibold text-[#14171a] focus:border-[#0f5132] focus:outline-none"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        data-testid={`person-status-${person.id}`}
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
                          person.status === "in"
                            ? "border-[#bfe0cc] bg-[#eaf4ee] text-[#0f5132]"
                            : "border-[#fecdd3] bg-[#fff1f2] text-[#9f1239]"
                        }`}
                      >
                        {person.status}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleRemovePerson(person.id, person.name)
                        }
                        disabled={busy}
                        className="rounded-md border border-[#d6d3ca] bg-white px-2.5 py-1 text-xs font-medium text-[#535b62] transition hover:bg-[#f1efe9] hover:text-[#14171a]"
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs">
                    <span className="rounded-md border border-[#e5e3dc] bg-white px-2 py-0.5 text-[#535b62]">
                      Answer:{" "}
                      <strong className="font-medium text-[#14171a]">
                        {person.answer}
                      </strong>
                    </span>
                    {person.maxCost !== null ? (
                      <span className="rounded-md border border-[#e5e3dc] bg-white px-2 py-0.5 text-[#535b62]">
                        Max:{" "}
                        <strong className="font-mono tabular-nums text-[#14171a]">
                          {safeFormatMoney(person.maxCost, data.plan.currency)}
                        </strong>
                      </span>
                    ) : null}
                    {person.minSize !== null ? (
                      <span className="rounded-md border border-[#e5e3dc] bg-white px-2 py-0.5 text-[#535b62]">
                        Min size:{" "}
                        <strong className="font-mono text-[#14171a]">
                          {person.minSize}
                        </strong>
                      </span>
                    ) : null}
                    {person.requiredPersonNames.length > 0 ? (
                      <span className="rounded-md border border-[#e5e3dc] bg-white px-2 py-0.5 text-[#535b62]">
                        Requires:{" "}
                        <strong className="font-medium text-[#14171a]">
                          {person.requiredPersonNames.join(", ")}
                        </strong>
                      </span>
                    ) : null}
                  </div>

                  {person.reasons.length > 0 ? (
                    <p className="mt-2 text-xs font-medium text-[#9f1239]">
                      {person.reasons.map((r) => r.message).join("; ")}
                    </p>
                  ) : null}

                  {person.linkUrl ? (
                    <p className="mt-2 break-all font-mono text-xs text-[#0f5132]">
                      Invite:{" "}
                      <a
                        href={person.linkUrl}
                        data-testid={`person-link-${person.name}`}
                        className="underline decoration-[#0f5132]/40 underline-offset-2 hover:decoration-[#0f5132]"
                      >
                        {person.linkUrl}
                      </a>
                    </p>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </form>

      <form
        onSubmit={handleAddPerson}
        className="flex flex-wrap items-end gap-3 rounded-xl border border-[#e5e3dc] bg-white p-4 shadow-2xs"
      >
        <div className="min-w-0 flex-1">
          <label
            htmlFor="add-person-name"
            className="mb-1 block text-xs font-semibold text-[#535b62]"
          >
            Add person
          </label>
          <input
            id="add-person-name"
            type="text"
            maxLength={maxTextLength}
            value={newPersonName}
            onChange={(e) => setNewPersonName(e.target.value)}
            placeholder="Guest name"
            className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 text-sm text-[#14171a] placeholder:text-[#8b939b] focus:border-[#0f5132] focus:outline-none"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-[#0f5132] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#0b3d26] disabled:opacity-50"
        >
          Add guest
        </button>
      </form>
    </div>
  );
}
