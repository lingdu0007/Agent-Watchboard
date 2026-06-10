import type {
  ApiFailure,
  ApiSuccess,
  HealthStatus,
  OutputChunk,
  PaginatedResponse,
  SessionCommand,
  SessionDetail,
  SessionFileEvent,
  SessionSummary,
  TimelineEvent,
  WorkspaceSummary,
} from "@kanban/event-schema";
import { fail, ok } from "@kanban/event-schema";
import { readClaudeSessionRecords } from "../adapters/claude-adapter.js";
import { readCodexSessionRecords } from "../adapters/codex-adapter.js";
import type { DashboardSnapshot, SessionRecord } from "./types.js";

const CACHE_TTL_MS = 4000;

const compareAttention = (a: SessionSummary, b: SessionSummary) =>
  a.blockerPriority - b.blockerPriority || Date.parse(b.updatedAt) - Date.parse(a.updatedAt);

export interface SessionFilters {
  attentionOnly?: boolean | undefined;
  workspace?: string | undefined;
  tool?: SessionSummary["tool"] | undefined;
}

function buildWorkspaces(records: SessionRecord[]): WorkspaceSummary[] {
  const grouped = new Map<string, WorkspaceSummary>();
  for (const record of records) {
    const key = record.summary.gitRoot || record.summary.cwd;
    const existing = grouped.get(key);
    if (existing) {
      existing.activeSessionCount += 1;
      if (record.summary.blockerPriority > 0) {
        existing.attentionCount += 1;
      }
      continue;
    }
    grouped.set(key, {
      gitRoot: key,
      workspaceLabel: record.summary.workspaceLabel || key,
      activeSessionCount: 1,
      attentionCount: record.summary.blockerPriority > 0 ? 1 : 0,
    });
  }
  return [...grouped.values()].sort((a, b) => b.attentionCount - a.attentionCount || b.activeSessionCount - a.activeSessionCount);
}

export class LocalDashboardStore {
  private readonly bootedAt = new Date().toISOString();
  private cache: null | { expiresAt: number; snapshot: DashboardSnapshot } = null;

  private async getSnapshot(): Promise<DashboardSnapshot> {
    if (this.cache && this.cache.expiresAt > Date.now()) {
      return this.cache.snapshot;
    }

    const [claudeRecords, codexRecords] = await Promise.all([
      readClaudeSessionRecords(),
      readCodexSessionRecords(),
    ]);
    const sessions = [...claudeRecords, ...codexRecords].sort((a, b) => compareAttention(a.summary, b.summary));
    const snapshot: DashboardSnapshot = {
      generatedAt: new Date().toISOString(),
      sessions,
      workspaces: buildWorkspaces(sessions),
    };
    this.cache = {
      expiresAt: Date.now() + CACHE_TTL_MS,
      snapshot,
    };
    return snapshot;
  }

  async listSessions(filters: SessionFilters = {}): Promise<ApiSuccess<PaginatedResponse<SessionSummary>>> {
    const snapshot = await this.getSnapshot();
    const items = snapshot.sessions
      .map((record) => record.summary)
      .filter((session) => !filters.attentionOnly || session.blockerPriority > 0)
      .filter((session) => !filters.workspace || (session.gitRoot || session.cwd) === filters.workspace)
      .filter((session) => !filters.tool || session.tool === filters.tool);
    return ok({
      items,
      nextCursor: null,
    });
  }

  async getSession(sessionId: string): Promise<ApiSuccess<SessionDetail> | ApiFailure> {
    const record = await this.findSession(sessionId);
    if (!record) {
      return fail("SESSION_NOT_FOUND", `Session ${sessionId} does not exist`);
    }
    return ok(record.detail);
  }

  async getTimeline(sessionId: string): Promise<ApiSuccess<PaginatedResponse<TimelineEvent>> | ApiFailure> {
    const record = await this.findSession(sessionId);
    if (!record) {
      return fail("SESSION_NOT_FOUND", `Session ${sessionId} does not exist`);
    }
    return ok({
      items: record.detail.timeline,
      nextCursor: null,
    });
  }

  async getOutputs(sessionId: string): Promise<ApiSuccess<PaginatedResponse<OutputChunk>> | ApiFailure> {
    const record = await this.findSession(sessionId);
    if (!record) {
      return fail("SESSION_NOT_FOUND", `Session ${sessionId} does not exist`);
    }
    return ok({
      items: record.detail.outputs,
      nextCursor: null,
    });
  }

  async getCommands(sessionId: string): Promise<ApiSuccess<PaginatedResponse<SessionCommand>> | ApiFailure> {
    const record = await this.findSession(sessionId);
    if (!record) {
      return fail("SESSION_NOT_FOUND", `Session ${sessionId} does not exist`);
    }
    return ok({
      items: record.commands,
      nextCursor: null,
    });
  }

  async getFileEvents(sessionId: string): Promise<ApiSuccess<PaginatedResponse<SessionFileEvent>> | ApiFailure> {
    const record = await this.findSession(sessionId);
    if (!record) {
      return fail("SESSION_NOT_FOUND", `Session ${sessionId} does not exist`);
    }
    return ok({
      items: record.fileEvents,
      nextCursor: null,
    });
  }

  async listWorkspaces(): Promise<ApiSuccess<WorkspaceSummary[]>> {
    const snapshot = await this.getSnapshot();
    return ok(snapshot.workspaces);
  }

  async getHealth(): Promise<ApiSuccess<HealthStatus>> {
    return ok({
      status: "ok",
      version: "0.1.0",
      startedAt: this.bootedAt,
    });
  }

  async performAction(
    sessionId: string,
    action: "open" | "attach" | "copy-last-command" | "copy-last-error" | "copy-cwd",
  ) {
    const record = await this.findSession(sessionId);
    if (!record) {
      return fail("SESSION_NOT_FOUND", `Session ${sessionId} does not exist`);
    }

    if (action === "attach" && record.summary.sourceKind !== "launcher") {
      return fail("SESSION_NOT_ATTACHABLE", "Only launcher-managed sessions can be attached");
    }

    return ok({
      performed: true,
      action,
      mode: action === "attach" ? "launcher-pty" : "local-fallback",
      message: "Real adapters are active; control actions remain placeholder handlers for now.",
    });
  }

  private async findSession(sessionId: string): Promise<null | SessionRecord> {
    const snapshot = await this.getSnapshot();
    return snapshot.sessions.find((record) => record.summary.id === sessionId) ?? null;
  }
}
