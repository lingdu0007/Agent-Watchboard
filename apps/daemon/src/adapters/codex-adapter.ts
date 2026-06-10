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
import { basename, expandHome, listFilesRecursive, readJsonLines, truncateText } from "../utils/files.js";
import { querySqliteJson } from "../utils/sqlite.js";
import type { SessionRecord } from "../store/types.js";

interface CodexIndexEntry {
  id: string;
  thread_name?: string;
  updated_at: string;
}

interface CodexLine {
  timestamp: string;
  type: string;
  payload?: Record<string, unknown>;
}

interface CodexCommandDraft {
  id: string;
  callId?: string;
  text: string;
  timestamp: string;
  output?: string;
}

const CODEX_ROOT = expandHome("~/.codex");
const CODEX_LOG_DB = path.join(CODEX_ROOT, "logs_2.sqlite");
const MAX_CODEX_SESSIONS = 6;
const CODEX_LOOKBACK_MS = 1000 * 60 * 60 * 48;
const MAX_LOG_ONLY_THREADS = 1;
const LOG_ONLY_RECENT_MS = 1000 * 60 * 10;
const LOG_ENRICH_RECENT_MS = 1000 * 60 * 90;

interface CodexLogRow {
  ts: number;
  ts_nanos: number;
  level: string;
  target: string;
  feedback_log_body: string | null;
  thread_id?: string;
}

interface CodexRecentThread {
  thread_id: string;
  ts: number;
  ts_nanos: number;
}

function blockerPriorityForState(state: SessionSummary["sessionState"]): 0 | 1 | 2 | 3 {
  if (state === "waiting_input" || state === "waiting_permission") return 1;
  if (state === "failed") return 2;
  return 0;
}

function commandFromFunctionCall(payload: Record<string, unknown>, index: number, sessionId: string, timestamp: string): CodexCommandDraft {
  const name = String(payload.name ?? "tool_call");
  const callId = typeof payload.call_id === "string" ? payload.call_id : undefined;
  const argumentsText = typeof payload.arguments === "string" ? payload.arguments : "";
  let text = name;
  try {
    const parsed = JSON.parse(argumentsText);
    if (name === "exec_command" && typeof parsed.cmd === "string") {
      text = parsed.cmd;
    } else if (name === "apply_patch") {
      text = "apply_patch";
    } else {
      text = `${name} ${Object.entries(parsed)
        .slice(0, 2)
        .map(([key, value]) => `${key}=${String(value)}`)
        .join(" ")}`.trim();
    }
  } catch {
    if (argumentsText) {
      text = `${name} ${truncateText(argumentsText, 80)}`;
    }
  }

  return {
    id: `${sessionId}-command-${index}`,
    text,
    timestamp,
    ...(callId ? { callId } : {}),
  };
}

function parseExitCode(output: string): null | number {
  const match = output.match(/Process exited with code (\d+)/);
  if (!match) return null;
  return Number(match[1]);
}

function parseToolCallFromLog(body: string, sessionId: string, index: number, timestampIso: string): CodexCommandDraft | null {
  const marker = "ToolCall:";
  const markerIndex = body.indexOf(marker);
  if (markerIndex < 0) return null;

  const afterMarker = body.slice(markerIndex + marker.length).trim();
  const firstSpaceIndex = afterMarker.indexOf(" ");
  if (firstSpaceIndex < 0) return null;
  const name = afterMarker.slice(0, firstSpaceIndex).trim();
  const jsonStart = afterMarker.indexOf("{");
  const threadMarker = afterMarker.lastIndexOf("} thread_id=");
  const jsonEnd = threadMarker >= 0 ? threadMarker + 1 : afterMarker.lastIndexOf("}");
  const argumentsText = jsonStart >= 0 && jsonEnd > jsonStart ? afterMarker.slice(jsonStart, jsonEnd + 1) : "";

  let text = name;
  let callId: string | undefined;
  if (argumentsText) {
    try {
      const parsed = JSON.parse(argumentsText) as Record<string, unknown>;
      callId = typeof parsed.call_id === "string" ? parsed.call_id : undefined;
      if (name === "exec_command" && typeof parsed.cmd === "string") {
        text = parsed.cmd;
      } else if (name === "write_stdin" && typeof parsed.session_id !== "undefined") {
        text = `write_stdin session=${String(parsed.session_id)}`;
      } else {
        text = `${name} ${Object.entries(parsed)
          .slice(0, 2)
          .map(([key, value]) => `${key}=${String(value)}`)
          .join(" ")}`.trim();
      }
    } catch {
      text = `${name} ${truncateText(argumentsText, 80)}`;
    }
  }

  return {
    id: `${sessionId}-log-command-${index}`,
    text,
    timestamp: timestampIso,
    ...(callId ? { callId } : {}),
  };
}

