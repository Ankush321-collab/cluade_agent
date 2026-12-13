import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { getEnv } from "@/config/env";
import { getDb } from "@/db/client";
import { authenticateWorkspace } from "@/services/auth";
import { getPlanStatus, type PlanStatusResult } from "@/services/plans";
import { PlanDetailClient } from "@/app/dashboard/plans/[planId]/PlanDetailClient";

async function PlanDetailContent({
  params,
  searchParams,
}: {
  params: Promise<{ planId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  await connection();
  const { planId } = await params;
  const { token } = await searchParams;
  const env = getEnv();

  let status: PlanStatusResult | null = null;
  let errorMessage: string | null = null;

  if (!token) {
    errorMessage = "Access refused: workspace token missing.";
  } else {
    try {
      const db = getDb();
      const workspace = await authenticateWorkspace(db, token);
      status = await getPlanStatus(db, workspace.id, planId);
    } catch {
      errorMessage = "Access refused or plan not found.";
    }
  }

  if (!status || !token) {
    return (
      <section
        data-testid="access-refused"
        className="mx-auto max-w-md space-y-3 rounded-xl border border-rose-200 bg-rose-50/70 p-6 text-center dark:border-rose-900 dark:bg-rose-950/30"
      >
        <h1 className="text-lg font-semibold text-rose-800 dark:text-rose-200">
          {errorMessage ?? "Access refused"}
        </h1>
        <Link
          href="/"
          className="inline-block rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
        >
          Home
        </Link>
      </section>
    );
  }

  return (
    <PlanDetailClient
      initialData={status}
      token={token}
      pollIntervalMs={env.POLL_INTERVAL_MS}
      maxTextLength={env.MAX_TEXT_LENGTH}
    />
  );
}

export default function PlanDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ planId: string }>;
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <main className="mx-auto min-h-screen w-full max-w-4xl overflow-x-hidden px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <div className="h-64 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" />
        }
      >
        <PlanDetailContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
