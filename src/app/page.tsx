import { Suspense } from "react";
import { connection } from "next/server";
import { getEnv } from "@/config/env";
import { WorkspaceSignupClient } from "@/app/WorkspaceSignupClient";

async function SignupLoader() {
  await connection();
  const { MAX_TEXT_LENGTH } = getEnv();
  return <WorkspaceSignupClient maxTextLength={MAX_TEXT_LENGTH} />;
}

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-2xl flex-col justify-center gap-6 px-4 py-12 sm:px-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
          PakkaPlan
        </p>
        <h1 className="text-3xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Plans where people answer &ldquo;yes, if&hellip;&rdquo;
        </h1>
        <p className="text-base text-zinc-600 dark:text-zinc-300">
          Claude creates and tunes plans through MCP, while plain code works out
          the largest group whose conditions all hold.
        </p>
      </header>

      <Suspense
        fallback={
          <div className="h-44 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" />
        }
      >
        <SignupLoader />
      </Suspense>
    </main>
  );
}
