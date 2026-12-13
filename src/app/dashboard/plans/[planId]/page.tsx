import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AppHeader } from "@/components/AppHeader";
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
        className="mx-auto mt-8 max-w-md space-y-3 rounded-xl border border-[#fecdd3] bg-white p-6 text-center shadow-xs"
      >
        <h1 className="text-lg font-semibold text-[#14171a]">
          {errorMessage ?? "Access refused"}
        </h1>
        <Link
          href="/"
          className="inline-block rounded-lg bg-[#14171a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#2a2f35]"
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
    <div className="min-h-screen bg-[#f7f6f2] text-[#14171a]">
      <AppHeader badge="Plan Control" />
      <main className="mx-auto w-full max-w-4xl overflow-x-hidden px-4 py-8 sm:px-6">
        <Suspense
          fallback={
            <div className="h-64 animate-pulse rounded-xl border border-[#e5e3dc] bg-white" />
          }
        >
          <PlanDetailContent params={params} searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
