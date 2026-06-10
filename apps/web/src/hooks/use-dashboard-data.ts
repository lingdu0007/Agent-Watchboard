import { useEffect, useMemo, useState } from "react";
import type { SessionDetail, SessionSummary, WorkspaceSummary } from "@kanban/event-schema";
import { api } from "../lib/api";

export function useDashboardData() {
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<SessionDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState("connecting");

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const [sessionPage, workspaceList] = await Promise.all([
          api.listSessions(new URLSearchParams({ attentionOnly: "false" })),
          api.listWorkspaces(),
        ]);
        setSessions(sessionPage.items);
        setWorkspaces(workspaceList);
        setSelectedId(sessionPage.items[0]?.id ?? null);
      } catch (loadError) {
        setError(loadError instanceof Error ? loadError.message : "Failed to load dashboard data");
      } finally {
        setLoading(false);
      }
    }

    void load();
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setSelectedDetail(null);
      return;
    }

    api
      .getSessionDetail(selectedId)
      .then(setSelectedDetail)
      .catch((detailError) => {
        setError(detailError instanceof Error ? detailError.message : "Failed to load session");
      });
  }, [selectedId]);

  useEffect(() => {
    const socket = new WebSocket(`${window.location.origin.replace("http", "ws")}/ws`);
    socket.addEventListener("open", () => setLiveStatus("live"));
    socket.addEventListener("close", () => setLiveStatus("offline"));
    socket.addEventListener("error", () => setLiveStatus("degraded"));
    return () => {
      socket.close();
    };
  }, []);

  const attentionSessions = useMemo(
    () => sessions.filter((session) => session.blockerPriority > 0),
    [sessions],
  );

  return {
    sessions,
    workspaces,
    selectedId,
    selectedDetail,
    loading,
    error,
    liveStatus,
    attentionSessions,
    setSelectedId,
  };
}
