import { Suspense } from "react";
import { connection } from "next/server";
import { AppHeader } from "@/components/AppHeader";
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
        className="mx-auto mt-8 max-w-md space-y-2 rounded-xl border border-[#fecdd3] bg-white p-6 text-center shadow-xs"
      >
        <h1 className="text-lg font-semibold text-[#14171a]">
          Invite unavailable
        </h1>
        <p className="text-sm text-[#9f1239]">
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
    <div className="min-h-screen bg-[#f7f6f2] text-[#14171a]">
      <AppHeader badge="Participant Invite" />
      <main className="mx-auto w-full max-w-2xl overflow-x-hidden px-4 py-8 sm:px-6">
        <Suspense
          fallback={
            <div className="h-64 animate-pulse rounded-xl border border-[#e5e3dc] bg-white" />
          }
        >
          <ParticipantContent params={params} />
        </Suspense>
      </main>
    </div>
  );
}
