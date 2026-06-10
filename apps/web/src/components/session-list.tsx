import { ChevronRight, TriangleAlert } from "lucide-react";
import type { SessionSummary } from "@kanban/event-schema";
import { StatusBadge } from "./status-badge";

export function SessionList({
  sessions,
  selectedId,
  onSelect,
}: {
  sessions: SessionSummary[];
  selectedId: string | null;
  onSelect: (sessionId: string) => void;
}) {
  return (
    <section className="panel">
      <div className="panel-header">
        <div>
          <span className="eyebrow">Sessions</span>
          <h2>实时队列</h2>
        </div>
        <span className="panel-count">{sessions.length}</span>
      </div>
      <div className="session-list">
        {sessions.map((session) => (
          <button
            className={`session-row${selectedId === session.id ? " is-selected" : ""}`}
            key={session.id}
            onClick={() => onSelect(session.id)}
            type="button"
          >
            <div className="session-row-top">
              <div className="session-row-title">
                <span className={`tool-dot tool-${session.tool}`} />
                <span>{session.title ?? session.currentTaskTitle ?? session.id}</span>
              </div>
              <StatusBadge priority={session.blockerPriority} state={session.sessionState} />
            </div>
            <div className="session-row-meta">
              <span>{session.workspaceLabel}</span>
              <span>{session.currentPhaseTitle ?? "无阶段信息"}</span>
            </div>
            <div className="session-row-reason">
              {session.blockerPriority > 0 ? <TriangleAlert size={14} /> : <ChevronRight size={14} />}
              <span>{session.blockerReason ?? session.lastOutputPreview ?? "暂无阻塞，继续运行中"}</span>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
