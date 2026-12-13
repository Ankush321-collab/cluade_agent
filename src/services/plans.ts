import type { PrismaClient } from "@/generated/prisma/client";
import {
  solvePlan,
  type FailureDetail,
  type SolvePlanOutput,
  type SolverPersonInput,
} from "@/domain/solver";
import type { AnswerValue, ResultStatus } from "@/domain/statuses";
import { generateRandomToken } from "@/services/auth";
import {
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/services/errors";
import {
  buildPersonLinkUrl,
  mapPeopleToSolverInput,
} from "@/services/people";
import {
  normalizeConditionInput,
  validateAnswer,
  validateCurrency,
  validateNonNegativeInt,
  validateNonNegativeIntOrNull,
  validatePeopleCount,
  validatePositiveIntOrNull,
  validateText,
  validateTimezone,
  validateUtcDate,
} from "@/services/validation";

export interface CreatePlanPersonInput {
  name: string;
  answer?: AnswerValue;
  maxCost?: number | null;
  minSize?: number | null;
  requiredPersonNames?: string[];
}

export interface CreatePlanInput {
  title: string;
  startsAt: string | Date;
  timezone: string;
  currency: string;
  sharedCost: number;
  fixedCost: number;
  closesAt: string | Date;
  people: CreatePlanPersonInput[];
}

export interface PlanSummary {
  id: string;
  title: string;
  startsAt: string;
  timezone: string;
  currency: string;
  sharedCost: number;
  fixedCost: number;
  closesAt: string;
  version: number;
  published: boolean;
  groupSize: number;
  totalPeople: number;
  costPerHead: number | null;
}

export interface PlanPersonStatusView {
  id: string;
  name: string;
  answer: AnswerValue;
  maxCost: number | null;
  minSize: number | null;
  requiredPersonIds: string[];
  requiredPersonNames: string[];
  status: ResultStatus;
  reasons: FailureDetail[];
  linkUrl: string | null;
  updatedAt: string | null;
}

export interface PlanStatusResult {
  plan: {
    id: string;
    workspaceId: string;
    title: string;
    startsAt: string;
    timezone: string;
    currency: string;
    sharedCost: number;
    fixedCost: number;
    closesAt: string;
    version: number;
    published: boolean;
  };
  groupSize: number;
  costPerHead: number | null;
  totalCostForGroup: number;
  inIds: string[];
  outIds: string[];
  people: PlanPersonStatusView[];
}

export interface PlanUpdateChanges {
  title?: string;
  startsAt?: string | Date;
  timezone?: string;
  currency?: string;
  sharedCost?: number;
  fixedCost?: number;
  closesAt?: string | Date;
  addPeople?: CreatePlanPersonInput[];
  removePersonIds?: string[];
  renamePeople?: Array<{ personId: string; name: string }>;
  updateResponses?: Array<{
    personId: string;
    answer: AnswerValue;
    maxCost?: number | null;
    minSize?: number | null;
    requiredPersonIds?: string[];
  }>;
}

export interface SimulatePlanResult {
  planId: string;
  version: number;
  current: SolvePlanOutput;
  simulated: SolvePlanOutput;
  newlyInIds: string[];
  newlyOutIds: string[];
}

export interface PublishPlanResult {
  planId: string;
  published: boolean;
  links: Array<{
    personId: string;
    name: string;
    url: string;
  }>;
}

type PlanRecordWithPeople = {
  id: string;
  workspaceId: string;
  title: string;
  startsAt: Date;
  timezone: string;
  currency: string;
  sharedCost: number;
  fixedCost: number;
  closesAt: Date;
  version: number;
  published: boolean;
  people: Array<{
    id: string;
    name: string;
    linkToken: string;
    response: {
      answer: string;
      maxCost: number | null;
      minSize: number | null;
      requiredPersonIds: string[];
      updatedAt: Date;
    } | null;
  }>;
};

function formatPlanStatus(record: PlanRecordWithPeople): PlanStatusResult {
  const solverInput = mapPeopleToSolverInput(record.people);
  const solved = solvePlan({
    sharedCost: record.sharedCost,
    fixedCost: record.fixedCost,
    people: solverInput,
  });

  const nameById = new Map(record.people.map((p) => [p.id, p.name]));
  const solvedById = new Map(solved.people.map((p) => [p.id, p]));

  const peopleView: PlanPersonStatusView[] = record.people.map((person) => {
    const s = solvedById.get(person.id)!;
    const reqIds = person.response?.requiredPersonIds ?? [];
    return {
      id: person.id,
      name: person.name,
      answer: s.answer,
      maxCost: person.response?.maxCost ?? null,
      minSize: person.response?.minSize ?? null,
      requiredPersonIds: reqIds,
      requiredPersonNames: reqIds.map((id) => nameById.get(id) ?? id),
      status: s.status,
      reasons: s.reasons,
      linkUrl: record.published ? buildPersonLinkUrl(person.linkToken) : null,
      updatedAt: person.response?.updatedAt.toISOString() ?? null,
    };
  });

  return {
    plan: {
      id: record.id,
      workspaceId: record.workspaceId,
      title: record.title,
      startsAt: record.startsAt.toISOString(),
      timezone: record.timezone,
      currency: record.currency,
      sharedCost: record.sharedCost,
      fixedCost: record.fixedCost,
      closesAt: record.closesAt.toISOString(),
      version: record.version,
      published: record.published,
    },
    groupSize: solved.groupSize,
    costPerHead: solved.costPerHead,
    totalCostForGroup: solved.totalCostForGroup,
    inIds: solved.inIds,
    outIds: solved.outIds,
    people: peopleView,
  };
}

function validateUniqueNames(names: string[]): void {
  const seen = new Set<string>();
  for (const name of names) {
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new ValidationError(`Duplicate person name in plan: ${name}`);
    }
    seen.add(key);
  }
}

