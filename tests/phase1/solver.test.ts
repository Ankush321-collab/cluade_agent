import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computeCostPerHead, formatMinorUnits } from "@/domain/money";
import { solvePlan, type SolverPersonInput } from "@/domain/solver";
import { ANSWER_VALUES, type AnswerValue } from "@/domain/statuses";

/**
 * Independent brute-force reference solver for small group sizes (n <= 10).
 * Enumerates all 2^n subsets and returns the largest subset where every
 * member's conditions hold simultaneously.
 */
function bruteForceSolve(
  sharedCost: number,
  fixedCost: number,
  people: SolverPersonInput[]
): string[] {
  const n = people.length;
  let bestMask = 0;
  let bestSize = 0;

  for (let mask = 0; mask < 1 << n; mask++) {
    const selectedIds = new Set<string>();
    let valid = true;
    let size = 0;

    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) !== 0) {
        const person = people[i];
        if (person.answer !== "yes" && person.answer !== "yes_if") {
          valid = false;
          break;
        }
        selectedIds.add(person.id);
        size++;
      }
    }
    if (!valid || size === 0) continue;

    const costPerHead = computeCostPerHead(sharedCost, fixedCost, size);
    for (let i = 0; i < n; i++) {
      if ((mask & (1 << i)) === 0) continue;
      const person = people[i];
      if (person.answer !== "yes_if") continue;
      if (person.maxCost !== null && costPerHead > person.maxCost) {
        valid = false;
        break;
      }
      if (person.minSize !== null && size < person.minSize) {
        valid = false;
        break;
      }
      for (const reqId of person.requiredPersonIds) {
        if (!selectedIds.has(reqId)) {
          valid = false;
          break;
        }
      }
      if (!valid) break;
    }

    if (valid && size > bestSize) {
      bestSize = size;
      bestMask = mask;
    }
  }

  const result: string[] = [];
  for (let i = 0; i < n; i++) {
    if ((bestMask & (1 << i)) !== 0) {
      result.push(people[i].id);
    }
  }
  return result;
}

