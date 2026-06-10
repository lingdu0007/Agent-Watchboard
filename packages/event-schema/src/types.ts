export type ToolKind = "codex" | "claude";

export type SessionState =
  | "running"
  | "waiting_input"
  | "waiting_permission"
  | "completed"
  | "failed"
  | "killed";

export type ActivityState =
  | "starting"
  | "scanning_repo"
  | "model_call"
  | "tool_call"
  | "shell_exec"
  | "editing"
  | "testing"
  | "idle";

export type Confidence = "high" | "medium" | "low";

export type EventKind =
  | "session"
  | "phase"
  | "action"
  | "output"
  | "blocker"
  | "file"
  | "metric";

export type SuggestedActionType =
  | "attach"
  | "open"
  | "copy-last-command"
  | "copy-last-error"
  | "copy-cwd";

export interface SuggestedAction {
  type: SuggestedActionType;
  label: string;
}

export interface SessionMetrics {
  pid?: number;
  cpuPercent?: number;
  memoryBytes?: number;
  childProcessCount?: number;
}

export interface SessionSummary {
  id: string;
  tool: ToolKind;
  sourceKind: "launcher" | "auto-discovered";
  originator?: string;
  title?: string;
  cwd: string;
  gitRoot?: string;
  workspaceLabel?: string;
  sessionState: SessionState;
  activityState?: ActivityState;
  blockerReason?: string;
  blockerPriority: 0 | 1 | 2 | 3;
  confidence: Confidence;
  currentTaskTitle?: string;
  currentPhaseTitle?: string;
  lastOutputPreview?: string;
  startedAt: string;
  updatedAt: string;
  endedAt?: string | null;
  metrics?: SessionMetrics;
  suggestedActions: SuggestedAction[];
}

export interface TimelineEvent {
  id: string;
  sessionId: string;
  tool: ToolKind;
  kind: EventKind;
  source:
    | "launcher"
    | "codex_session"
    | "codex_log"
    | "claude_session"
    | "claude_task"
    | "claude_hook"
    | "workspace_sampler";
  title: string;
  detail?: string;
  sessionState?: SessionState;
  activityState?: ActivityState;
  confidence: Confidence;
  timestamp: string;
}

export interface OutputChunk {
  id: string;
  sessionId: string;
  stream: "stdout" | "stderr" | "structured" | "raw";
  parsedType?: string;
  text: string;
  timestamp: string;
}

export interface SessionCommand {
  id: string;
  sessionId: string;
  text: string;
  exitCode: number | "pending" | "not-run";
  state: "waiting" | "failed" | "stalled" | "running" | "completed" | "queued" | "done";
  duration: string;
}

export interface SessionFileEvent {
  id: string;
  sessionId: string;
  path: string;
  change: string;
  summary: string;
  confidence: number;
}

export interface WorkspaceSummary {
  gitRoot: string;
  workspaceLabel: string;
  activeSessionCount: number;
  attentionCount: number;
}

export interface SessionDetail {
  summary: SessionSummary;
  blockers: Array<{
    type: "waiting_input" | "waiting_permission" | "failed" | "stalled";
    reason: string;
    priority: 1 | 2 | 3;
    confidence: Confidence;
  }>;
  timeline: TimelineEvent[];
  outputs: OutputChunk[];
}

export interface HealthStatus {
  status: "ok";
  version: string;
  startedAt: string;
}

export interface ApiSuccess<T> {
  ok: true;
  data: T;
}

export interface ApiFailure {
  ok: false;
  error: {
    code: string;
    message: string;
  };
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export interface PaginatedResponse<T> {
  items: T[];
  nextCursor: string | null;
}

export interface WsEnvelope<T = unknown> {
  type:
    | "session.snapshot"
    | "session.upsert"
    | "event.append"
    | "output.append"
    | "heartbeat";
  timestamp: string;
  data: T;
}
