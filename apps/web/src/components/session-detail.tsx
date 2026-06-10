import { Activity, Clock3, Command, FolderOpenDot } from "lucide-react";
import type { SessionDetail } from "@kanban/event-schema";
import { StatusBadge } from "./status-badge";

export function SessionDetail({ detail }: { detail: SessionDetail | null }) {
  if (!detail) {
    return (
      <section className="panel panel-detail">
        <div className="empty-state">
          <h2>会话详情</h2>
          <p>选择左侧会话后，这里会显示阶段、时间线、输出和建议动作。</p>
        </div>
      </section>
    );
  }

  const { summary, timeline, outputs } = detail;

  return (
    <section className="panel panel-detail">
      <div className="panel-header">
        <div>
          <span className="eyebrow">{summary.tool.toUpperCase()}</span>
          <h2>{summary.title ?? summary.currentTaskTitle ?? summary.id}</h2>
        </div>
        <StatusBadge priority={summary.blockerPriority} state={summary.sessionState} />
      </div>

      <div className="detail-grid">
        <article className="detail-card">
          <div className="detail-card-head">
            <Clock3 size={16} />
            <span>当前状态</span>
          </div>
          <strong>{summary.blockerReason ?? "会话正常运行中"}</strong>
          <p>{summary.currentPhaseTitle ?? "暂无阶段信息"}</p>
        </article>
        <article className="detail-card">
          <div className="detail-card-head">
            <FolderOpenDot size={16} />
            <span>工作区</span>
          </div>
          <strong>{summary.workspaceLabel ?? "Unknown workspace"}</strong>
          <p>{summary.cwd}</p>
        </article>
        <article className="detail-card">
          <div className="detail-card-head">
            <Activity size={16} />
            <span>资源</span>
          </div>
          <strong>{summary.metrics?.cpuPercent ?? 0}% CPU</strong>
          <p>{summary.metrics?.childProcessCount ?? 0} child processes</p>
        </article>
      </div>

      <div className="detail-columns">
        <section className="timeline-column">
          <div className="subpanel-header">
            <span className="eyebrow">Timeline</span>
            <h3>统一事件流</h3>
          </div>
          <div className="timeline-list">
            {timeline.map((event) => (
              <article className="timeline-item" key={event.id}>
                <span className={`timeline-kind kind-${event.kind}`} />
                <div>
                  <strong>{event.title}</strong>
                  <p>{event.detail ?? "No detail attached yet."}</p>
                </div>
                <time>{new Date(event.timestamp).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" })}</time>
              </article>
            ))}
          </div>
        </section>

        <section className="output-column">
          <div className="subpanel-header">
            <span className="eyebrow">Output</span>
            <h3>结构化输出</h3>
          </div>
          <div className="output-stream">
            {outputs.map((output) => (
              <article className="output-line" key={output.id}>
                <div className="output-head">
                  <Command size={14} />
                  <span>{output.parsedType ?? output.stream}</span>
                </div>
                <pre>{output.text}</pre>
              </article>
            ))}
          </div>
        </section>
      </div>
    </section>
  );
}
