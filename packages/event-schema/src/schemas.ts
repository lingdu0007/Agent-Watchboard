import { z } from "zod";

export const toolKindSchema = z.enum(["codex", "claude"]);
export const sessionStateSchema = z.enum([
  "running",
  "waiting_input",
  "waiting_permission",
  "completed",
  "failed",
  "killed",
]);
export const activityStateSchema = z.enum([
  "starting",
  "scanning_repo",
  "model_call",
  "tool_call",
  "shell_exec",
  "editing",
  "testing",
  "idle",
]);
export const confidenceSchema = z.enum(["high", "medium", "low"]);
export const suggestedActionTypeSchema = z.enum([
  "attach",
  "open",
  "copy-last-command",
  "copy-last-error",
  "copy-cwd",
]);

export const suggestedActionSchema = z.object({
  type: suggestedActionTypeSchema,
  label: z.string(),
});

export const sessionMetricsSchema = z
  .object({
    pid: z.number().optional(),
    cpuPercent: z.number().optional(),
    memoryBytes: z.number().optional(),
    childProcessCount: z.number().optional(),
  })
  .optional();

export const sessionSummarySchema = z.object({
  id: z.string(),
  tool: toolKindSchema,
  sourceKind: z.enum(["launcher", "auto-discovered"]),
  originator: z.string().optional(),
  title: z.string().optional(),
  cwd: z.string(),
  gitRoot: z.string().optional(),
  workspaceLabel: z.string().optional(),
  sessionState: sessionStateSchema,
  activityState: activityStateSchema.optional(),
  blockerReason: z.string().optional(),
  blockerPriority: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  confidence: confidenceSchema,
  currentTaskTitle: z.string().optional(),
  currentPhaseTitle: z.string().optional(),
  lastOutputPreview: z.string().optional(),
  startedAt: z.string(),
  updatedAt: z.string(),
  endedAt: z.string().nullable().optional(),
  metrics: sessionMetricsSchema,
  suggestedActions: z.array(suggestedActionSchema),
});

export const timelineEventSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  tool: toolKindSchema,
  kind: z.enum(["session", "phase", "action", "output", "blocker", "file", "metric"]),
  source: z.enum([
    "launcher",
    "codex_session",
    "codex_log",
    "claude_session",
    "claude_task",
    "claude_hook",
    "workspace_sampler",
  ]),
  title: z.string(),
  detail: z.string().optional(),
  sessionState: sessionStateSchema.optional(),
  activityState: activityStateSchema.optional(),
  confidence: confidenceSchema,
  timestamp: z.string(),
});

export const outputChunkSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  stream: z.enum(["stdout", "stderr", "structured", "raw"]),
  parsedType: z.string().optional(),
  text: z.string(),
  timestamp: z.string(),
});

export const workspaceSummarySchema = z.object({
  gitRoot: z.string(),
  workspaceLabel: z.string(),
  activeSessionCount: z.number(),
  attentionCount: z.number(),
});

export const sessionDetailSchema = z.object({
  summary: sessionSummarySchema,
  blockers: z.array(
    z.object({
      type: z.enum(["waiting_input", "waiting_permission", "failed", "stalled"]),
      reason: z.string(),
      priority: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      confidence: confidenceSchema,
    }),
  ),
  timeline: z.array(timelineEventSchema),
  outputs: z.array(outputChunkSchema),
});
