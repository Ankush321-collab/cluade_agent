import { getEnv } from "@/config/env";
import type { SolverPersonInput } from "@/domain/solver";
import { validateAnswer } from "@/services/validation";

export interface PersonWithResponseRecord {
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
}

/**
 * Builds a participant response URL from APP_BASE_URL and the person's link token.
 */
export function buildPersonLinkUrl(
  linkToken: string,
  baseUrl = getEnv().APP_BASE_URL
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  return `${normalizedBase}/p/${encodeURIComponent(linkToken)}`;
}

/**
 * Converts persisted person + response records into pure solver input rows.
 */
export function mapPeopleToSolverInput(
  people: PersonWithResponseRecord[]
): SolverPersonInput[] {
  return people.map((person) => {
    const answer = person.response
      ? validateAnswer(person.response.answer)
      : "pending";
    return {
      id: person.id,
      name: person.name,
      answer,
      maxCost: person.response?.maxCost ?? null,
      minSize: person.response?.minSize ?? null,
      requiredPersonIds: person.response?.requiredPersonIds ?? [],
    };
  });
}