function activityStateFromLogs(rows: CodexLogRow[]): SessionSummary["activityState"] {
  if (rows.some((row) => (row.feedback_log_body ?? "").includes("ToolCall: exec_command"))) return "shell_exec";
  if (rows.some((row) => (row.feedback_log_body ?? "").includes("ToolCall:"))) return "tool_call";
  if (
    rows.some((row) => {
      const body = row.feedback_log_body ?? "";
      const target = row.target ?? "";
      return (
        body.includes("stream_responses_api") ||
        body.includes("POST to https://") ||
        target.includes("codex_client::transport") ||
        target.includes("codex_otel.trace_safe") ||
        target.includes("codex_otel.log_only") ||
        target.includes("hyper_util::client")
      );
    })
  ) {
    return "model_call";
  }
  return "idle";
}

function buildLogOutputs(rows: CodexLogRow[], sessionId: string): OutputChunk[] {
  return rows
    .filter((row) => row.feedback_log_body)
    .slice(0, 6)
    .map((row, index) => ({
      id: `${sessionId}-log-output-${index}`,
      sessionId,
      stream: "raw" as const,
      parsedType: row.target,
      text: truncateText(row.feedback_log_body ?? "", 420),
      timestamp: new Date(row.ts * 1000).toISOString(),
    }));
}

async function readRecentCodexThreadIds(): Promise<CodexRecentThread[]> {
  return querySqliteJson<CodexRecentThread>(
    CODEX_LOG_DB,
    `
      select
        thread_id,
        max(ts) as ts,
        max(ts_nanos) as ts_nanos
      from logs
      where thread_id is not null
      group by thread_id
      order by ts desc, ts_nanos desc
      limit ${MAX_CODEX_SESSIONS + MAX_LOG_ONLY_THREADS}
    `,
  );
}

async function readLogRowsForThread(threadId: string, limit = 16): Promise<CodexLogRow[]> {
  return querySqliteJson<CodexLogRow>(
    CODEX_LOG_DB,
    `
      select
        ts,
        ts_nanos,
        level,
        target,
        substr(feedback_log_body, 1, 700) as feedback_log_body,
        thread_id
      from logs
      where thread_id = '${threadId.replace(/'/g, "''")}'
      order by ts desc, ts_nanos desc, id desc
      limit ${limit}
    `,
  );
}

