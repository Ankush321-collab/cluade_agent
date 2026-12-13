import { Suspense } from "react";
import { connection } from "next/server";
import { getEnv } from "@/config/env";
import { getDb } from "@/db/client";
import { ServiceError } from "@/services/errors";
import {
  getParticipantViewByToken,
  type ParticipantView,
} from "@/services/responses";
import { ParticipantClient } from "@/app/p/[token]/ParticipantClient";

async function ParticipantContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  const env = getEnv();

  let view: ParticipantView | null = null;
  let errorText: string | null = null;

  try {
    view = await getParticipantViewByToken(getDb(), token);
  } catch (error) {
    errorText =
      error instanceof ServiceError
        ? error.message
        : "Participant link is unavailable";
  }

  if (!view) {
    return (
      <section
        data-testid="participant-unavailable"
        className="mx-auto max-w-md space-y-2 rounded-xl border border-rose-200 bg-rose-50/70 p-6 text-center dark:border-rose-900 dark:bg-rose-950/30"
      >
        <h1 className="text-lg font-semibold text-rose-800 dark:text-rose-200">
          Invite unavailable
        </h1>
        <p className="text-sm text-rose-700 dark:text-rose-300">
          {errorText ?? "Invalid or unpublished participant link."}
        </p>
      </section>
    );
  }

  return (
    <ParticipantClient
      initialView={view}
      token={token}
      pollIntervalMs={env.POLL_INTERVAL_MS}
    />
  );
}

export default function ParticipantPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <main className="mx-auto min-h-screen w-full max-w-2xl overflow-x-hidden px-4 py-8 sm:px-6">
      <Suspense
        fallback={
          <div className="h-64 animate-pulse rounded-xl border border-zinc-200 bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900" />
        }
      >
        <ParticipantContent params={params} />
      </Suspense>
    </main>
  );
}
