import { assertNonNegativeInteger, computeCostPerHead } from "@/domain/money";
import type {
  AnswerValue,
  OutReason,
  ResultStatus,
} from "@/domain/statuses";

export interface SolverPersonInput {
  id: string;
  name: string;
  answer: AnswerValue;
  maxCost: number | null;
  minSize: number | null;
  requiredPersonIds: string[];
}

export interface SolvePlanInput {
  sharedCost: number;
  fixedCost: number;
  people: SolverPersonInput[];
}

export interface FailureDetail {
  reason: OutReason;
  message: string;
  missingPersonIds?: string[];
  missingPersonNames?: string[];
  costPerHead?: number;
  maxCost?: number;
  groupSize?: number;
  minSize?: number;
}

export interface SolvedPerson {
  id: string;
  name: string;
  answer: AnswerValue;
  status: ResultStatus;
  reasons: FailureDetail[];
}

export interface SolvePlanOutput {
  inIds: string[];
  outIds: string[];
  groupSize: number;
  costPerHead: number | null;
  totalCostForGroup: number;
  people: SolvedPerson[];
}

function evaluatePersonConditions(
  person: SolverPersonInput,
  activeIds: Set<string>,
  personById: Map<string, SolverPersonInput>,
  groupSize: number,
  costPerHead: number
): FailureDetail[] {
  if (person.answer !== "yes_if") {
    return [];
  }

  const reasons: FailureDetail[] = [];

  if (person.requiredPersonIds.length > 0) {
    const missingIds: string[] = [];
    const missingNames: string[] = [];
    const seen = new Set<string>();
    for (const reqId of person.requiredPersonIds) {
      if (seen.has(reqId)) continue;
      seen.add(reqId);
      if (!activeIds.has(reqId)) {
        missingIds.push(reqId);
        const reqPerson = personById.get(reqId);
        missingNames.push(reqPerson ? reqPerson.name : reqId);
      }
    }
    if (missingIds.length > 0) {
      reasons.push({
        reason: "missing_required",
        message: `Requires ${missingNames.join(", ")}`,
        missingPersonIds: missingIds,
        missingPersonNames: missingNames,
      });
    }
  }

  if (person.maxCost !== null && costPerHead > person.maxCost) {
    reasons.push({
      reason: "over_budget",
      message: `Cost per head (${costPerHead}) exceeds max budget (${person.maxCost})`,
      costPerHead,
      maxCost: person.maxCost,
    });
  }

  if (person.minSize !== null && groupSize < person.minSize) {
    reasons.push({
      reason: "below_min_size",
      message: `Group size (${groupSize}) is below minimum (${person.minSize})`,
      groupSize,
      minSize: person.minSize,
    });
  }

  return reasons;
}

/**
 * Computes the largest stable group of attendees whose conditions are all met.
 * Pure function with no I/O or side effects.
 */
export function solvePlan(input: SolvePlanInput): SolvePlanOutput {
  assertNonNegativeInteger(input.sharedCost, "sharedCost");
  assertNonNegativeInteger(input.fixedCost, "fixedCost");

  const personById = new Map<string, SolverPersonInput>();
  for (const person of input.people) {
    if (personById.has(person.id)) {
      throw new Error(`Duplicate person id: ${person.id}`);
    }
    if (person.maxCost !== null) {
      assertNonNegativeInteger(person.maxCost, `maxCost for ${person.id}`);
    }
    if (
      person.minSize !== null &&
      (!Number.isSafeInteger(person.minSize) || person.minSize < 1)
    ) {
      throw new Error(`minSize for ${person.id} must be a positive integer`);
    }
    personById.set(person.id, person);
  }

  const activeIds = new Set<string>();
  const failureMap = new Map<string, FailureDetail[]>();

  for (const person of input.people) {
    if (person.answer === "yes" || person.answer === "yes_if") {
      activeIds.add(person.id);
    } else if (person.answer === "no") {
      failureMap.set(person.id, [
        { reason: "said_no", message: "Answered no" },
      ]);
    } else {
      failureMap.set(person.id, [
        { reason: "not_responded", message: "Has not responded yet" },
      ]);
    }
  }

  while (activeIds.size > 0) {
    const groupSize = activeIds.size;
    const costPerHead = computeCostPerHead(
      input.sharedCost,
      input.fixedCost,
      groupSize
    );

    const removed: Array<{ id: string; reasons: FailureDetail[] }> = [];
    for (const id of activeIds) {
      const person = personById.get(id)!;
      const reasons = evaluatePersonConditions(
        person,
        activeIds,
        personById,
        groupSize,
        costPerHead
      );
      if (reasons.length > 0) {
        removed.push({ id, reasons });
      }
    }

    if (removed.length === 0) {
      break;
    }

    for (const item of removed) {
      activeIds.delete(item.id);
      failureMap.set(item.id, item.reasons);
    }
  }

  const inIds: string[] = [];
  const outIds: string[] = [];
  const solvedPeople: SolvedPerson[] = input.people.map((person) => {
    if (activeIds.has(person.id)) {
      inIds.push(person.id);
      return {
        id: person.id,
        name: person.name,
        answer: person.answer,
        status: "in",
        reasons: [],
      };
    }
    outIds.push(person.id);
    return {
      id: person.id,
      name: person.name,
      answer: person.answer,
      status: "out",
      reasons: failureMap.get(person.id) ?? [],
    };
  });

  const groupSize = inIds.length;
  const costPerHead =
    groupSize > 0
      ? computeCostPerHead(input.sharedCost, input.fixedCost, groupSize)
      : null;
  const totalCostForGroup =
    groupSize > 0 ? input.sharedCost + input.fixedCost * groupSize : 0;

  return {
    inIds,
    outIds,
    groupSize,
    costPerHead,
    totalCostForGroup,
    people: solvedPeople,
  };
}
