"use client";
import { unpack, type WireWorkspace } from "../../../lib/outreach/wire.ts";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import type { CompanyView, Workspace, Command, SavedView } from "../../../lib/outreach/contract.ts";
import {
  Action,
  Choice,
  DeskContext,
  ErrorBar,
  roleTitle,
  type Controls,
  type Panel,
  type Service,
} from "./interface";
import { viewNames, defaultView, formatDate, type Page, type RecordTab } from "./grid-data";
import { Pipeline, GridDialog } from "./pipeline";
import { Board, Replies, Today, Projects, Metrics } from "./views";
import { Company, RecordDialog } from "./company";
import { Send } from "./send";
import { sendQueue, sendState } from "./send-queue";
import { Admin, AdminDialog } from "./settings";

export class RequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
async function request(body: unknown, upload = false) {
  const response = await fetch("/api/member/outreach" + (upload ? "/packet" : ""), {
    method: "POST",
    cache: "no-store",
    headers: { "x-mecg-workspace": "outreach", ...(!upload ? { "content-type": "application/json" } : {}) },
    body: upload ? (body as FormData) : JSON.stringify(body),
  });
  const result = await response
    .json()
    .catch(() => ({ error: "The board service returned an unreadable response. Check your sign-in." }));
  if (!response.ok || result.error)
    throw new RequestError(result.error ?? "Unable to complete that action.", response.status);
  return result?.encoding ? unpack(result) : result;
}
const remote: Service = {
  send: (data) => request(data),
  upload: (data) => request(data, true),
  file: (id, kind) => "/api/member/outreach/packet?id=" + encodeURIComponent(id) + "&kind=" + kind,
};
const initialLocation = { page: "Pipeline" as Page, id: "", tab: "Evidence" as RecordTab };
export function locationState() {
  if (typeof window === "undefined") return initialLocation;
  const params = new URLSearchParams(window.location.search);
  const page = viewNames.find((v) => v === params.get("view")) ?? "Pipeline";
  const tab =
    (["Evidence", "Sequence", "Notes", "Project", "History"] as RecordTab[]).find(
      (t) => t === params.get("tab"),
    ) ?? "Evidence";
  return { page, id: params.get("company") ?? "", tab };
}
export default function Desk({
  initial,
  service = remote,
}: {
  initial: Workspace | WireWorkspace;
  service?: Service;
}) {
  const [w, setWorkspace] = useState(() => unpack(initial));
  const [route, setRoute] = useState(initialLocation);
  // A direct link or a refresh of Send opens the first email, like the tab does.
  const [firstEmail] = useState(() => sendQueue(w)[0]?.id ?? "");
  const { page, tab, id } = route;
  const [co, setCo] = useState<CompanyView | null>(null);
  const [selected, select] = useState<Set<string>>(new Set());
  const [view, setViewState] = useState<SavedView>(defaultView);
  const [panel, setPanel] = useState<Panel | null>(null);
  const [busy, setBusy] = useState(false),
    [offline, setOffline] = useState(false),
    [stale, setStale] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const mutation = useRef(false),
    requestId = useRef(0),
    main = useRef<HTMLDivElement>(null);
  const current = useRef(initialLocation);
  const report = useCallback((e: unknown) => {
    if (e instanceof RequestError && e.status === 409) setStale(true);
    const message = e instanceof Error ? e.message : "The board could not complete this action.";
    setError(message);
    requestAnimationFrame(() =>
      document
        .querySelector<HTMLElement>("dialog[open] [role=alert],.ow-main [role=alert]")
        ?.scrollIntoView({ block: "nearest" }),
    );
  }, []);
  const load = useCallback(
    async (target: string, all: boolean) => {
      const n = ++requestId.current;
      const [space, company] = await Promise.all([
        all ? service.send({ op: "workspace" }) : null,
        target ? service.send({ op: "company", id: target }) : null,
      ]);
      if (n !== requestId.current || current.current.id !== target) return;
      if (space) setWorkspace(space as Workspace);
      setCo(company as CompanyView | null);
      setStale(false);
      setError("");
    },
    [service],
  );
  const reload = useCallback(async () => {
    if (mutation.current) return;
    setError("");
    try {
      await load(current.current.id, true);
    } catch (e) {
      report(e);
    }
  }, [load, report]);
  const go = useCallback(
    (next: typeof initialLocation, write: boolean) => {
      if (mutation.current) return;
      const changed = current.current.id !== next.id;
      if (write) {
        const u = new URL(window.location.href);
        for (const [k, v] of [
          ["view", next.page],
          ["company", next.id],
          ["tab", next.id ? next.tab : ""],
        ]) {
          if (v) u.searchParams.set(k, v);
          else u.searchParams.delete(k);
        }
        window.history.pushState({}, "", u);
      }
      current.current = next;
      setRoute(next);
      setPanel(null);
      setError("");
      setNotice("");
      if (changed) {
        setCo(null);
        setStale(false);
        void load(next.id, false).catch(report);
      }
      if (write) {
        window.scrollTo({ top: 0, behavior: "instant" });
        requestAnimationFrame(() => main.current?.focus({ preventScroll: true }));
      }
    },
    [load, report],
  );
  useEffect(() => {
    const read = () => {
      const at = locationState();
      if (at.page === "Send" && !at.id) at.id = firstEmail;
      go(at, false);
      const q = new URLSearchParams(location.search);
      const filters: SavedView["filters"] = {};
      for (const key of ["stage", "tier", "service", "pm", "owner", "origin"] as const)
        if (q.get(key)) filters[key] = q.get(key)!;
      setViewState((old) => ({ ...old, filters }));
    };
    const connect = () => setOffline(!navigator.onLine);
    read();
    connect();
    window.addEventListener("popstate", read);
    window.addEventListener("online", connect);
    window.addEventListener("offline", connect);
    return () => {
      window.removeEventListener("popstate", read);
      window.removeEventListener("online", connect);
      window.removeEventListener("offline", connect);
    };
  }, [go, firstEmail]);
  const setView = useCallback((next: SavedView) => {
    setViewState(next);
    const u = new URL(location.href);
    for (const key of ["stage", "tier", "service", "pm", "owner", "origin"] as const) {
      const v = next.filters[key];
      if (v) u.searchParams.set(key, v);
      else u.searchParams.delete(key);
    }
    window.history.replaceState(window.history.state, "", u);
  }, []);
  useEffect(() => {
    const timer = window.setInterval(async () => {
      if (document.visibilityState !== "visible" || mutation.current || offline || panel) return;
      const n = requestId.current;
      try {
        const fresh = (await service.send({ op: "workspace" })) as Workspace;
        if (n !== requestId.current || mutation.current) return;
        if (
          co &&
          (fresh.rows.find((r) => r.id === co.row.id)?.version !== co.row.version ||
            w.config.version !== fresh.config.version)
        )
          setStale(true);
        setWorkspace(fresh);
      } catch (e) {
        report(e);
      }
    }, 60000);
    return () => clearInterval(timer);
  }, [service, offline, panel, co, w.config.version, report]);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(""), 5500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    function keyboard(e: KeyboardEvent) {
      if (
        panel ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,[contenteditable=true]"))
      )
        return;
      if (e.key === "/" && !id) {
        const input = main.current?.querySelector<HTMLInputElement>('input[type="search"]');
        if (input) {
          e.preventDefault();
          input.focus();
        }
      }
      if (e.key === "Escape" && id) {
        e.preventDefault();
        go({ page, id: "", tab: "Evidence" }, true);
      }
    }
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [go, id, page, panel]);
  const navigate: Controls["navigate"] = (page, id = "", tab = "Evidence") =>
    go(
      {
        page,
        id: id || (page === "Send" ? (sendQueue(w)[0]?.id ?? "") : ""),
        tab,
      },
      true,
    );
  const open: Controls["open"] = (id, t) =>
    navigate(
      page,
      id,
      t ??
        (page === "Review"
          ? "Sequence"
          : page === "Projects"
            ? "Project"
            : page === "Replies"
              ? "Notes"
              : "Evidence"),
    );
  const show = (v: Panel | null) => {
    setError("");
    setPanel(v);
  };
  async function change(call: () => Promise<unknown>, message: string, after?: (v: unknown) => void) {
    if (mutation.current || offline) return false;
    mutation.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    let recorded = false;
    try {
      const result = (await call()) as { value?: unknown };
      recorded = true;
      await load(current.current.id, true);
      setPanel(null);
      setNotice(message);
      after?.(result?.value);
      return true;
    } catch (e) {
      if (recorded) {
        setPanel(null);
        setStale(true);
        setError("Saved. Reload before making another change.");
      } else report(e);
      return false;
    } finally {
      mutation.current = false;
      setBusy(false);
    }
  }
  const save: Controls["save"] = (cmd: Command, message = "Saved", after) =>
    change(() => service.send(cmd), message, after);
  const upload: Controls["upload"] = (form, message) => change(() => service.upload(form), message);
  const uploadPackets: Controls["uploadPackets"] = (forms, progress) =>
    change(
      async () => {
        let count = 0;
        for (const form of forms) {
          try {
            await service.upload(form);
          } catch (e) {
            const why = e instanceof Error ? e.message : "The upload failed.";
            throw new Error(
              `${count} of ${forms.length} saved. ${why} Reload before retrying the remaining companies.`,
            );
          }
          progress(++count);
        }
      },
      forms.length + " packets checked. Review each sequence and attachment.",
      () => select(new Set()),
    );
  const controls: Controls = {
    w,
    co,
    view,
    setView,
    selected,
    select,
    show,
    panel,
    busy,
    offline,
    error,
    notice,
    stale,
    page,
    tab,
    navigate,
    open,
    service,
    save,
    upload,
    uploadPackets,
    reload,
    setError,
  };
  const replyCount = useMemo(
    () =>
      w.rows.filter((r) => r.respondedAt && !r.handledAt && !r.outOfOffice && r.stage !== "Opted out").length,
    [w],
  );
  const last = w.runs.find((run) => run.mode !== "control"),
    lastOk = w.runs.find((run) => run.mode !== "control" && run.status === "ok");
  const review = w.rows.filter((r) => r.stage === "Review" && r.tier === "A").length;
  const priority = w.rows.filter(
    (r) => r.reviewOrder && r.stage === "Review" && r.tier !== "X" && r.tier !== "Community",
  ).length;
  const toSend = w.rows.filter((r) => ["accept", "ready", "failed"].includes(sendState(r) ?? "")).length;
  const navGroups: { key: Page; label: string; active: Page[]; end?: boolean }[] = [
    { key: "Pipeline", label: "Companies", active: ["Pipeline", "Board"] },
    {
      key: "Review",
      label: review ? `Review (${review})` : priority ? `Review (${priority})` : "Review",
      active: ["Review"],
    },
    { key: "Send", label: toSend ? `Send (${toSend})` : "Send", active: ["Send"] },
    { key: "Replies", label: replyCount ? `Inbox (${replyCount})` : "Inbox", active: ["Replies", "Today"] },
    { key: "Projects", label: "Projects", active: ["Projects"] },
    { key: "Metrics", label: "Admin", active: ["Metrics", "Settings"], end: true },
  ];
  const label = (v: Page) =>
    v === "Pipeline"
      ? "Companies · List"
      : v === "Board"
        ? "Companies · Board"
        : v === "Send" && toSend
          ? `Send (${toSend})`
          : v === "Replies" && replyCount
            ? `Inbox · Replies (${replyCount})`
            : v === "Replies"
              ? "Inbox · Replies"
              : v === "Today"
                ? "Inbox · Today"
                : v === "Review" && review
                  ? `Review (${review})`
                  : v === "Review" && priority
                    ? `Review (${priority})`
                    : v === "Metrics"
                      ? "Admin · Metrics"
                      : v === "Settings"
                        ? "Admin · Settings"
                        : v;
  const failure = last?.status === "failed" ? last.problem || "Sync failed" : null;
  const statusKind =
    w.config.killRequested && !w.config.killConfirmed
      ? "stopping"
      : w.config.frozen
        ? "paused"
        : "active";
  return (
    <DeskContext.Provider value={controls}>
      <div className="ow" data-test-mode={w.test || undefined}>
        <datalist id="ow-time-zones">
          {[
            "America/Detroit",
            "America/New_York",
            "America/Chicago",
            "America/Denver",
            "America/Los_Angeles",
            "America/Phoenix",
            "Europe/London",
          ].map((z) => (
            <option key={z} value={z} />
          ))}
        </datalist>
        <div className="ow-main" ref={main} tabIndex={-1} aria-busy={busy}>
          <div className="ow-statusline">
            <div className="ow-sync-state">
              {w.test && <span className="ow-pill-tag">Synthetic data</span>}
              <span className="ow-sync-label" data-state={statusKind}>
                <span className="ow-status-dot" aria-hidden="true" />
                {statusKind === "stopping"
                  ? "Stop requested · awaiting Apollo"
                  : statusKind === "paused"
                    ? "Paused"
                    : "Active"}
              </span>
              <span className="ow-last-time">
                {lastOk?.finished
                  ? "Synced " + formatDate(lastOk.finished)
                  : w.guard.connection
                    ? "Not synced yet"
                    : "Apollo disconnected"}
              </span>
            </div>
            <div className="ow-actions">
              {w.alerts.length > 0 && (
                <Action kind="quiet" onClick={() => show("alerts")}>
                  Alerts ({w.alerts.length})
                </Action>
              )}
              {(w.actor.role === "admin" || w.alerts.length > 0) && (
                <Action kind="quiet" disabled={busy || offline} onClick={() => show("controls")}>
                  Controls
                </Action>
              )}
            </div>
          </div>
          {failure && (
            <div className="ow-alert" role="alert">
              <strong>Apollo sync failed.</strong> {failure}{" "}
              <button type="button" className="ow-link" onClick={() => navigate("Settings")}>
                View sync history
              </button>
            </div>
          )}
          {!panel && <ErrorBar />}
          <nav
            aria-label="Outreach views"
            className={"ow-nav" + (id && page !== "Send" ? " ow-on-record" : "")}
          >
            <div className="ow-tabs">
              {navGroups.map((g) => (
                <button
                  type="button"
                  key={g.key}
                  className={g.end ? "ow-tab-end" : undefined}
                  aria-current={g.active.includes(page) ? "page" : undefined}
                  onClick={() => navigate(g.key)}
                >
                  {g.label}
                </button>
              ))}
            </div>
            <label className="ow-picker">
              View{" "}
              <Choice
                label="Outreach view"
                options={viewNames.map((v) => [v, label(v)])}
                value={page}
                change={(s) => navigate(s as Page)}
              />
            </label>
          </nav>
          <div role="status" aria-live="polite" className={notice ? "ow-notice" : "ow-visually-hidden"}>
            {notice}
          </div>
          {page === "Send" ? (
            <Send id={id} />
          ) : id ? (
            co ? (
              <Company key={co.row.id + "-" + co.row.version} />
            ) : (
              <p className="ow-loading">
                {error ? "This company could not be loaded." : "Loading the company record…"}
              </p>
            )
          ) : page === "Pipeline" || page === "Review" ? (
            <Pipeline key={page} />
          ) : page === "Board" ? (
            <Board />
          ) : page === "Replies" ? (
            <Replies />
          ) : page === "Today" ? (
            <Today />
          ) : page === "Projects" ? (
            <Projects />
          ) : page === "Metrics" ? (
            <Metrics />
          ) : (
            <Admin />
          )}
          <footer className="ow-foot">
            <span>
              {roleTitle(w)} · {w.actor.name}
            </span>
            <span>Times shown in Eastern unless marked local</span>
          </footer>
          {panel && (
            <>
              <GridDialog />
              <RecordDialog />
              <AdminDialog />
            </>
          )}
        </div>
      </div>
    </DeskContext.Provider>
  );
}