/**
 * Creates a plan along with its invited people and initial responses atomically.
 */
export async function createPlan(
  db: PrismaClient,
  workspaceId: string,
  input: CreatePlanInput
): Promise<PlanStatusResult> {
  const title = validateText(input.title, "Plan title");
  const timezone = validateTimezone(input.timezone);
  const currency = validateCurrency(input.currency);
  const sharedCost = validateNonNegativeInt(input.sharedCost, "sharedCost");
  const fixedCost = validateNonNegativeInt(input.fixedCost, "fixedCost");
  const startsAt = validateUtcDate(input.startsAt, "startsAt");
  const closesAt = validateUtcDate(input.closesAt, "closesAt");

  if (!Array.isArray(input.people)) {
    throw new ValidationError("people must be an array");
  }
  validatePeopleCount(input.people.length);

  const normalizedPeople = input.people.map((person) => ({
    name: validateText(person.name, "Person name"),
    answer: person.answer ? validateAnswer(person.answer) : ("pending" as const),
    maxCost: validateNonNegativeIntOrNull(person.maxCost, "maxCost"),
    minSize: validatePositiveIntOrNull(person.minSize, "minSize"),
    requiredPersonNames: (person.requiredPersonNames ?? []).map((n) =>
      validateText(n, "Required person name")
    ),
  }));

  validateUniqueNames(normalizedPeople.map((p) => p.name));

  const createdPlan = await db.$transaction(async (tx) => {
    const plan = await tx.plan.create({
      data: {
        workspaceId,
        title,
        startsAt,
        timezone,
        currency,
        sharedCost,
        fixedCost,
        closesAt,
      },
    });

    const createdPeople: Array<{
      id: string;
      name: string;
      linkToken: string;
    }> = [];

    for (const personInput of normalizedPeople) {
      const person = await tx.person.create({
        data: {
          planId: plan.id,
          name: personInput.name,
          linkToken: generateRandomToken(),
        },
        select: { id: true, name: true, linkToken: true },
      });
      createdPeople.push(person);
    }

    const idByLowerName = new Map(
      createdPeople.map((p) => [p.name.toLowerCase(), p.id])
    );
    const validIds = new Set(createdPeople.map((p) => p.id));

    for (let i = 0; i < normalizedPeople.length; i++) {
      const spec = normalizedPeople[i];
      const person = createdPeople[i];

      const requiredIds = spec.requiredPersonNames.map((reqName) => {
        const matched = idByLowerName.get(reqName.toLowerCase());
        if (!matched) {
          throw new ValidationError(`Unknown required person: ${reqName}`);
        }
        return matched;
      });

      const normalizedCondition = normalizeConditionInput(
        {
          answer: spec.answer,
          maxCost: spec.maxCost,
          minSize: spec.minSize,
          requiredPersonIds: requiredIds,
        },
        validIds
      );

      await tx.response.create({
        data: {
          personId: person.id,
          answer: normalizedCondition.answer,
          maxCost: normalizedCondition.maxCost,
          minSize: normalizedCondition.minSize,
          requiredPersonIds: normalizedCondition.requiredPersonIds,
        },
      });
    }

    return tx.plan.findUniqueOrThrow({
      where: { id: plan.id },
      include: {
        people: {
          include: { response: true },
          orderBy: { id: "asc" },
        },
      },
    });
  });

  return formatPlanStatus(createdPlan);
}

