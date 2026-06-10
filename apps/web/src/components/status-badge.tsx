import type { SessionSummary } from "@kanban/event-schema";

const stateLabel: Record<SessionSummary["sessionState"], string> = {
  running: "运行中",
  waiting_input: "等待输入",
  waiting_permission: "等待权限",
  completed: "已完成",
  failed: "已失败",
  killed: "已终止",
};

export function StatusBadge({
  state,
  priority,
}: {
  state: SessionSummary["sessionState"];
  priority: SessionSummary["blockerPriority"];
}) {
  const tone =
    priority === 1
      ? "badge badge-alert"
      : priority === 2
        ? "badge badge-failure"
        : state === "running"
          ? "badge badge-live"
          : "badge";

  return <span className={tone}>{stateLabel[state]}</span>;
}
