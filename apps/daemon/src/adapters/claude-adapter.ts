import path from "node:path";
import type {
  Confidence,
  OutputChunk,
  SessionCommand,
  SessionDetail,
  SessionFileEvent,
  SessionSummary,
  TimelineEvent,
} from "@kanban/event-schema";
import { basename, expandHome, listFilesRecursive, readJsonFile, readJsonLines, toIsoFromEpochMs, truncateText } from "../utils/files.js";
import { inspectProcess } from "../utils/process.js";
import type { SessionRecord } from "../store/types.js";

interface ClaudeSessionFile {
  pid?: number;
  sessionId: string;
  cwd: string;
  startedAt: number;
  updatedAt: number;
  status?: string;
  waitingFor?: string;
  entrypoint?: string;
  version?: string;
}

interface ClaudeTaskFile {
  id: string;
  subject?: string;
  description?: string;
  activeForm?: string;
  status?: string;
  blocks?: string[];
  blockedBy?: string[];
}

interface ClaudeHistoryEntry {
  display?: string;
  pastedContents?: Record<string, { content?: string }>;
  timestamp?: number;
  project?: string;
  sessionId?: string;
}

const CLAUDE_ROOT = expandHome("~/.claude");
const WAITING_PERMISSION_TOKENS = ["permission", "approval", "allow"];

function deriveClaudeState(raw: ClaudeSessionFile): SessionSummary["sessionState"] {
  if (raw.status === "waiting") {
    const waitingFor = (raw.waitingFor ?? "").toLowerCase();
    if (WAITING_PERMISSION_TOKENS.some((token) => waitingFor.includes(token))) {
      return "waiting_permission";
    }
    return "waiting_input";
  }
  if (raw.status === "failed" || raw.status === "error") {
    return "failed";
  }
  return "running";
}

function deriveConfidence(raw: ClaudeSessionFile, hasTask: boolean): Confidence {
  if (raw.waitingFor || hasTask) return "high";
  return "medium";
}

function deriveTitle(
  raw: ClaudeSessionFile,
  latestTask: ClaudeTaskFile | null,
  history: ClaudeHistoryEntry[],
): string {
  if (latestTask?.subject) return latestTask.subject;

  const candidate = [...history]
    .reverse()
    .map((entry) => {
      const pasted = Object.values(entry.pastedContents ?? {})
        .map((item) => item.content?.trim())
        .find(Boolean);
      return pasted || entry.display || "";
    })
    .find((text) => text && text.length >= 8);

  if (candidate) {
    return truncateText(candidate.split(/\r?\n/).find(Boolean) ?? candidate, 64);
  }

  return basename(raw.cwd);
}

function deriveLastOutput(
  raw: ClaudeSessionFile,
  latestTask: ClaudeTaskFile | null,
  history: ClaudeHistoryEntry[],
): string {
  if (raw.waitingFor) {
    return `Waiting for ${raw.waitingFor}`;
  }
  if (latestTask?.description) {
    return truncateText(latestTask.description);
  }
  const recent = [...history]
    .reverse()
    .map((entry) => entry.display?.trim())
    .find(Boolean);
  return recent ? truncateText(recent) : "Claude session discovered from local state";
}

