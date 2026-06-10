import type {
  ApiResponse,
  PaginatedResponse,
  SessionDetail,
  SessionSummary,
  WorkspaceSummary,
} from "@kanban/event-schema";

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json()) as ApiResponse<T>;
  if (!body.ok) {
    throw new Error(body.error.message);
  }
  return body.data;
}

export const api = {
  listSessions: (params?: URLSearchParams) =>
    request<PaginatedResponse<SessionSummary>>(
      `/api/sessions${params ? `?${params.toString()}` : ""}`,
    ),
  listWorkspaces: () => request<WorkspaceSummary[]>("/api/workspaces"),
  getSessionDetail: (sessionId: string) => request<SessionDetail>(`/api/sessions/${sessionId}`),
};
