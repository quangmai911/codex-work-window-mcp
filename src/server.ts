import { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { WorkWindowService } from "./service.js";

function result(value: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] };
}

export function createServer(service: WorkWindowService): McpServer {
  const server = new McpServer(
    { name: "codex-work-window-mcp", version: "0.2.1" },
    {
      instructions: [
        "Treat quota as a finite work window, not as permission to run one unbounded job.",
        "Call window_plan before substantial work and honour admittedSegmentMinutes and validUntil.",
        "For long jobs, checkpoint before the end of every admitted segment.",
        "A checkpoint must state the next safe action; do not use a vague 'continue the work' handoff.",
        "Never claim this tool bypasses, increases or manipulates Codex quota.",
      ].join(" "),
    },
  );

  server.registerTool(
    "window_plan",
    {
      description: "Turn current quota into a bounded work segment with reserve and checkpoint rules.",
      inputSchema: z.object({
        workspaceRoot: z.string().min(1),
        requestedMinutes: z.number().int().min(1).max(90).default(30),
        jobClass: z.enum(["small", "medium", "long"]).default("medium"),
      }),
    },
    async ({ workspaceRoot, requestedMinutes, jobClass }) => result(await service.status(workspaceRoot, requestedMinutes, jobClass)),
  );

  server.registerTool(
    "checkpoint_save",
    {
      description: "Save a local plaintext handoff (omit secrets) for deterministic resume.",
      inputSchema: z.object({
        jobId: z.string().min(1).max(256),
        workspaceRoot: z.string().min(1),
        objective: z.string().min(1).max(4000),
        completed: z.array(z.string().max(2000)).max(100),
        pending: z.array(z.string().max(2000)).max(100),
        nextSafeAction: z.string().min(1).max(2000),
        gitStatus: z.string().max(8000).optional(),
        lastTest: z.string().max(4000).optional(),
        riskNotes: z.array(z.string().max(2000)).max(50).optional(),
      }),
    },
  async input => {
  const payload = {
    jobId: input.jobId,
    workspaceRoot: input.workspaceRoot,
    objective: input.objective,
    completed: input.completed,
    pending: input.pending,
    nextSafeAction: input.nextSafeAction,
    ...(input.gitStatus !== undefined ? { gitStatus: input.gitStatus } : {}),
    ...(input.lastTest !== undefined ? { lastTest: input.lastTest } : {}),
    ...(input.riskNotes !== undefined ? { riskNotes: input.riskNotes } : {}),
  };

  return result(await service.checkpoint(payload));
},
  );

  server.registerTool(
    "resume_contract",
    {
      description: "Prepare a resume contract from the last checkpoint and current capacity.",
      inputSchema: z.object({
        workspaceRoot: z.string().min(1),
        jobId: z.string().min(1).max(256),
      }),
    },
    async ({ workspaceRoot, jobId }) => result(await service.resume(workspaceRoot, jobId)),
  );

  return server;
}