describe("Phase 1: PakkaPlan pure solver", () => {
  it("keeps mutual dependencies in when A requires B and B requires A", () => {
    const result = solvePlan({
      sharedCost: 2000,
      fixedCost: 0,
      people: [
        {
          id: "a",
          name: "Asha",
          answer: "yes_if",
          maxCost: 1000,
          minSize: null,
          requiredPersonIds: ["b"],
        },
        {
          id: "b",
          name: "Bala",
          answer: "yes_if",
          maxCost: 1000,
          minSize: null,
          requiredPersonIds: ["a"],
        },
      ],
    });

    expect(result.inIds).toEqual(["a", "b"]);
    expect(result.outIds).toEqual([]);
    expect(result.groupSize).toBe(2);
    expect(result.costPerHead).toBe(1000);
  });

  it("removes A with missing_required reason when A requires B and B says no", () => {
    const result = solvePlan({
      sharedCost: 1000,
      fixedCost: 500,
      people: [
        {
          id: "a",
          name: "Asha",
          answer: "yes_if",
          maxCost: null,
          minSize: null,
          requiredPersonIds: ["b"],
        },
        {
          id: "b",
          name: "Bala",
          answer: "no",
          maxCost: null,
          minSize: null,
          requiredPersonIds: [],
        },
        {
          id: "c",
          name: "Chitra",
          answer: "yes",
          maxCost: null,
          minSize: null,
          requiredPersonIds: [],
        },
      ],
    });

    expect(result.inIds).toEqual(["c"]);
    expect(result.outIds).toEqual(["a", "b"]);
    const asha = result.people.find((p) => p.id === "a");
    expect(asha?.status).toBe("out");
    expect(asha?.reasons[0]?.reason).toBe("missing_required");
    expect(asha?.reasons[0]?.missingPersonNames).toEqual(["Bala"]);
  });

  it("cascades removals when one departure raises cost per head for others", () => {
    // 3000 shared across 3 = 1000 each; across 2 = 1500 each; across 1 = 3000.
    // A requires minSize 4 (so A leaves round 1).
    // B has maxCost 1200 (ok at 3, fails at 2 when cost becomes 1500).
    // C has maxCost 2000 (ok at 2, fails at 1 when cost becomes 3000).
    const result = solvePlan({
      sharedCost: 3000,
      fixedCost: 0,
      people: [
        {
          id: "a",
          name: "A",
          answer: "yes_if",
          maxCost: null,
          minSize: 4,
          requiredPersonIds: [],
        },
        {
          id: "b",
          name: "B",
          answer: "yes_if",
          maxCost: 1200,
          minSize: null,
          requiredPersonIds: [],
        },
        {
          id: "c",
          name: "C",
          answer: "yes_if",
          maxCost: 2000,
          minSize: null,
          requiredPersonIds: [],
        },
      ],
    });

    expect(result.inIds).toEqual([]);
    expect(result.groupSize).toBe(0);
    expect(result.costPerHead).toBeNull();
    expect(result.people.find((p) => p.id === "a")?.reasons[0]?.reason).toBe(
      "below_min_size"
    );
    expect(result.people.find((p) => p.id === "b")?.reasons[0]?.reason).toBe(
      "over_budget"
    );
    expect(result.people.find((p) => p.id === "c")?.reasons[0]?.reason).toBe(
      "over_budget"
    );
  });

  it("keeps person in when rounded-up cost per head exactly equals maxCost", () => {
    // 1000 / 3 rounded up = 334, plus 100 fixed = 434
    const result = solvePlan({
      sharedCost: 1000,
      fixedCost: 100,
      people: [
        {
          id: "p1",
          name: "P1",
          answer: "yes_if",
          maxCost: 434,
          minSize: 3,
          requiredPersonIds: [],
        },
        {
          id: "p2",
          name: "P2",
          answer: "yes",
          maxCost: null,
          minSize: null,
          requiredPersonIds: [],
        },
        {
          id: "p3",
          name: "P3",
          answer: "yes",
          maxCost: null,
          minSize: null,
          requiredPersonIds: [],
        },
      ],
    });

    expect(result.inIds).toEqual(["p1", "p2", "p3"]);
    expect(result.costPerHead).toBe(434);
  });

  it("handles empty groups, all pending, or all no without crashing", () => {
    const empty = solvePlan({ sharedCost: 5000, fixedCost: 200, people: [] });
    expect(empty).toEqual({
      inIds: [],
      outIds: [],
      groupSize: 0,
      costPerHead: null,
      totalCostForGroup: 0,
      people: [],
    });

    const noneQualified = solvePlan({
      sharedCost: 5000,
      fixedCost: 200,
      people: [
        {
          id: "p1",
          name: "Pending Person",
          answer: "pending",
          maxCost: null,
          minSize: null,
          requiredPersonIds: [],
        },
        {
          id: "p2",
          name: "Declined Person",
          answer: "no",
          maxCost: null,
          minSize: null,
          requiredPersonIds: [],
        },
      ],
    });
    expect(noneQualified.inIds).toEqual([]);
    expect(noneQualified.groupSize).toBe(0);
    expect(noneQualified.costPerHead).toBeNull();
    expect(noneQualified.people.map((p) => p.reasons[0]?.reason)).toEqual([
      "not_responded",
      "said_no",
    ]);
  });

  it("formats minor units cleanly without hardcoding a currency", () => {
    expect(formatMinorUnits(12500, "INR")).toContain("125");
    expect(formatMinorUnits(1250, "USD")).toContain("12.50");
  });

  it("matches brute-force largest valid subset across random small groups", () => {
    const answerArb = fc.constantFrom<AnswerValue>(...ANSWER_VALUES);

    const scenarioArb = fc
      .integer({ min: 0, max: 8 })
      .chain((count) => {
        const ids = Array.from({ length: count }, (_, i) => `p${i}`);
        const personArb = fc.tuple(
          answerArb,
          fc.option(fc.integer({ min: 0, max: 5000 }), { nil: null }),
          fc.option(fc.integer({ min: 1, max: Math.max(1, count + 1) }), {
            nil: null,
          }),
          count > 0
            ? fc.subarray(ids)
            : fc.constant([] as string[])
        );

        return fc.record({
          sharedCost: fc.integer({ min: 0, max: 10000 }),
          fixedCost: fc.integer({ min: 0, max: 2000 }),
          specs: fc.array(personArb, {
            minLength: count,
            maxLength: count,
          }),
        });
      });

    fc.assert(
      fc.property(scenarioArb, ({ sharedCost, fixedCost, specs }) => {
        const people: SolverPersonInput[] = specs.map(
          ([answer, maxCost, minSize, requiredPersonIds], idx) => ({
            id: `p${idx}`,
            name: `Person ${idx}`,
            answer,
            maxCost,
            minSize,
            requiredPersonIds,
          })
        );

        const fastResult = solvePlan({ sharedCost, fixedCost, people });
        const bruteIds = bruteForceSolve(sharedCost, fixedCost, people);

        expect(fastResult.inIds).toEqual(bruteIds);
      }),
      { numRuns: 300 }
    );
  });
});
