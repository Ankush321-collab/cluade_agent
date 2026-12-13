import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
import { AppHeader } from "@/components/AppHeader";
import { getEnv } from "@/config/env";
import { getDb } from "@/db/client";
import { authenticateWorkspace } from "@/services/auth";
import { listPlans } from "@/services/plans";
import { DashboardClient } from "@/app/dashboard/DashboardClient";

async function DashboardContent({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  await connection();
  const { token } = await searchParams;
  const env = getEnv();

  let workspace: { id: string; name: string } | null = null;
  if (token) {
    try {
      workspace = await authenticateWorkspace(getDb(), token);
    } catch {
      workspace = null;
    }
  }

  if (!workspace || !token) {
    return (
      <section
        data-testid="access-refused"
        className="mx-auto mt-8 max-w-md space-y-3 rounded-xl border border-[#fecdd3] bg-white p-6 text-center shadow-xs"
      >
        <p className="text-xs font-semibold uppercase tracking-wider text-[#9f1239]">
          Unauthorized
        </p>
        <h1 className="text-lg font-semibold text-[#14171a]">
          Access refused
        </h1>
        <p className="text-sm text-[#535b62]">
          A valid organiser dashboard URL with workspace token is required.
        </p>
        <Link
          href="/"
          className="inline-block rounded-lg bg-[#14171a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#2a2f35]"
        >
          Create a workspace
        </Link>
      </section>
    );
  }

  const plans = await listPlans(getDb(), workspace.id);

  return (
    <DashboardClient
      workspace={workspace}
      token={token}
      initialPlans={plans}
      maxPeople={env.MAX_PEOPLE_PER_PLAN}
      maxTextLength={env.MAX_TEXT_LENGTH}
    />
  );
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  return (
    <div className="min-h-screen bg-[#f7f6f2] text-[#14171a]">
      <AppHeader badge="Organiser Dashboard" />
      <main className="mx-auto w-full max-w-4xl overflow-x-hidden px-4 py-8 sm:px-6">
        <Suspense
          fallback={
            <div className="h-64 animate-pulse rounded-xl border border-[#e5e3dc] bg-white" />
          }
        >
          <DashboardContent searchParams={searchParams} />
        </Suspense>
      </main>
    </div>
  );
}
