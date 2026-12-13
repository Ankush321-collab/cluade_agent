"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { formatInTimezone, safeFormatMoney } from "@/domain/format";
import type { PlanSummary } from "@/services/plans";

export function DashboardClient({
  workspace,
  token,
  initialPlans,
  maxPeople,
  maxTextLength,
}: {
  workspace: { id: string; name: string };
  token: string;
  initialPlans: PlanSummary[];
  maxPeople: number;
  maxTextLength: number;
}) {
  const [plans, setPlans] = useState<PlanSummary[]>(initialPlans);
  const [showForm, setShowForm] = useState(initialPlans.length === 0);

  const [title, setTitle] = useState("");
  const [startsAt, setStartsAt] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [timezone, setTimezone] = useState(() =>
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      : "UTC"
  );
  const [currency, setCurrency] = useState("");
  const [sharedCost, setSharedCost] = useState("0");
  const [fixedCost, setFixedCost] = useState("0");
  const [peopleText, setPeopleText] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleCreatePlan(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const names = peopleText
        .split(/[\n,]/)
        .map((n) => n.trim())
        .filter(Boolean);

      const response = await fetch(
        `/api/plans?token=${encodeURIComponent(token)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title,
            startsAt: new Date(startsAt).toISOString(),
            closesAt: new Date(closesAt).toISOString(),
            timezone,
            currency,
            sharedCost: Number.parseInt(sharedCost || "0", 10),
            fixedCost: Number.parseInt(fixedCost || "0", 10),
            people: names.map((name) => ({ name })),
          }),
        }
      );

      const data = (await response.json()) as {
        error?: string;
        plan?: { id: string };
      };
      if (!response.ok) {
        setError(data.error ?? "Failed to create plan");
        return;
      }

      const listRes = await fetch(
        `/api/plans?token=${encodeURIComponent(token)}`
      );
      if (listRes.ok) {
        const listData = (await listRes.json()) as { plans: PlanSummary[] };
        setPlans(listData.plans);
      }
      setTitle("");
      setPeopleText("");
      setShowForm(false);
    } catch {
      setError("Could not create plan");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e5e3dc] pb-4">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#0f5132]">
            Organiser Workspace
          </p>
          <h1 className="mt-0.5 truncate text-2xl font-semibold tracking-tight text-[#14171a]">
            {workspace.name}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="rounded-lg bg-[#0f5132] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#0b3d26]"
        >
          {showForm ? "Close form" : "+ New plan"}
        </button>
      </div>

      {showForm ? (
        <form
          onSubmit={handleCreatePlan}
          data-testid="create-plan-form"
          className="space-y-4 rounded-xl border border-[#e5e3dc] bg-white p-5 shadow-[0_1px_3px_rgba(20,23,26,0.05)]"
        >
          <h2 className="text-base font-semibold text-[#14171a]">
            Create a plan
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="plan-title"
                className="mb-1 block text-xs font-semibold text-[#535b62]"
              >
                Title
              </label>
              <input
                id="plan-title"
                type="text"
                required
                maxLength={maxTextLength}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Dinner, turf match, or weekend trip"
                className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 text-sm text-[#14171a] placeholder:text-[#8b939b] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="plan-starts"
                className="mb-1 block text-xs font-semibold text-[#535b62]"
              >
                Event start (local time &rarr; UTC)
              </label>
              <input
                id="plan-starts"
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 text-sm text-[#14171a] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="plan-closes"
                className="mb-1 block text-xs font-semibold text-[#535b62]"
              >
                Responses close at (local time &rarr; UTC)
              </label>
              <input
                id="plan-closes"
                type="datetime-local"
                required
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 text-sm text-[#14171a] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="plan-tz"
                className="mb-1 block text-xs font-semibold text-[#535b62]"
              >
                IANA Timezone
              </label>
              <input
                id="plan-tz"
                type="text"
                required
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="e.g. Asia/Kolkata"
                className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 text-sm text-[#14171a] placeholder:text-[#8b939b] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="plan-currency"
                className="mb-1 block text-xs font-semibold text-[#535b62]"
              >
                Currency (3-letter ISO)
              </label>
              <input
                id="plan-currency"
                type="text"
                required
                maxLength={3}
                value={currency}
                onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                placeholder="e.g. INR or USD"
                className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 font-mono text-sm uppercase text-[#14171a] placeholder:text-[#8b939b] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="plan-shared-cost"
                className="mb-1 block text-xs font-semibold text-[#535b62]"
              >
                Shared cost (minor units, e.g. paise/cents)
              </label>
              <input
                id="plan-shared-cost"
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
                htmlFor="plan-fixed-cost"
                className="mb-1 block text-xs font-semibold text-[#535b62]"
              >
                Fixed cost per person (minor units)
              </label>
              <input
                id="plan-fixed-cost"
                type="number"
                min={0}
                step={1}
                required
                value={fixedCost}
                onChange={(e) => setFixedCost(e.target.value)}
                className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 font-mono text-sm tabular-nums text-[#14171a] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="plan-people"
                className="mb-1 block text-xs font-semibold text-[#535b62]"
              >
                Invited people (comma or newline separated, max {maxPeople})
              </label>
              <textarea
                id="plan-people"
                rows={3}
                value={peopleText}
                onChange={(e) => setPeopleText(e.target.value)}
                placeholder="Aarav, Bhavna, Chirag"
                className="w-full rounded-lg border border-[#d6d3ca] bg-white px-3 py-2 text-sm text-[#14171a] placeholder:text-[#8b939b] focus:border-[#0f5132] focus:ring-2 focus:ring-[#0f5132]/15 focus:outline-none"
              />
            </div>
          </div>

          {error ? (
            <p
              role="alert"
              className="rounded-lg border border-[#fecdd3] bg-[#fff1f2] px-3 py-2 text-sm text-[#9f1239]"
            >
              {error}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-[#14171a] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2a2f35] disabled:opacity-50"
          >
            {submitting ? "Creating..." : "Create plan"}
          </button>
        </form>
      ) : null}

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#535b62]">
            Plans ({plans.length})
          </h2>
        </div>

        {plans.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[#d6d3ca] bg-white/60 p-8 text-center text-sm text-[#535b62]">
            No plans yet. Create one above or ask Claude to build one via MCP.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {plans.map((plan) => (
              <Link
                key={plan.id}
                href={`/dashboard/plans/${plan.id}?token=${encodeURIComponent(token)}`}
                data-testid={`plan-card-${plan.id}`}
                className="group block rounded-xl border border-[#e5e3dc] bg-white p-4 shadow-2xs transition hover:border-[#0f5132]/50 hover:shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <h3 className="break-words text-base font-semibold text-[#14171a] group-hover:text-[#0f5132]">
                      {plan.title}
                    </h3>
                    <p className="text-xs text-[#535b62]">
                      {formatInTimezone(plan.startsAt, plan.timezone)} (
                      {plan.timezone})
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                      plan.published
                        ? "border-[#bfe0cc] bg-[#eaf4ee] text-[#0f5132]"
                        : "border-[#e5e3dc] bg-[#f7f6f2] text-[#535b62]"
                    }`}
                  >
                    {plan.published ? "Published" : "Draft"}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 border-t border-[#f1efe9] pt-2.5 text-xs text-[#535b62]">
                  <span>
                    In:{" "}
                    <strong className="font-mono tabular-nums text-[#14171a]">
                      {plan.groupSize}
                    </strong>{" "}
                    / {plan.totalPeople}
                  </span>
                  <span>
                    Per head:{" "}
                    <strong className="font-mono tabular-nums text-[#14171a]">
                      {safeFormatMoney(plan.costPerHead, plan.currency)}
                    </strong>
                  </span>
                  <span className="font-mono text-[#767e86]">
                    v{plan.version}
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
