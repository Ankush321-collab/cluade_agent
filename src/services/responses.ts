import type { PrismaClient } from "@/generated/prisma/client";
import { solvePlan, type FailureDetail } from "@/domain/solver";
import type { AnswerValue, ResultStatus } from "@/domain/statuses";
import {
  ClosedError,
  NotFoundError,
  UnauthorizedError,
} from "@/services/errors";
import { mapPeopleToSolverInput } from "@/services/people";
import {
  normalizeConditionInput,
  validateAnswer,
} from "@/services/validation";

export interface SubmitResponseInput {
  answer: AnswerValue;
  maxCost?: number | null;
  minSize?: number | null;
  requiredPersonIds?: string[];
}

export interface ParticipantView {
  plan: {
    id: string;
    title: string;
    startsAt: string;
    timezone: string;
    currency: string;
    sharedCost: number;
    fixedCost: number;
    closesAt: string;
    published: boolean;
    version: number;
  };
  viewer: {
    id: string;
    name: string;
    answer: AnswerValue;
    maxCost: number | null;
    minSize: number | null;
    requiredPersonIds: string[];
    status: ResultStatus;
    reasons: FailureDetail[];
  };
  summary: {
    groupSize: number;
    costPerHead: number | null;
  };
  people: Array<{
    id: string;
    name: string;
    status: ResultStatus;
  }>;
}

/**
 * Reads the redacted participant view for a personal link token.
 * Participants only see names and statuses of others, never anyone else's conditions.
 */
export async function getParticipantViewByToken(
  db: PrismaClient,
  linkToken: string
): Promise<ParticipantView> {
  const target = await db.person.findUnique({
    where: { linkToken },
    include: {
      plan: {
        include: {
          people: {
            include: { response: true },
            orderBy: { id: "asc" },
          },
        },
      },
      response: true,
    },
  });

  if (!target) {
    throw new NotFoundError("Participant link not found");
  }

  if (!target.plan.published) {
    throw new UnauthorizedError("This plan has not been published yet");
  }

  const solved = solvePlan({
    sharedCost: target.plan.sharedCost,
    fixedCost: target.plan.fixedCost,
    people: mapPeopleToSolverInput(target.plan.people),
  });

  const statusById = new Map(solved.people.map((p) => [p.id, p]));
  const viewerSolved = statusById.get(target.id)!;

  return {
    plan: {
      id: target.plan.id,
      title: target.plan.title,
      startsAt: target.plan.startsAt.toISOString(),
      timezone: target.plan.timezone,
      currency: target.plan.currency,
      sharedCost: target.plan.sharedCost,
      fixedCost: target.plan.fixedCost,
      closesAt: target.plan.closesAt.toISOString(),
      published: target.plan.published,
      version: target.plan.version,
    },
    viewer: {
      id: target.id,
      name: target.name,
      answer: target.response ? validateAnswer(target.response.answer) : "pending",
      maxCost: target.response?.maxCost ?? null,
      minSize: target.response?.minSize ?? null,
      requiredPersonIds: target.response?.requiredPersonIds ?? [],
      status: viewerSolved.status,
      reasons: viewerSolved.reasons,
    },
    summary: {
      groupSize: solved.groupSize,
      costPerHead: solved.costPerHead,
    },
    people: target.plan.people.map((person) => ({
      id: person.id,
      name: person.name,
      status: statusById.get(person.id)!.status,
    })),
  };
}

/**
 * Saves or updates a participant's own response via their personal link token.
 */
export async function submitResponseByToken(
  db: PrismaClient,
  linkToken: string,
  input: SubmitResponseInput,
  now: Date = new Date()
): Promise<ParticipantView> {
  await db.$transaction(async (tx) => {
    const target = await tx.person.findUnique({
      where: { linkToken },
      include: {
        plan: {
          include: {
            people: {
              select: { id: true },
            },
          },
        },
      },
    });

    if (!target) {
      throw new NotFoundError("Participant link not found");
    }

    if (!target.plan.published) {
      throw new UnauthorizedError("This plan has not been published yet");
    }

    if (now.getTime() > target.plan.closesAt.getTime()) {
      throw new ClosedError("Responses are closed for this plan");
    }

    const validIds = new Set(target.plan.people.map((p) => p.id));
    const normalized = normalizeConditionInput(input, validIds);

    await tx.response.upsert({
      where: { personId: target.id },
      create: {
        personId: target.id,
        answer: normalized.answer,
        maxCost: normalized.maxCost,
        minSize: normalized.minSize,
        requiredPersonIds: normalized.requiredPersonIds,
      },
      update: {
        answer: normalized.answer,
        maxCost: normalized.maxCost,
        minSize: normalized.minSize,
        requiredPersonIds: normalized.requiredPersonIds,
      },
    });

    await tx.plan.update({
      where: { id: target.plan.id },
      data: { version: { increment: 1 } },
    });
  });

  return getParticipantViewByToken(db, linkToken);
}
