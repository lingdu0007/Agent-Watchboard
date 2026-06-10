import type {
  HealthStatus,
  OutputChunk,
  SessionCommand,
  SessionDetail,
  SessionFileEvent,
  SessionSummary,
  TimelineEvent,
  WorkspaceSummary,
} from "./types";

const now = new Date("2026-06-10T03:12:00Z");

const isoMinutesAgo = (minutes: number) => new Date(now.getTime() - minutes * 60_000).toISOString();

export const mockHealth: HealthStatus = {
  status: "ok",
  version: "0.1.0",
  startedAt: isoMinutesAgo(42),
};

export const mockSessions: SessionSummary[] = [
  {
    id: "claude-billing-01",
    tool: "claude",
    sourceKind: "launcher",
    originator: "Claude Code",
    title: "资产查询链路迁移",
    cwd: "/Users/lingdu/workspace/harness/expri/overseas-asset-v97",
    gitRoot: "/Users/lingdu/workspace/harness/expri/overseas-asset-v97",
    workspaceLabel: "overseas-asset-v97",
    sessionState: "waiting_permission",
    activityState: "shell_exec",
    blockerReason: "Waiting for permission prompt before running a write command",
    blockerPriority: 1,
    confidence: "high",
    currentTaskTitle: "执行迁移验证",
    currentPhaseTitle: "运行命令",
    lastOutputPreview: "Permission required before running mvn test -DskipITs=false",
    startedAt: isoMinutesAgo(37),
    updatedAt: isoMinutesAgo(1),
    metrics: {
      pid: 33467,
      cpuPercent: 0.3,
      memoryBytes: 268_435_456,
      childProcessCount: 2,
    },
    suggestedActions: [
      { type: "attach", label: "回到会话" },
      { type: "copy-last-command", label: "复制最近命令" },
    ],
  },
  {
    id: "codex-hflow-02",
    tool: "codex",
    sourceKind: "auto-discovered",
    originator: "Codex Desktop",
    title: "搭建 Agent 框架",
    cwd: "/Users/lingdu/workspace/agent/H-Flow",
    gitRoot: "/Users/lingdu/workspace/agent/H-Flow",
    workspaceLabel: "H-Flow",
    sessionState: "failed",
    activityState: "testing",
    blockerReason: "Latest verification command failed with exit code 1",
    blockerPriority: 2,
    confidence: "medium",
    currentTaskTitle: "执行验证",
    currentPhaseTitle: "测试",
    lastOutputPreview: "pytest exited with code 1 after 24.2s",
    startedAt: isoMinutesAgo(55),
    updatedAt: isoMinutesAgo(6),
    metrics: {
      pid: 31120,
      cpuPercent: 0,
      memoryBytes: 192_937_984,
      childProcessCount: 0,
    },
    suggestedActions: [
      { type: "open", label: "打开工作区" },
      { type: "copy-last-error", label: "复制最近错误" },
    ],
  },
  {
    id: "codex-kanban-03",
    tool: "codex",
    sourceKind: "launcher",
    originator: "Codex CLI",
    title: "实时看板工程骨架",
    cwd: "/Users/lingdu/workspace/agent/kanban",
    gitRoot: "/Users/lingdu/workspace/agent/kanban",
    workspaceLabel: "kanban",
    sessionState: "running",
    activityState: "editing",
    blockerPriority: 0,
    confidence: "high",
    currentTaskTitle: "搭建项目骨架",
    currentPhaseTitle: "写文件",
    lastOutputPreview: "Scaffolding workspace packages and app entrypoints",
    startedAt: isoMinutesAgo(18),
    updatedAt: isoMinutesAgo(0),
    metrics: {
      pid: 42001,
      cpuPercent: 5.2,
      memoryBytes: 173_015_040,
      childProcessCount: 1,
    },
    suggestedActions: [
      { type: "attach", label: "回到会话" },
      { type: "copy-cwd", label: "复制目录" },
    ],
  },
];

export const mockWorkspaces: WorkspaceSummary[] = [
  {
    gitRoot: "/Users/lingdu/workspace/agent/kanban",
    workspaceLabel: "kanban",
    activeSessionCount: 1,
    attentionCount: 0,
  },
  {
    gitRoot: "/Users/lingdu/workspace/agent/H-Flow",
    workspaceLabel: "H-Flow",
    activeSessionCount: 1,
    attentionCount: 1,
  },
  {
    gitRoot: "/Users/lingdu/workspace/harness/expri/overseas-asset-v97",
    workspaceLabel: "overseas-asset-v97",
    activeSessionCount: 1,
    attentionCount: 1,
  },
];