function mergeCommands(primary: SessionCommand[], supplemental: SessionCommand[]): SessionCommand[] {
  const seen = new Set<string>();
  const merged: SessionCommand[] = [];
  for (const command of [...primary, ...supplemental]) {
    const key = `${command.text}:${command.state}:${command.exitCode}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(command);
  }
  return merged.slice(0, 8);
}

function deriveWaitingState(lastAgentMessage: string): null | SessionSummary["sessionState"] {
  const lowered = lastAgentMessage.toLowerCase();
  if (!lowered) return null;
  if (/(permission prompt|waiting for permission|need permission|requires approval)/.test(lowered)) {
    return "waiting_permission";
  }
  if (/(please choose|please confirm|reply with|select one|which option)/.test(lowered)) {
    return "waiting_input";
  }
  return null;
}

function deriveWaitingStateFromLogRows(rows: CodexLogRow[]): null | SessionSummary["sessionState"] {
  for (const row of rows) {
    const body = row.feedback_log_body ?? "";
    if (/ToolCall:\s+request_user_input/.test(body)) {
      return "waiting_input";
    }
    if (/waiting for permission|permission prompt|requires approval/i.test(body)) {
      return "waiting_permission";
    }
  }
  return null;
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

export async function readCodexSessionRecords(): Promise<SessionRecord[]> {
  const recentThreadIds = await readRecentCodexThreadIds();
  const indexEntries = await readJsonLines<CodexIndexEntry>(path.join(CODEX_ROOT, "session_index.jsonl"));
  const deduped = new Map<string, CodexIndexEntry>();
  for (const entry of indexEntries) {
    const existing = deduped.get(entry.id);
    if (!existing || Date.parse(existing.updated_at) < Date.parse(entry.updated_at)) {
      deduped.set(entry.id, entry);
    }
  }

  const cutoff = Date.now() - CODEX_LOOKBACK_MS;
  const recentEntries = [...deduped.values()]
    .filter((entry) => Date.parse(entry.updated_at) >= cutoff)
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at))
    .slice(0, MAX_CODEX_SESSIONS);

  const sessionFiles = await listFilesRecursive(path.join(CODEX_ROOT, "sessions"));
  const fileById = new Map<string, string>();
  for (const filePath of sessionFiles.filter((item) => item.endsWith(".jsonl"))) {
    const match = filePath.match(/([0-9a-f]{8,}-[0-9a-f-]{8,})\.jsonl$/i);
    if (match?.[1]) {
      fileById.set(match[1], filePath);
    }
  }

  const indexedRecords = await Promise.all(
    recentEntries.flatMap((entry) => {
      const filePath = fileById.get(entry.id);
      if (!filePath) return [];
      return [buildCodexRecord(entry, filePath)];
    }),
  );

  const recordById = new Map(indexedRecords.map((record) => [record.summary.id, record]));

  for (const thread of recentThreadIds) {
    const record = recordById.get(thread.thread_id);
    if (record) {
      if (Date.parse(record.summary.updatedAt) < Date.now() - LOG_ENRICH_RECENT_MS) {
        continue;
      }
      const logRows = await readLogRowsForThread(thread.thread_id, 8);
      if (!logRows.length) continue;
      enrichCodexRecordWithLogs(record, logRows);
      continue;
    }

    if (thread.ts * 1000 < Date.now() - LOG_ONLY_RECENT_MS) {
      continue;
    }

    const logRows = await readLogRowsForThread(thread.thread_id, 8);
    if (!logRows.length) continue;
    const logOnlyRecord = buildLogOnlyCodexRecord(thread.thread_id, logRows);
    if (logOnlyRecord) {
      recordById.set(logOnlyRecord.summary.id, logOnlyRecord);
    }
  }

  return [...recordById.values()].sort((a, b) => compareCodexSummaries(a.summary, b.summary));
}

function compareCodexSummaries(a: SessionSummary, b: SessionSummary) {
  return a.blockerPriority - b.blockerPriority || Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
}

async function buildCodexRecord(entry: CodexIndexEntry, filePath: string): Promise<SessionRecord> {
  const lines = await readJsonLines<CodexLine>(filePath);
  const metaLine = lines.find((line) => line.type === "session_meta");
  const meta = (metaLine?.payload ?? {}) as Record<string, unknown>;
  const cwd = typeof meta.cwd === "string" ? meta.cwd : path.dirname(filePath);
  const originator = typeof meta.originator === "string" ? meta.originator : "Codex";
  const startedAt =
    typeof meta.timestamp === "string" ? meta.timestamp : metaLine?.timestamp || entry.updated_at;
  const updatedAt = entry.updated_at;

  const commands: CodexCommandDraft[] = [];
  const outputs: OutputChunk[] = [];
  const timeline: TimelineEvent[] = [];
  let lastAgentMessage = "";
  let lastUserMessage = "";
  let taskCompleteSeen = false;
  let turnAbortedSeen = false;
  let latestTaskEventAt = startedAt;
  let latestTaskCompleteAt = 0;
  let latestTurnAbortedAt = 0;

  for (const [index, line] of lines.entries()) {
    const payload = line.payload ?? {};
    if (line.type === "event_msg") {
      const payloadType = String(payload.type ?? "");
      if (payloadType === "agent_message") {
        lastAgentMessage = String(payload.message ?? "");
        outputs.push({
          id: `${entry.id}-output-agent-${index}`,
          sessionId: entry.id,
          stream: "structured",
          parsedType: "agent_message",
          text: truncateText(lastAgentMessage, 400),
          timestamp: line.timestamp,
        });
      }
      if (payloadType === "user_message") {
        lastUserMessage = String(payload.message ?? "");
      }
      if (payloadType === "task_started") {
        latestTaskEventAt = line.timestamp;
        timeline.push({
          id: `${entry.id}-timeline-task-started-${index}`,
          sessionId: entry.id,
          tool: "codex",
          kind: "phase",
          source: "codex_session",
          title: "进入执行阶段",
          detail: "Codex 开始处理当前任务",
          sessionState: "running",
          activityState: "starting",
          confidence: "high",
          timestamp: line.timestamp,
        });
      }
      if (payloadType === "task_complete") {
        taskCompleteSeen = true;
        latestTaskEventAt = line.timestamp;
        latestTaskCompleteAt = Date.parse(line.timestamp) || latestTaskCompleteAt;
        const completionMessage = String(payload.last_agent_message ?? "");
        if (completionMessage) {
          lastAgentMessage = completionMessage;
        }
        timeline.push({
          id: `${entry.id}-timeline-task-complete-${index}`,
          sessionId: entry.id,
          tool: "codex",
          kind: "phase",
          source: "codex_session",
          title: "任务完成",
          detail: completionMessage || "Codex reported task completion",
          sessionState: "completed",
          activityState: "idle",
          confidence: "high",
          timestamp: line.timestamp,
        });
      }
      if (payloadType === "turn_aborted") {
        turnAbortedSeen = true;
        latestTurnAbortedAt = Date.parse(line.timestamp) || latestTurnAbortedAt;
        timeline.push({
          id: `${entry.id}-timeline-turn-aborted-${index}`,
          sessionId: entry.id,
          tool: "codex",
          kind: "blocker",
          source: "codex_session",
          title: "执行中断",
          detail: "Turn aborted by Codex runtime",
          sessionState: "failed",
          activityState: "idle",
          confidence: "medium",
          timestamp: line.timestamp,
        });
      }
    }

    if (line.type === "response_item") {
      const payloadType = String(payload.type ?? "");
      if (payloadType === "function_call") {
        commands.push(commandFromFunctionCall(payload, commands.length, entry.id, line.timestamp));
      }
      if (payloadType === "function_call_output") {
        const callId = typeof payload.call_id === "string" ? payload.call_id : undefined;
        const outputText = String(payload.output ?? "");
        const target = callId ? [...commands].reverse().find((item) => item.callId === callId) : commands.at(-1);
        if (target) {
          target.output = outputText;
        }
        outputs.push({
          id: `${entry.id}-output-tool-${index}`,
          sessionId: entry.id,
          stream: "raw",
          parsedType: "function_call_output",
          text: truncateText(outputText, 500),
          timestamp: line.timestamp,
        });
      }
    }
  }

  const waitingState = deriveWaitingState(lastAgentMessage);
  const updatedAtMs = Date.parse(updatedAt) || Date.now();
  const waitingEligible = updatedAtMs >= Date.now() - 1000 * 60 * 20;
  const abortedWins = turnAbortedSeen && latestTurnAbortedAt > latestTaskCompleteAt;
  const sessionState: SessionSummary["sessionState"] = abortedWins
    ? "failed"
    : taskCompleteSeen
      ? "completed"
      : waitingState && waitingEligible
        ? waitingState
        : "running";

  const confidence: Confidence =
    sessionState === "completed" ? "medium" : sessionState === "failed" ? "medium" : waitingState ? "low" : "medium";
  const blockerReason =
    sessionState === "failed"
      ? truncateText(lastAgentMessage || "Codex turn aborted")
      : sessionState === "waiting_input" || sessionState === "waiting_permission"
        ? truncateText(lastAgentMessage || "Codex may be waiting for user follow-up")
        : undefined;

  const normalizedCommands: SessionCommand[] = commands
    .slice(-8)
    .reverse()
    .map((command) => {
      const exitCode = command.output ? parseExitCode(command.output) : null;
      return {
        id: command.id,
        sessionId: entry.id,
        text: command.text,
        exitCode: exitCode ?? "pending",
        state:
          exitCode == null ? "running" : exitCode === 0 ? "done" : "failed",
        duration: "—",
      };
    });

  const summary: SessionSummary = {
    id: entry.id,
    tool: "codex",
    sourceKind: "auto-discovered",
    cwd,
    sessionState,
    blockerPriority: blockerPriorityForState(sessionState),
    confidence,
    startedAt,
    updatedAt,
    suggestedActions: [
      { type: "open", label: "打开工作区" },
      { type: "copy-last-command", label: "复制最近命令" },
    ],
    ...(originator ? { originator } : {}),
    ...(entry.thread_name ? { title: entry.thread_name } : {}),
    ...(basename(cwd) ? { workspaceLabel: basename(cwd) } : {}),
    ...(commands.length ? { currentPhaseTitle: "执行命令" } : taskCompleteSeen ? { currentPhaseTitle: "已完成" } : { currentPhaseTitle: "会话响应" }),
    ...(blockerReason ? { blockerReason } : {}),
    ...(lastAgentMessage ? { lastOutputPreview: truncateText(lastAgentMessage) } : lastUserMessage ? { lastOutputPreview: truncateText(lastUserMessage) } : {}),
  };

  if (!timeline.length) {
    timeline.push({
      id: `${entry.id}-timeline-default`,
      sessionId: entry.id,
      tool: "codex",
      kind: "session",
      source: "codex_session",
      title: "发现会话",
      detail: `cwd=${cwd}`,
      sessionState,
      activityState: taskCompleteSeen ? "idle" : "starting",
      confidence,
      timestamp: startedAt,
    });
  }

  if (commands.length) {
    const latestCommand = normalizedCommands[0];
    if (latestCommand) {
      timeline.push({
        id: `${entry.id}-timeline-command`,
        sessionId: entry.id,
        tool: "codex",
        kind: "action",
        source: "codex_session",
        title: "执行命令",
        detail: latestCommand.text,
        sessionState,
        activityState: "shell_exec",
        confidence: "medium",
        timestamp: latestTaskEventAt,
      });
    }
  }

  if (lastAgentMessage) {
    timeline.push({
      id: `${entry.id}-timeline-message`,
      sessionId: entry.id,
      tool: "codex",
      kind: "output",
      source: "codex_session",
      title: "最近响应",
      detail: truncateText(lastAgentMessage, 240),
      sessionState,
      activityState: taskCompleteSeen ? "idle" : "shell_exec",
      confidence,
      timestamp: updatedAt,
    });
  }

  const fileEvents: SessionFileEvent[] = [];
  const detail: SessionDetail = {
    summary,
    blockers: detailBlockers(sessionState, blockerReason, confidence),
    timeline: timeline.sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)),
    outputs: outputs.slice(-8),
  };

  return {
    summary,
    detail,
    commands: normalizedCommands,
    fileEvents,
  };
}

function enrichCodexRecordWithLogs(record: SessionRecord, rows: CodexLogRow[]) {
  const logCommands: SessionCommand[] = rows
    .map((row, index) => {
      if (!row.feedback_log_body) return null;
      const timestampIso = new Date(row.ts * 1000).toISOString();
      return parseToolCallFromLog(row.feedback_log_body, record.summary.id, index, timestampIso);
    })
    .filter((value): value is CodexCommandDraft => Boolean(value))
    .map((command) => ({
      id: command.id,
      sessionId: record.summary.id,
      text: command.text,
      exitCode: command.output ? (parseExitCode(command.output) ?? "pending") : "pending",
      state: "running" as const,
      duration: "—",
    }));

  const latestTs = rows[0]?.ts ? new Date(rows[0].ts * 1000).toISOString() : record.summary.updatedAt;
  record.summary.updatedAt = latestTs;
  if (logCommands[0]) {
    record.summary.lastOutputPreview = truncateText(logCommands[0].text, 180);
    record.commands = mergeCommands(record.commands, logCommands);
  }
  record.summary.currentPhaseTitle = activityStateFromLogs(rows) === "model_call" ? "模型调用" : "执行命令";
  record.detail.outputs = [...record.detail.outputs, ...buildLogOutputs(rows, record.summary.id)].slice(-8);
}

function buildLogOnlyCodexRecord(threadId: string, rows: CodexLogRow[]): SessionRecord | null {
  const latest = rows[0];
  if (!latest) return null;

  const latestBody = latest.feedback_log_body ?? "";
  const cwdMatch = latestBody.match(/cwd=([^}:]+)(?::|\}|$)/);
  const cwd = cwdMatch?.[1]?.trim() || `/tmp/codex-thread/${threadId}`;
  const startedAt = new Date((rows[rows.length - 1]?.ts ?? latest.ts) * 1000).toISOString();
  const updatedAt = new Date(latest.ts * 1000).toISOString();
  const waitingState = deriveWaitingStateFromLogRows(rows);
  const sessionState: SessionSummary["sessionState"] = waitingState || "running";
  const activityState = activityStateFromLogs(rows);
  const title =
    activityState === "model_call"
      ? `Codex 模型调用中 · ${basename(cwd)}`
      : activityState === "tool_call"
        ? `Codex 工具调用中 · ${basename(cwd)}`
        : activityState === "shell_exec"
          ? `Codex 执行命令中 · ${basename(cwd)}`
          : `Codex 活跃线程 · ${basename(cwd)}`;
  const commands: SessionCommand[] = rows
    .map((row, index) => {
      if (!row.feedback_log_body) return null;
      return parseToolCallFromLog(row.feedback_log_body, threadId, index, new Date(row.ts * 1000).toISOString());
    })
    .filter((value): value is CodexCommandDraft => Boolean(value))
    .map((command) => ({
      id: command.id,
      sessionId: threadId,
      text: command.text,
      exitCode: "pending" as const,
      state: "running" as const,
      duration: "—",
    }));

  const blockerReason =
    waitingState === "waiting_permission"
      ? "Codex log thread is waiting for a permission decision"
      : waitingState === "waiting_input"
        ? "Codex log thread is waiting for user input"
        : undefined;
  const summary: SessionSummary = {
    id: threadId,
    tool: "codex",
    sourceKind: "auto-discovered",
    cwd,
    sessionState,
    blockerPriority: blockerPriorityForState(sessionState),
    confidence: "low",
    startedAt,
    updatedAt,
    suggestedActions: [
      { type: "open", label: "打开工作区" },
      { type: "copy-last-command", label: "复制最近命令" },
    ],
    originator: "Codex logs",
    title,
    workspaceLabel: basename(cwd),
    currentPhaseTitle:
      activityState === "model_call"
        ? "模型调用"
        : activityState === "tool_call"
          ? "工具调用"
          : activityState === "shell_exec"
            ? "执行命令"
            : "活跃中",
    ...(blockerReason ? { blockerReason } : {}),
    ...(commands[0] ? { lastOutputPreview: truncateText(commands[0].text, 180) } : { lastOutputPreview: truncateText(latestBody, 180) }),
  };

  const detail: SessionDetail = {
    summary,
    blockers: detailBlockers(sessionState, blockerReason, "low"),
    timeline: [
      {
        id: `${threadId}-logonly-session`,
        sessionId: threadId,
        tool: "codex",
        kind: "session",
        source: "codex_log",
        title: "通过日志发现活线程",
        detail: `cwd=${cwd}`,
        sessionState,
        confidence: "low",
        timestamp: startedAt,
        ...(activityState ? { activityState } : {}),
      },
      {
        id: `${threadId}-logonly-latest`,
        sessionId: threadId,
        tool: "codex",
        kind: "action",
        source: "codex_log",
        title: commands[0]?.text ? "最近工具调用" : "最近日志事件",
        detail: commands[0]?.text || truncateText(latestBody, 220),
        sessionState,
        confidence: "low",
        timestamp: updatedAt,
        ...(activityState ? { activityState } : {}),
      },
    ],
    outputs: buildLogOutputs(rows, threadId),
  };

  return {
    summary,
    detail,
    commands,
    fileEvents: [],
  };
}
