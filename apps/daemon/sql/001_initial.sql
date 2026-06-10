PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  tool TEXT NOT NULL,
  source_kind TEXT NOT NULL,
  originator TEXT,
  title TEXT,
  cwd TEXT NOT NULL,
  git_root TEXT,
  workspace_label TEXT,
  session_state TEXT NOT NULL,
  activity_state TEXT,
  blocker_reason TEXT,
  blocker_priority INTEGER NOT NULL DEFAULT 0,
  confidence TEXT NOT NULL,
  current_task_title TEXT,
  current_phase_title TEXT,
  last_output_preview TEXT,
  pid INTEGER,
  parent_pid INTEGER,
  cpu_percent REAL,
  memory_bytes INTEGER,
  child_process_count INTEGER,
  started_at_ms INTEGER NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  ended_at_ms INTEGER,
  created_at_ms INTEGER NOT NULL,
  deleted_at_ms INTEGER
);

CREATE INDEX IF NOT EXISTS idx_sessions_attention
ON sessions (blocker_priority DESC, updated_at_ms DESC);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  tool TEXT NOT NULL,
  kind TEXT NOT NULL,
  source TEXT NOT NULL,
  source_event_key TEXT,
  ts_ms INTEGER NOT NULL,
  ordering_key TEXT,
  title TEXT NOT NULL,
  detail TEXT,
  session_state TEXT,
  activity_state TEXT,
  confidence TEXT NOT NULL,
  raw_json TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_events_source_dedupe
ON events (source, source_event_key)
WHERE source_event_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_events_session_ts
ON events (session_id, ts_ms DESC);

CREATE TABLE IF NOT EXISTS outputs (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  stream TEXT NOT NULL,
  source_event_key TEXT,
  seq INTEGER NOT NULL,
  ts_ms INTEGER NOT NULL,
  chunk_text TEXT NOT NULL,
  is_structured INTEGER NOT NULL DEFAULT 0,
  parsed_type TEXT,
  command_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_outputs_session_ts
ON outputs (session_id, ts_ms DESC);

CREATE TABLE IF NOT EXISTS commands (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  source_event_key TEXT,
  command_text TEXT NOT NULL,
  short_label TEXT,
  status TEXT NOT NULL,
  exit_code INTEGER,
  started_at_ms INTEGER NOT NULL,
  ended_at_ms INTEGER,
  duration_ms INTEGER,
  cwd TEXT,
  confidence TEXT NOT NULL,
  raw_json TEXT
);

CREATE TABLE IF NOT EXISTS file_events (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  source TEXT NOT NULL,
  source_event_key TEXT,
  path TEXT NOT NULL,
  git_root TEXT,
  change_type TEXT NOT NULL,
  diff_summary TEXT,
  confidence TEXT NOT NULL,
  ts_ms INTEGER NOT NULL,
  raw_json TEXT
);

CREATE TABLE IF NOT EXISTS blockers (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  blocker_type TEXT NOT NULL,
  reason TEXT NOT NULL,
  suggested_action TEXT,
  priority INTEGER NOT NULL,
  confidence TEXT NOT NULL,
  status TEXT NOT NULL,
  detected_at_ms INTEGER NOT NULL,
  resolved_at_ms INTEGER
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  session_id TEXT REFERENCES sessions(id) ON DELETE CASCADE,
  blocker_id TEXT REFERENCES blockers(id) ON DELETE SET NULL,
  type TEXT NOT NULL,
  cooldown_key TEXT NOT NULL,
  delivered_via TEXT NOT NULL,
  sent_at_ms INTEGER NOT NULL,
  acknowledged_at_ms INTEGER
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS ingestion_cursors (
  source TEXT NOT NULL,
  source_scope TEXT NOT NULL,
  cursor_value TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL,
  PRIMARY KEY (source, source_scope)
);
