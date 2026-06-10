import { BellRing, Dot, LayoutPanelTop, RefreshCcw } from "lucide-react";
import { SessionDetail } from "./components/session-detail";
import { SessionList } from "./components/session-list";
import { WorkspaceRail } from "./components/workspace-rail";
import { useDashboardData } from "./hooks/use-dashboard-data";

export default function App() {
  const {
    attentionSessions,
    error,
    liveStatus,
    loading,
    selectedDetail,
    selectedId,
    sessions,
    setSelectedId,
    workspaces,
  } = useDashboardData();

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <span className="eyebrow">Realtime Agent Dashboard</span>
          <h1>单机会话介入中控</h1>
        </div>
        <div className="topbar-actions">
          <span className={`live-pill live-${liveStatus}`}>
            <Dot size={18} />
            {liveStatus}
          </span>
          <button className="ghost-button" type="button">
            <RefreshCcw size={16} />
            Refresh
          </button>
          <button className="solid-button" type="button">
            <BellRing size={16} />
            Attention Queue
          </button>
        </div>
      </header>

      <main className="dashboard-grid">
        <WorkspaceRail items={workspaces} />

        <section className="content-stage">
          <section className="attention-strip">
            <div className="attention-header">
              <div>
                <span className="eyebrow">Attention</span>
                <h2>优先介入队列</h2>
              </div>
              <span className="panel-count">{attentionSessions.length}</span>
            </div>
            <div className="attention-cards">
              {attentionSessions.map((session) => (
                <button
                  className="attention-card"
                  key={session.id}
                  onClick={() => setSelectedId(session.id)}
                  type="button"
                >
                  <div className="attention-card-title">
                    <LayoutPanelTop size={16} />
                    <span>{session.title ?? session.id}</span>
                  </div>
                  <strong>{session.blockerReason}</strong>
                  <p>{session.lastOutputPreview}</p>
                </button>
              ))}
            </div>
          </section>

          {error ? <div className="error-banner">{error}</div> : null}

          <section className="main-panels">
            <SessionList onSelect={setSelectedId} selectedId={selectedId} sessions={sessions} />
            <SessionDetail detail={selectedDetail} />
          </section>

          {loading ? <div className="loading-banner">Loading dashboard skeleton...</div> : null}
        </section>
      </main>
    </div>
  );
}
