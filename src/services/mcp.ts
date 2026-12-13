import { createMcpHandler } from "mcp-handler";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { ANSWER_VALUES } from "@/domain/statuses";
import { authenticateWorkspace, buildWorkspaceUrls } from "@/services/auth";
import { ServiceError } from "@/services/errors";
import {
  createPlan,
  getPlanStatus,
  listPlans,
  publishPlan,
  simulatePlanChange,
  updatePlan,
} from "@/services/plans";

const personSpecSchema = z.object({
  name: z.string().min(1).describe("Person's display name"),
  answer: z.enum(ANSWER_VALUES).optional(),
  maxCost: z
    .number()
    .int()
    .nonnegative()
    .nullable()
    .optional()
    .describe("Maximum cost per head in whole minor units (e.g. paise/cents)"),
  minSize: z
    .number()
    .int()
    .min(1)
    .nullable()
    .optional()
    .describe("Minimum confirmed group size required"),
  requiredPersonNames: z
    .array(z.string().min(1))
    .optional()
    .describe("Names of people who must also be in the group"),
});

const responseUpdateSchema = z.object({
  personId: z.string().min(1),
  answer: z.enum(ANSWER_VALUES),
  maxCost: z.number().int().nonnegative().nullable().optional(),
  minSize: z.number().int().min(1).nullable().optional(),
  requiredPersonIds: z.array(z.string().min(1)).optional(),
});

function okJson(data: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
  };
}

function formatToolError(error: unknown) {
  if (error instanceof ServiceError) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: `${error.code}: ${error.message}`,
        },
      ],
    };
  }
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: "INTERNAL_ERROR: Request could not be completed",
      },
    ],
  };
}

async function runTool<T>(fn: () => Promise<T>) {
  try {
    const result = await fn();
    return okJson(result);
  } catch (error) {
    return formatToolError(error);
  }
}

/**
 * Builds the Streamable HTTP MCP handler scoped to one authenticated workspace.
 */
export function createWorkspaceMcpHandler(
  db: PrismaClient,
  workspace: { id: string; name: string },
  rawToken: string
) {
  const { dashboardUrl } = buildWorkspaceUrls(rawToken);

  return createMcpHandler(
    (server) => {
      server.registerTool(
        "create_plan",
        {
          title: "Create Plan",
          description:
            "Creates a new PakkaPlan with costs in whole minor units, timezone, closing time, and invited people.",
          inputSchema: z.object({
            title: z.string().min(1),
            startsAt: z
              .string()
              .min(1)
              .describe("Event start timestamp in ISO-8601 format"),
            timezone: z
              .string()
              .min(1)
              .describe("IANA timezone, e.g. Asia/Kolkata or America/New_York"),
            currency: z
              .string()
              .length(3)
              .describe("3-letter ISO 4217 currency code, e.g. INR or USD"),
            sharedCost: z
              .number()
              .int()
              .nonnegative()
              .describe("Shared cost split among attendees, in minor units"),
            fixedCost: z
              .number()
              .int()
              .nonnegative()
              .describe("Fixed cost per person, in minor units"),
            closesAt: z
              .string()
              .min(1)
              .describe("Closing deadline timestamp in ISO-8601 format"),
            people: z.array(personSpecSchema),
          }),
        },
        async (args) =>
          runTool(async () => {
            const created = await createPlan(db, workspace.id, args);
            return { ...created, dashboardUrl };
          })
      );

      server.registerTool(
        "list_plans",
        {
          title: "List Plans",
          description:
            "Lists all plans belonging to this workspace with confirmed headcount and per-head cost.",
          inputSchema: z.object({}),
        },
        async () =>
          runTool(async () => ({
            workspace: { id: workspace.id, name: workspace.name },
            plans: await listPlans(db, workspace.id),
          }))
      );

      server.registerTool(
        "get_plan_status",
        {
          title: "Get Plan Status",
          description:
            "Returns who is in, who is out, exact failed conditions, per-head cost, and current version. Always call this before simulate_change or update_plan.",
          inputSchema: z.object({
            planId: z.string().min(1),
          }),
        },
        async ({ planId }) =>
          runTool(() => getPlanStatus(db, workspace.id, planId))
      );

      server.registerTool(
        "simulate_change",
        {
          title: "Simulate Plan Change",
          description:
            "Tests a hypothetical change (sharedCost, fixedCost, people, or responses) in memory WITHOUT saving to the database. Use this to explore options and explain tradeoffs before asking to save.",
          inputSchema: z.object({
            planId: z.string().min(1),
            sharedCost: z.number().int().nonnegative().optional(),
            fixedCost: z.number().int().nonnegative().optional(),
            addPeople: z.array(personSpecSchema).optional(),
            removePersonIds: z.array(z.string().min(1)).optional(),
            updateResponses: z.array(responseUpdateSchema).optional(),
          }),
        },
        async ({ planId, ...changes }) =>
          runTool(() =>
            simulatePlanChange(db, workspace.id, planId, changes)
          )
      );

      server.registerTool(
        "update_plan",
        {
          title: "Update Plan",
          description:
            "Saves changes to a plan atomically only if expectedVersion matches the latest version. Only call when saving confirmed changes.",
          inputSchema: z.object({
            planId: z.string().min(1),
            expectedVersion: z.number().int().min(1),
            title: z.string().min(1).optional(),
            startsAt: z.string().min(1).optional(),
            timezone: z.string().min(1).optional(),
            currency: z.string().length(3).optional(),
            sharedCost: z.number().int().nonnegative().optional(),
            fixedCost: z.number().int().nonnegative().optional(),
            closesAt: z.string().min(1).optional(),
            addPeople: z.array(personSpecSchema).optional(),
            removePersonIds: z.array(z.string().min(1)).optional(),
            renamePeople: z
              .array(
                z.object({
                  personId: z.string().min(1),
                  name: z.string().min(1),
                })
              )
              .optional(),
            updateResponses: z.array(responseUpdateSchema).optional(),
          }),
        },
        async ({ planId, expectedVersion, ...changes }) =>
          runTool(() =>
            updatePlan(db, workspace.id, planId, expectedVersion, changes)
          )
      );

      server.registerTool(
        "publish_plan",
        {
          title: "Publish Plan",
          description:
            "Publishes a plan and returns one unique personal response link per participant.",
          inputSchema: z.object({
            planId: z.string().min(1),
          }),
        },
        async ({ planId }) =>
          runTool(() => publishPlan(db, workspace.id, planId))
      );
    },
    {
      serverInfo: {
        name: "pakkaplan",
        version: "1.0.0",
      },
      telemetry: false,
    }
  );
}

/**
 * Authenticates the workspace token in the URL and dispatches the MCP HTTP request.
 */
export async function handleMcpHttpRequest(
  request: Request,
  rawToken: string | null | undefined,
  db: PrismaClient
): Promise<Response> {
  try {
    const workspace = await authenticateWorkspace(db, rawToken);
    const handler = createWorkspaceMcpHandler(db, workspace, rawToken!.trim());
    return handler(request);
  } catch (error) {
    if (error instanceof ServiceError) {
      return Response.json(
        { error: error.message },
        { status: error.statusCode }
      );
    }
    return Response.json(
      { error: "Access refused" },
      { status: 401 }
    );
  }
}
