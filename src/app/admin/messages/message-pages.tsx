import Link from "@/components/workspace-link";
import { withWorkspaceCycle } from "@/lib/workspace-cycle-url";
import type { Queue } from "./delivery-summary";

export const MESSAGE_PAGE_SIZE = 30;

export function messageHref(cycleId: string, page: number, queue?: Queue) {
  const params = new URLSearchParams({ view: queue ? "delivery" : "history" });
  if (queue) params.set("queue", queue);
  if (page > 1) params.set("page", String(page));
  return withWorkspaceCycle(`/admin/messages?${params}`, cycleId);
}

export default function MessagePages({ page, more, cycleId, queue }: {
  page: number; more: boolean; cycleId: string; queue?: Queue;
}) {
  if (page === 1 && !more) return null;
  return <nav className="message-pages" aria-label="Message pages">
    {page > 1 && <Link href={messageHref(cycleId, page - 1, queue)}>← Previous</Link>}
    <span>Page {page}</span>
    {more && <Link href={messageHref(cycleId, page + 1, queue)}>Next →</Link>}
  </nav>;
}