const makeTimeline = (sessionId: string): TimelineEvent[] => [
  {
    id: `${sessionId}-evt-1`,
    sessionId,
    tool: sessionId.startsWith("claude") ? "claude" : "codex",
    kind: "phase",
    source: sessionId.startsWith("claude") ? "claude_task" : "codex_session",
    title: "进入执行阶段",
    detail: "会话开始执行当前主任务",
    sessionState: "running",
    activityState: "starting",
    confidence: "high",
    timestamp: isoMinutesAgo(32),
  },
  {
    id: `${sessionId}-evt-2`,
    sessionId,
    tool: sessionId.startsWith("claude") ? "claude" : "codex",
    kind: "action",
    source: sessionId.startsWith("claude") ? "claude_hook" : "launcher",
    title: "执行命令",
    detail: "触发最近一次 shell/terminal 命令",
    sessionState: sessionId === "codex-hflow-02" ? "failed" : "running",
    activityState: "shell_exec",
    confidence: sessionId.startsWith("claude") ? "high" : "medium",
    timestamp: isoMinutesAgo(8),
  },
  {
    id: `${sessionId}-evt-3`,
    sessionId,
    tool: sessionId.startsWith("claude") ? "claude" : "codex",
    kind: "blocker",
    source: sessionId.startsWith("claude") ? "claude_session" : "codex_log",
    title: "待介入",
    detail:
      sessionId === "claude-billing-01"
        ? "权限确认阻塞"
        : sessionId === "codex-hflow-02"
          ? "验证失败"
          : "暂无阻塞",
    sessionState:
      sessionId === "claude-billing-01"
        ? "waiting_permission"
        : sessionId === "codex-hflow-02"
          ? "failed"
          : "running",
    activityState: sessionId === "codex-kanban-03" ? "editing" : "shell_exec",
    confidence: sessionId === "codex-hflow-02" ? "medium" : "high",
    timestamp: isoMinutesAgo(2),
  },
];

const makeOutputs = (sessionId: string): OutputChunk[] => [
  {
    id: `${sessionId}-out-1`,
    sessionId,
    stream: "structured",
    parsedType: "summary",
    text:
      sessionId === "claude-billing-01"
        ? "Preparing to run integration validation command"
        : sessionId === "codex-hflow-02"
          ? "Running pytest against changed modules"
          : "Writing workspace package.json and app entrypoints",
    timestamp: isoMinutesAgo(7),
  },
  {
    id: `${sessionId}-out-2`,
    sessionId,
    stream: "raw",
    parsedType: sessionId === "codex-hflow-02" ? "error" : "info",
    text:
      sessionId === "claude-billing-01"
        ? "Permission required before running mvn test -DskipITs=false"
        : sessionId === "codex-hflow-02"
          ? "FAILED tests/runtime/test_slot_2recom_encoder_integration.py::test_live_wandb_train_smoke"
          : "Scaffolded apps/daemon, apps/web, and packages/event-schema",
    timestamp: isoMinutesAgo(1),
  },
];

const makeCommands = (sessionId: string): SessionCommand[] => [
  {
    id: `${sessionId}-cmd-1`,
    sessionId,
    text:
      sessionId === "claude-billing-01"
        ? "mvn test -DskipITs=false"
        : sessionId === "codex-hflow-02"
          ? "pytest tests/runtime/test_slot_2recom_encoder_integration.py"
          : "npm run build",
    exitCode:
      sessionId === "claude-billing-01"
        ? "pending"
        : sessionId === "codex-hflow-02"
          ? 1
          : 0,
    state:
      sessionId === "claude-billing-01"
        ? "waiting"
        : sessionId === "codex-hflow-02"
          ? "failed"
          : "done",
    duration:
      sessionId === "claude-billing-01"
        ? "—"
        : sessionId === "codex-hflow-02"
          ? "24.2s"
          : "3.8s",
  },
];

const makeFileEvents = (sessionId: string): SessionFileEvent[] => [
  {
    id: `${sessionId}-file-1`,
    sessionId,
    path:
      sessionId === "claude-billing-01"
        ? "apps/service/AssetQueryService.java"
        : sessionId === "codex-hflow-02"
          ? "apps/flow/src/session-grouping.ts"
          : "apps/web/src/App.tsx",
    change: sessionId === "codex-hflow-02" ? "modify" : "planned",
    summary:
      sessionId === "claude-billing-01"
        ? "准备收口查询路由到统一 DTO 映射"
        : sessionId === "codex-hflow-02"
          ? "调整 reducer 与分组优先级逻辑"
          : "补工程骨架和页面入口",
    confidence: sessionId === "codex-hflow-02" ? 0.84 : 0.76,
  },
];

export const mockSessionCommands: Record<string, SessionCommand[]> = Object.fromEntries(
  mockSessions.map((summary) => [summary.id, makeCommands(summary.id)]),
);

export const mockSessionFileEvents: Record<string, SessionFileEvent[]> = Object.fromEntries(
  mockSessions.map((summary) => [summary.id, makeFileEvents(summary.id)]),
);

export const mockSessionDetails: Record<string, SessionDetail> = Object.fromEntries(
  mockSessions.map((summary) => [
    summary.id,
    {
      summary,
      blockers: summary.blockerReason
        ? [
            {
              type:
                summary.sessionState === "waiting_permission"
                  ? "waiting_permission"
                  : summary.sessionState === "failed"
                    ? "failed"
                    : "stalled",
              reason: summary.blockerReason,
              priority: (summary.blockerPriority || 3) as 1 | 2 | 3,
              confidence: summary.confidence,
            },
          ]
        : [],
      timeline: makeTimeline(summary.id),
      outputs: makeOutputs(summary.id),
    },
  ]),
);