function buildClaudeTimeline(
  raw: ClaudeSessionFile,
  latestTask: ClaudeTaskFile | null,
  blockerReason: string | undefined,
  history: ClaudeHistoryEntry[],
): TimelineEvent[] {
  const events: TimelineEvent[] = [
    {
      id: `${raw.sessionId}-claude-start`,
      sessionId: raw.sessionId,
      tool: "claude",
      kind: "session",
      source: "claude_session",
      title: "发现本地会话",
      detail: `cwd=${raw.cwd}`,
      sessionState: "running",
      activityState: "starting",
      confidence: "high",
      timestamp: toIsoFromEpochMs(raw.startedAt),
    },
  ];

  if (latestTask?.subject || latestTask?.activeForm) {
    events.push({
      id: `${raw.sessionId}-claude-task`,
      sessionId: raw.sessionId,
      tool: "claude",
      kind: "phase",
      source: "claude_task",
      title: latestTask.activeForm || latestTask.subject || "任务进行中",
      detail: latestTask.description || latestTask.status || "Claude task in progress",
      sessionState: deriveClaudeState(raw),
      activityState: raw.status === "waiting" ? "idle" : "tool_call",
      confidence: "high",
      timestamp: toIsoFromEpochMs(raw.updatedAt),
    });
  }

  if (blockerReason) {
    events.push({
      id: `${raw.sessionId}-claude-blocker`,
      sessionId: raw.sessionId,
      tool: "claude",
      kind: "blocker",
      source: "claude_session",
      title: "待介入",
      detail: blockerReason,
      sessionState: deriveClaudeState(raw),
      activityState: "idle",
      confidence: "high",
      timestamp: toIsoFromEpochMs(raw.updatedAt),
    });
  }

  const latestHistory = [...history].reverse().find((entry) => entry.display?.trim());
  if (latestHistory?.display && latestHistory.timestamp) {
    events.push({
      id: `${raw.sessionId}-claude-history`,
      sessionId: raw.sessionId,
      tool: "claude",
      kind: "action",
      source: "claude_session",
      title: "最近输入",
      detail: truncateText(latestHistory.display),
      sessionState: deriveClaudeState(raw),
      activityState: "idle",
      confidence: "medium",
      timestamp: toIsoFromEpochMs(latestHistory.timestamp),
    });
  }

  return events.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
}

function buildClaudeOutputs(
  raw: ClaudeSessionFile,
  latestTask: ClaudeTaskFile | null,
  history: ClaudeHistoryEntry[],
): OutputChunk[] {
  const outputs: OutputChunk[] = [];
  const nowIso = toIsoFromEpochMs(raw.updatedAt);

  if (raw.waitingFor) {
    outputs.push({
      id: `${raw.sessionId}-output-waiting`,
      sessionId: raw.sessionId,
      stream: "structured",
      parsedType: "waiting",
      text: `Waiting for ${raw.waitingFor}`,
      timestamp: nowIso,
    });
  }

  if (latestTask?.description) {
    outputs.push({
      id: `${raw.sessionId}-output-task`,
      sessionId: raw.sessionId,
      stream: "structured",
      parsedType: "task",
      text: truncateText(latestTask.description, 320),
      timestamp: nowIso,
    });
  }

  const recentHistory: OutputChunk[] = [...history]
    .reverse()
    .map((entry, index) => ({
      id: `${raw.sessionId}-output-history-${index}`,
      sessionId: raw.sessionId,
      stream: "raw" as const,
      parsedType: "history",
      text: truncateText(entry.display ?? "", 320),
      timestamp: toIsoFromEpochMs(entry.timestamp ?? raw.updatedAt),
    }))
    .filter((item) => item.text)
    .slice(0, 4);

  return [...outputs, ...recentHistory];
}

function buildClaudeCommands(raw: ClaudeSessionFile): SessionCommand[] {
  if (!raw.waitingFor) return [];
  return [
    {
      id: `${raw.sessionId}-command-0`,
      sessionId: raw.sessionId,
      text: `waitingFor:${raw.waitingFor}`,
      exitCode: "pending",
      state: raw.status === "waiting" ? "waiting" : "queued",
      duration: "—",
    },
  ];
}

function buildClaudeFileEvents(
  raw: ClaudeSessionFile,
  latestTask: ClaudeTaskFile | null,
): SessionFileEvent[] {
  if (!latestTask?.description) return [];
  const matches = [...latestTask.description.matchAll(/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+/g)]
    .map((match) => match[0])
    .slice(0, 3);
  return matches.map((filePath, index) => ({
    id: `${raw.sessionId}-file-${index}`,
    sessionId: raw.sessionId,
    path: filePath,
    change: "observed",
    summary: truncateText(latestTask.description || "Observed in Claude task description"),
    confidence: 0.58,
  }));
}

function blockerPriorityForState(state: SessionSummary["sessionState"]): 0 | 1 | 2 | 3 {
  if (state === "waiting_input" || state === "waiting_permission") return 1;
  if (state === "failed") return 2;
  return 0;
}

