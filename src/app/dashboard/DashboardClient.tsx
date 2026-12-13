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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
            Organiser Dashboard
          </p>
          <h1 className="truncate text-2xl font-semibold text-zinc-900 dark:text-zinc-100">
            {workspace.name}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((prev) => !prev)}
          className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700"
        >
          {showForm ? "Close form" : "New plan"}
        </button>
      </div>

      {showForm ? (
        <form
          onSubmit={handleCreatePlan}
          data-testid="create-plan-form"
          className="space-y-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm sm:p-5 dark:border-zinc-800 dark:bg-zinc-950"
        >
          <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            Create a plan
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label
                htmlFor="plan-title"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="plan-starts"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Event start (local time &rarr; UTC)
              </label>
              <input
                id="plan-starts"
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => setStartsAt(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="plan-closes"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Responses close at (local time &rarr; UTC)
              </label>
              <input
                id="plan-closes"
                type="datetime-local"
                required
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="plan-tz"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="plan-currency"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="plan-shared-cost"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div>
              <label
                htmlFor="plan-fixed-cost"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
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
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="plan-people"
                className="mb-1 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Invited people (comma or newline separated, max {maxPeople})
              </label>
              <textarea
                id="plan-people"
                rows={3}
                value={peopleText}
                onChange={(e) => setPeopleText(e.target.value)}
                placeholder="Aarav, Bhavna, Chirag"
                className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
            </div>
          </div>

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
            disabled={submitting}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {submitting ? "Creating..." : "Create plan"}
          </button>
        </form>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
          Plans
        </h2>
        {plans.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 p-6 text-center text-sm text-zinc-600 dark:border-zinc-700 dark:text-zinc-400">
            No plans yet. Create one above or ask Claude to build one via MCP.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {plans.map((plan) => (
              <Link
                key={plan.id}
                href={`/dashboard/plans/${plan.id}?token=${encodeURIComponent(token)}`}
                data-testid={`plan-card-${plan.id}`}
                className="block rounded-xl border border-zinc-200 bg-white p-4 transition hover:border-emerald-500 dark:border-zinc-800 dark:bg-zinc-950"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <h3 className="break-words text-base font-semibold text-zinc-900 dark:text-zinc-100">
                      {plan.title}
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      {formatInTimezone(plan.startsAt, plan.timezone)} (
                      {plan.timezone})
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      plan.published
                        ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                        : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    }`}
                  >
                    {plan.published ? "Published" : "Draft"}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                  <span>
                    In: <strong>{plan.groupSize}</strong> / {plan.totalPeople}
                  </span>
                  <span>
                    Per head:{" "}
                    <strong>
                      {safeFormatMoney(plan.costPerHead, plan.currency)}
                    </strong>
                  </span>
                  <span>v{plan.version}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
