import type {
  SessionCommand,
  SessionDetail,
  SessionFileEvent,
  SessionSummary,
  WorkspaceSummary,
} from "@kanban/event-schema";

export interface SessionRecord {
  summary: SessionSummary;
  detail: SessionDetail;
  commands: SessionCommand[];
  fileEvents: SessionFileEvent[];
}

export interface DashboardSnapshot {
  generatedAt: string;
  sessions: SessionRecord[];
  workspaces: WorkspaceSummary[];
}
