import { Suspense } from "react";
import Link from "next/link";
import { connection } from "next/server";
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
        className="mx-auto max-w-md space-y-3 rounded-xl border border-rose-200 bg-rose-50/70 p-6 text-center dark:border-rose-900 dark:bg-rose-950/30"
      >
        <h1 className="text-lg font-semibold text-rose-800 dark:text-rose-200">
          Access refused
        </h1>
        <p className="text-sm text-rose-700 dark:text-rose-300">
          A valid organiser dashboard URL with workspace token is required.
        </p>
        <Link
          href="/"
          className="inline-block rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white dark:bg-zinc-100 dark:text-zinc-900"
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
    <main className="mx-auto min-h-screen w-full max-w-4xl overflow-x-hidden px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <div className="h-64 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" />
        }
      >
        <DashboardContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
