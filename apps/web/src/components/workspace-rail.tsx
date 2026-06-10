import { FolderTree } from "lucide-react";
import type { WorkspaceSummary } from "@kanban/event-schema";

export function WorkspaceRail({
  items,
}: {
  items: WorkspaceSummary[];
}) {
  return (
    <aside className="workspace-rail">
      <div className="rail-header">
        <span className="eyebrow">Workspaces</span>
        <h2>多工作区视图</h2>
      </div>
      <div className="workspace-list">
        {items.map((workspace) => (
          <article className="workspace-card" key={workspace.gitRoot}>
            <div className="workspace-title">
              <FolderTree size={16} />
              <span>{workspace.workspaceLabel}</span>
            </div>
            <div className="workspace-stats">
              <span>{workspace.activeSessionCount} active</span>
              <span>{workspace.attentionCount} attention</span>
            </div>
          </article>
        ))}
      </div>
    </aside>
  );
}