/**
 * Lists all plans owned by the authenticated workspace.
 */
export async function listPlans(
  db: PrismaClient,
  workspaceId: string
): Promise<PlanSummary[]> {
  const plans = await db.plan.findMany({
    where: { workspaceId },
    include: {
      people: {
        include: { response: true },
        orderBy: { id: "asc" },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return plans.map((plan) => {
    const solved = solvePlan({
      sharedCost: plan.sharedCost,
      fixedCost: plan.fixedCost,
      people: mapPeopleToSolverInput(plan.people),
    });

    return {
      id: plan.id,
      title: plan.title,
      startsAt: plan.startsAt.toISOString(),
      timezone: plan.timezone,
      currency: plan.currency,
      sharedCost: plan.sharedCost,
      fixedCost: plan.fixedCost,
      closesAt: plan.closesAt.toISOString(),
      version: plan.version,
      published: plan.published,
      groupSize: solved.groupSize,
      totalPeople: plan.people.length,
      costPerHead: solved.costPerHead,
    };
  });
}

/**
 * Loads one plan owned by the workspace and evaluates current attendance.
 */
export async function getPlanStatus(
  db: PrismaClient,
  workspaceId: string,
  planId: string
): Promise<PlanStatusResult> {
  const plan = await db.plan.findFirst({
    where: { id: planId, workspaceId },
    include: {
      people: {
        include: { response: true },
        orderBy: { id: "asc" },
      },
    },
  });

  if (!plan) {
    throw new NotFoundError("Plan not found");
  }

  return formatPlanStatus(plan);
}

/**
 * Simulates changes to a plan in memory without persisting anything.
 */
export async function simulatePlanChange(
  db: PrismaClient,
  workspaceId: string,
  planId: string,
  changes: Pick<
    PlanUpdateChanges,
    | "sharedCost"
    | "fixedCost"
    | "addPeople"
    | "removePersonIds"
    | "updateResponses"
  >
): Promise<SimulatePlanResult> {
  const plan = await db.plan.findFirst({
    where: { id: planId, workspaceId },
    include: {
      people: {
        include: { response: true },
        orderBy: { id: "asc" },
      },
    },
  });

  if (!plan) {
    throw new NotFoundError("Plan not found");
  }

  const currentSolverPeople = mapPeopleToSolverInput(plan.people);
  const current = solvePlan({
    sharedCost: plan.sharedCost,
    fixedCost: plan.fixedCost,
    people: currentSolverPeople,
  });

  const nextSharedCost =
    changes.sharedCost !== undefined
      ? validateNonNegativeInt(changes.sharedCost, "sharedCost")
      : plan.sharedCost;
  const nextFixedCost =
    changes.fixedCost !== undefined
      ? validateNonNegativeInt(changes.fixedCost, "fixedCost")
      : plan.fixedCost;

  const removeSet = new Set(changes.removePersonIds ?? []);
  for (const removeId of removeSet) {
    if (!plan.people.some((p) => p.id === removeId)) {
      throw new ValidationError(`Unknown person in removePersonIds: ${removeId}`);
    }
  }

  const simulatedPeople: SolverPersonInput[] = currentSolverPeople
    .filter((p) => !removeSet.has(p.id))
    .map((p) => ({
      ...p,
      requiredPersonIds: p.requiredPersonIds.filter((id) => !removeSet.has(id)),
    }));

  const addedPeople = changes.addPeople ?? [];
  validatePeopleCount(simulatedPeople.length + addedPeople.length);

  const syntheticEntries = addedPeople.map((spec, idx) => ({
    id: `sim_${idx}`,
    name: validateText(spec.name, "Person name"),
    spec,
  }));

  validateUniqueNames([
    ...simulatedPeople.map((p) => p.name),
    ...syntheticEntries.map((s) => s.name),
  ]);

  const idByLowerName = new Map<string, string>();
  for (const p of simulatedPeople) {
    idByLowerName.set(p.name.toLowerCase(), p.id);
  }
  for (const s of syntheticEntries) {
    idByLowerName.set(s.name.toLowerCase(), s.id);
  }

  const allValidIds = new Set([
    ...simulatedPeople.map((p) => p.id),
    ...syntheticEntries.map((s) => s.id),
  ]);

  for (const entry of syntheticEntries) {
    const requiredIds = (entry.spec.requiredPersonNames ?? []).map((reqName) => {
      const matched = idByLowerName.get(reqName.toLowerCase());
      if (!matched) {
        throw new ValidationError(`Unknown required person: ${reqName}`);
      }
      return matched;
    });

    const normalized = normalizeConditionInput(
      {
        answer: entry.spec.answer ?? "pending",
        maxCost: entry.spec.maxCost ?? null,
        minSize: entry.spec.minSize ?? null,
        requiredPersonIds: requiredIds,
      },
      allValidIds
    );

    simulatedPeople.push({
      id: entry.id,
      name: entry.name,
      answer: normalized.answer,
      maxCost: normalized.maxCost,
      minSize: normalized.minSize,
      requiredPersonIds: normalized.requiredPersonIds,
    });
  }

  for (const update of changes.updateResponses ?? []) {
    const target = simulatedPeople.find((p) => p.id === update.personId);
    if (!target) {
      throw new ValidationError(
        `Unknown person in updateResponses: ${update.personId}`
      );
    }
    const normalized = normalizeConditionInput(
      {
        answer: update.answer,
        maxCost: update.maxCost,
        minSize: update.minSize,
        requiredPersonIds: update.requiredPersonIds,
      },
      allValidIds
    );
    target.answer = normalized.answer;
    target.maxCost = normalized.maxCost;
    target.minSize = normalized.minSize;
    target.requiredPersonIds = normalized.requiredPersonIds;
  }

  const simulated = solvePlan({
    sharedCost: nextSharedCost,
    fixedCost: nextFixedCost,
    people: simulatedPeople,
  });

  const currentInSet = new Set(current.inIds);
  const simulatedInSet = new Set(simulated.inIds);

  return {
    planId: plan.id,
    version: plan.version,
    current,
    simulated,
    newlyInIds: simulated.inIds.filter((id) => !currentInSet.has(id)),
    newlyOutIds: current.inIds.filter((id) => !simulatedInSet.has(id)),
  };
}

/**
 * Atomically updates a plan and/or people/responses if expectedVersion matches.
 */
export async function updatePlan(
  db: PrismaClient,
  workspaceId: string,
  planId: string,
  expectedVersion: number,
  changes: PlanUpdateChanges
): Promise<PlanStatusResult> {
  if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) {
    throw new ValidationError("expectedVersion must be a positive integer");
  }

  const updated = await db.$transaction(async (tx) => {
    const existing = await tx.plan.findFirst({
      where: { id: planId, workspaceId },
      include: {
        people: {
          include: { response: true },
          orderBy: { id: "asc" },
        },
      },
    });

    if (!existing) {
      throw new NotFoundError("Plan not found");
    }

    if (existing.version !== expectedVersion) {
      throw new ConflictError(
        `Stale version: expected ${expectedVersion}, current is ${existing.version}`
      );
    }

    const nextTitle =
      changes.title !== undefined
        ? validateText(changes.title, "Plan title")
        : existing.title;
    const nextStartsAt =
      changes.startsAt !== undefined
        ? validateUtcDate(changes.startsAt, "startsAt")
        : existing.startsAt;
    const nextTimezone =
      changes.timezone !== undefined
        ? validateTimezone(changes.timezone)
        : existing.timezone;
    const nextCurrency =
      changes.currency !== undefined
        ? validateCurrency(changes.currency)
        : existing.currency;
    const nextSharedCost =
      changes.sharedCost !== undefined
        ? validateNonNegativeInt(changes.sharedCost, "sharedCost")
        : existing.sharedCost;
    const nextFixedCost =
      changes.fixedCost !== undefined
        ? validateNonNegativeInt(changes.fixedCost, "fixedCost")
        : existing.fixedCost;
    const nextClosesAt =
      changes.closesAt !== undefined
        ? validateUtcDate(changes.closesAt, "closesAt")
        : existing.closesAt;

    const lockResult = await tx.plan.updateMany({
      where: {
        id: planId,
        workspaceId,
        version: expectedVersion,
      },
      data: {
        title: nextTitle,
        startsAt: nextStartsAt,
        timezone: nextTimezone,
        currency: nextCurrency,
        sharedCost: nextSharedCost,
        fixedCost: nextFixedCost,
        closesAt: nextClosesAt,
        version: { increment: 1 },
      },
    });

    if (lockResult.count === 0) {
      throw new ConflictError("Stale version: plan was modified concurrently");
    }

    const existingIds = new Set(existing.people.map((p) => p.id));
    const removeIds = changes.removePersonIds ?? [];
    for (const removeId of removeIds) {
      if (!existingIds.has(removeId)) {
        throw new ValidationError(
          `Unknown person in removePersonIds: ${removeId}`
        );
      }
    }

    if (removeIds.length > 0) {
      await tx.person.deleteMany({
        where: {
          planId,
          id: { in: removeIds },
        },
      });
    }

    for (const rename of changes.renamePeople ?? []) {
      if (!existingIds.has(rename.personId) || removeIds.includes(rename.personId)) {
        throw new ValidationError(
          `Unknown person in renamePeople: ${rename.personId}`
        );
      }
      const nextName = validateText(rename.name, "Person name");
      await tx.person.update({
        where: { id: rename.personId },
        data: { name: nextName },
      });
    }

    const addedSpecs = changes.addPeople ?? [];
    const remainingCount = existing.people.length - removeIds.length;
    validatePeopleCount(remainingCount + addedSpecs.length);

    const createdNewPeople: Array<{
      id: string;
      name: string;
      spec: CreatePlanPersonInput;
    }> = [];

    for (const spec of addedSpecs) {
      const name = validateText(spec.name, "Person name");
      const person = await tx.person.create({
        data: {
          planId,
          name,
          linkToken: generateRandomToken(),
        },
        select: { id: true, name: true },
      });
      createdNewPeople.push({ id: person.id, name: person.name, spec });
    }

    const allPeopleAfterEdits = await tx.person.findMany({
      where: { planId },
      include: { response: true },
      orderBy: { id: "asc" },
    });

    validateUniqueNames(allPeopleAfterEdits.map((p) => p.name));

    const validIdsAfterEdits = new Set(allPeopleAfterEdits.map((p) => p.id));
    const idByLowerName = new Map(
      allPeopleAfterEdits.map((p) => [p.name.toLowerCase(), p.id])
    );

    // Strip any removed person IDs from untouched existing responses
    if (removeIds.length > 0) {
      const removeSet = new Set(removeIds);
      for (const person of allPeopleAfterEdits) {
        if (person.response) {
          const filtered = person.response.requiredPersonIds.filter(
            (id) => !removeSet.has(id)
          );
          if (filtered.length !== person.response.requiredPersonIds.length) {
            await tx.response.update({
              where: { personId: person.id },
              data: { requiredPersonIds: filtered },
            });
          }
        }
      }
    }

    for (const created of createdNewPeople) {
      const requiredIds = (created.spec.requiredPersonNames ?? []).map(
        (reqName) => {
          const matched = idByLowerName.get(reqName.toLowerCase());
          if (!matched) {
            throw new ValidationError(`Unknown required person: ${reqName}`);
          }
          return matched;
        }
      );

      const normalized = normalizeConditionInput(
        {
          answer: created.spec.answer ?? "pending",
          maxCost: created.spec.maxCost ?? null,
          minSize: created.spec.minSize ?? null,
          requiredPersonIds: requiredIds,
        },
        validIdsAfterEdits
      );

      await tx.response.create({
        data: {
          personId: created.id,
          answer: normalized.answer,
          maxCost: normalized.maxCost,
          minSize: normalized.minSize,
          requiredPersonIds: normalized.requiredPersonIds,
        },
      });
    }

    for (const respUpdate of changes.updateResponses ?? []) {
      if (!validIdsAfterEdits.has(respUpdate.personId)) {
        throw new ValidationError(
          `Unknown person in updateResponses: ${respUpdate.personId}`
        );
      }

      const normalized = normalizeConditionInput(
        {
          answer: respUpdate.answer,
          maxCost: respUpdate.maxCost,
          minSize: respUpdate.minSize,
          requiredPersonIds: respUpdate.requiredPersonIds,
        },
        validIdsAfterEdits
      );

      await tx.response.upsert({
        where: { personId: respUpdate.personId },
        create: {
          personId: respUpdate.personId,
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
    }

    return tx.plan.findUniqueOrThrow({
      where: { id: planId },
      include: {
        people: {
          include: { response: true },
          orderBy: { id: "asc" },
        },
      },
    });
  });

  return formatPlanStatus(updated);
}

/**
 * Publishes a plan and returns one personal response link per participant.
 */
export async function publishPlan(
  db: PrismaClient,
  workspaceId: string,
  planId: string
): Promise<PublishPlanResult> {
  const existing = await db.plan.findFirst({
    where: { id: planId, workspaceId },
    include: {
      people: { orderBy: { id: "asc" } },
    },
  });

  if (!existing) {
    throw new NotFoundError("Plan not found");
  }

  const updated = await db.plan.update({
    where: { id: planId },
    data: { published: true },
    include: {
      people: { orderBy: { id: "asc" } },
    },
  });

  return {
    planId: updated.id,
    published: updated.published,
    links: updated.people.map((person) => ({
      personId: person.id,
      name: person.name,
      url: buildPersonLinkUrl(person.linkToken),
    })),
  };
}