function detailBlockers(
  state: SessionSummary["sessionState"],
  blockerReason: string | undefined,
  confidence: Confidence,
): SessionDetail["blockers"] {
  if (!blockerReason) return [];
  return [
    {
      type:
        state === "waiting_permission"
          ? "waiting_permission"
          : state === "waiting_input"
            ? "waiting_input"
            : state === "failed"
              ? "failed"
              : "stalled",
      reason: blockerReason,
      priority: blockerPriorityForState(state) || 3,
      confidence,
    },
  ];
}

export async function readClaudeSessionRecords(): Promise<SessionRecord[]> {
  const sessionDir = path.join(CLAUDE_ROOT, "sessions");
  const sessionFiles = (await listFilesRecursive(sessionDir)).filter((filePath) => filePath.endsWith(".json"));
  const rawSessions = (
    await Promise.all(sessionFiles.map((filePath) => readJsonFile<ClaudeSessionFile>(filePath)))
  ).filter((value): value is ClaudeSessionFile => Boolean(value));

  const sessionIds = new Set(rawSessions.map((item) => item.sessionId));
  const historyEntries = (await readJsonLines<ClaudeHistoryEntry>(path.join(CLAUDE_ROOT, "history.jsonl")))
    .filter((entry) => entry.sessionId && sessionIds.has(entry.sessionId));
  const historyBySession = new Map<string, ClaudeHistoryEntry[]>();
  for (const entry of historyEntries) {
    const bucket = historyBySession.get(entry.sessionId!) ?? [];
    bucket.push(entry);
    historyBySession.set(entry.sessionId!, bucket);
  }

  return Promise.all(
    rawSessions.map(async (raw) => {
      const taskDir = path.join(CLAUDE_ROOT, "tasks", raw.sessionId);
      const taskFiles = (await listFilesRecursive(taskDir)).filter((filePath) => filePath.endsWith(".json"));
      const taskRecords = (
        await Promise.all(taskFiles.map((filePath) => readJsonFile<ClaudeTaskFile>(filePath)))
      ).filter((value): value is ClaudeTaskFile => Boolean(value));
      const latestTask = taskRecords.sort((a, b) => Number(b.id) - Number(a.id))[0] ?? null;
      const history = historyBySession.get(raw.sessionId) ?? [];
      const sessionState = deriveClaudeState(raw);
      const confidence = deriveConfidence(raw, Boolean(latestTask));
      const blockerReason = raw.waitingFor ? `Waiting for ${raw.waitingFor}` : undefined;
      const metrics = await inspectProcess(raw.pid ?? 0);
      const title = deriveTitle(raw, latestTask, history);
      const summary: SessionSummary = {
        id: raw.sessionId,
        tool: "claude",
        sourceKind: "auto-discovered",
        cwd: raw.cwd,
        sessionState,
        blockerPriority: blockerPriorityForState(sessionState),
        confidence,
        startedAt: toIsoFromEpochMs(raw.startedAt),
        updatedAt: toIsoFromEpochMs(raw.updatedAt),
        suggestedActions: [
          { type: "open", label: "打开工作区" },
          { type: "copy-last-command", label: "复制最近命令" },
        ],
        ...(raw.entrypoint ? { originator: `Claude ${raw.entrypoint}` } : {}),
        ...(title ? { title } : {}),
        ...(basename(raw.cwd) ? { workspaceLabel: basename(raw.cwd) } : {}),
        ...(latestTask?.activeForm ? { currentPhaseTitle: latestTask.activeForm } : {}),
        ...(latestTask?.subject ? { currentTaskTitle: latestTask.subject } : {}),
        ...(blockerReason ? { blockerReason } : {}),
        ...(deriveLastOutput(raw, latestTask, history) ? { lastOutputPreview: deriveLastOutput(raw, latestTask, history) } : {}),
        ...(Object.keys(metrics).length ? { metrics } : {}),
      };
      const outputs = buildClaudeOutputs(raw, latestTask, history);
      const commands = buildClaudeCommands(raw);
      const fileEvents = buildClaudeFileEvents(raw, latestTask);
      const detail: SessionDetail = {
        summary,
        blockers: detailBlockers(sessionState, blockerReason, confidence),
        timeline: buildClaudeTimeline(raw, latestTask, blockerReason, history),
        outputs,
      };
      return {
        summary,
        detail,
        commands,
        fileEvents,
      };
    }),
  );
}
