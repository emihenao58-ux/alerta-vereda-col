export type AdminPublicationTable = "emergencias" | "vias" | "servicios" | "avisos";

export type AdminPreviewTarget = {
  table: AdminPublicationTable;
  id: string;
};

export type AdminPreviewComment = {
  id: string;
  text: string;
  author: string;
  createdAt: string;
};

export type AdminPreviewReportTarget = {
  id: string;
  options?: unknown;
};

const comments = new Map<string, AdminPreviewComment[]>();
const bridgeEnabled = () =>
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("adminBridge") !== "off";

function targetKey(target: AdminPreviewTarget) {
  return `${target.table}:${target.id}`;
}

function dispatchPreviewAction(detail: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent("av-admin-preview-action", { detail }));
}

/** Alias exclusivo de Vite Preview: nunca se incorpora al código de producción. */
export const adminPreviewBridge = Object.freeze({
  get enabled() {
    return bridgeEnabled();
  },
  async verifyReport(target: AdminPreviewReportTarget): Promise<boolean> {
    if (!bridgeEnabled()) return false;
    dispatchPreviewAction({
      type: "verifyReport",
      target: { id: target.id },
      options: target.options,
    });
    return true;
  },
  async rejectReport(_target: AdminPreviewReportTarget, _reason: string): Promise<boolean> {
    return false;
  },
  async markInAttention(target: AdminPreviewTarget): Promise<boolean> {
    if (!bridgeEnabled()) return false;
    dispatchPreviewAction({
      type: "markInAttention",
      target,
      at: "2026-11-27T11:30:00-05:00",
    });
    return true;
  },
  async addComment(target: AdminPreviewTarget, text: string): Promise<boolean> {
    if (!bridgeEnabled()) return false;
    const key = targetKey(target);
    const items = comments.get(key) ?? [];
    items.push({
      id: `preview-comment-${items.length + 1}`,
      text,
      author: "Superadmin DEMO",
      createdAt: "2026-11-27T11:30:00-05:00",
    });
    comments.set(key, items);
    return true;
  },
  getComments(target: AdminPreviewTarget): AdminPreviewComment[] {
    return [...(comments.get(targetKey(target)) ?? [])];
  },
});
