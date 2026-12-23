"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  OutreachCompany,
  OutreachCounts,
  OutreachListItem,
  OutreachListResult,
  OutreachStage,
} from "@/lib/outreach/fast";
import type { Line } from "@/lib/outreach/policy";
import SendPanel, { SEND_STATES, sendStateLabel } from "./send-panel";

const SERVICE_LABELS: Record<Line, string> = {
  product: "Product & Tech Strategy",
  data: "Data & Analytics",
  automation: "AI & Automation",
  operations: "Operations & Process",
  diligence: "Market & Tech Diligence",
};

const SERVICE_OPTIONS: Array<{ value: Line; label: string }> = (
  Object.entries(SERVICE_LABELS) as Array<[Line, string]>
).map(([value, label]) => ({ value, label }));

const PIPELINE_STAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "all", label: "All companies" },
  { value: "active", label: "In progress" },
  { value: "Review", label: "Review" },
  { value: "Cut", label: "Cut" },
];

const EDITABLE_STAGES: OutreachStage[] = [
  "Review",
  "Cut",
  "Replied",
  "Call booked",
  "Scoped",
  "Won",
  "Lost",
  "Opted out",
];

function stageBadgeClass(stage: OutreachStage) {
  switch (stage) {
    case "Approved":
      return "bg-success-wash text-success border-success/30";
    case "Cut":
    case "Lost":
    case "Opted out":
    case "Bounced":
      return "bg-slate-100 text-slate-600 border-slate-200";
    case "Replied":
    case "Call booked":
    case "Won":
      return "bg-blue-100 text-blue-900 border-blue-200";
    default:
      return "bg-warning-wash text-warning border-warning/30";
  }
}

// A company can appear once per person in the send list.
const itemKey = (x: { id: string; hand: { slot: number } | null }) => `${x.id}:${x.hand?.slot ?? 1}`;

export default function OutreachWorkspace({
  initialList,
  initialCompany,
}: {
  initialList: OutreachListResult;
  initialCompany: OutreachCompany | null;
}) {
  const [view, setView] = useState<"review" | "send" | "pipeline">(initialList.sendCounts ? "send" : "review");
  const [stageFilter, setStageFilter] = useState<string>("all");
  const [sender, setSender] = useState<string>(initialList.sender);
  const [senders, setSenders] = useState(initialList.senders);
  const [sendCounts, setSendCounts] = useState(initialList.sendCounts);
  const [serviceFilter, setServiceFilter] = useState<string>("all");
  const [draftFilter, setDraftFilter] = useState<"all" | "yes" | "no">("all");
  const [searchInput, setSearchInput] = useState<string>("");
  const [query, setQuery] = useState<string>("");
  const [page, setPage] = useState<number>(1);

  const [items, setItems] = useState<OutreachListItem[]>(initialList.items);
  const [counts, setCounts] = useState<OutreachCounts>(initialList.counts);
  const [totalMatching, setTotalMatching] = useState<number>(initialList.totalMatching);
  const [loadingList, setLoadingList] = useState<boolean>(false);

  const [selectedId, setSelectedId] = useState<string>(initialCompany ? itemKey(initialCompany) : "");
  const [company, setCompany] = useState<OutreachCompany | null>(initialCompany);
  const [loadingCompany, setLoadingCompany] = useState<boolean>(false);
  const [mobileDetailOpen, setMobileDetailOpen] = useState<boolean>(false);

  // Editable draft state for currently open company
  const [personalLine, setPersonalLine] = useState<string>(initialCompany?.personalLine ?? "");
  const [projectIdea, setProjectIdea] = useState<string>(initialCompany?.projectIdea ?? "");
  const [service, setService] = useState<Line | "">(initialCompany?.service ?? "");
  const [cutReason, setCutReason] = useState<string>(initialCompany?.reason ?? "");
  const [showCutBox, setShowCutBox] = useState<boolean>(false);
  const [emailTab, setEmailTab] = useState<number>(1);

  const [saving, setSaving] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [notice, setNotice] = useState<string>("");
  const [copiedStep, setCopiedStep] = useState<number | null>(null);

  const isFirstRender = useRef(true);

  const hydrateEditor = useCallback((next: OutreachCompany | null) => {
    setCompany(next);
    setPersonalLine(next?.personalLine ?? "");
    setProjectIdea(next?.projectIdea ?? "");
    setService(next?.service ?? "");
    setCutReason(next?.reason ?? "");
    setShowCutBox(false);
    setEmailTab(1);
    setError("");
  }, []);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(searchInput.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchList = useCallback(
    async (opts?: {
      view?: "review" | "send" | "pipeline";
      stage?: string;
      service?: string;
      draft?: "all" | "yes" | "no";
      q?: string;
      page?: number;
    }) => {
      const nextView = opts?.view ?? view;
      const nextStage = opts?.stage ?? stageFilter;
      const nextService = opts?.service ?? serviceFilter;
      const nextDraft = opts?.draft ?? draftFilter;
      const nextQ = opts?.q ?? query;
      const nextPage = opts?.page ?? page;

      setLoadingList(true);
      setError("");
      try {
        const params = new URLSearchParams({
          view: nextView,
          stage: nextView === "review" ? "Review" : nextStage,
          service: nextService,
          draft: nextDraft,
          sender,
          q: nextQ,
          page: String(nextPage),
          limit: "50",
        });
        const res = await fetch(`/api/member/outreach?${params.toString()}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Failed to load companies.");
        setItems(data.items);
        setCounts(data.counts);
        setTotalMatching(data.totalMatching);
        setSenders(data.senders);
        if (data.sendCounts) setSendCounts(data.sendCounts);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load companies.");
      } finally {
        setLoadingList(false);
      }
    },
    [view, stageFilter, serviceFilter, draftFilter, sender, query, page],
  );

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    void fetchList();
  }, [fetchList]);

  const openCompany = useCallback(
    async (item: { id: string; hand: { slot: number } | null }, openOnMobile = true) => {
      setSelectedId(itemKey(item));
      if (openOnMobile) setMobileDetailOpen(true);
      setLoadingCompany(true);
      setError("");
      setNotice("");
      try {
        const res = await fetch(`/api/member/outreach?id=${encodeURIComponent(item.id)}&slot=${item.hand?.slot ?? 1}`, {
          cache: "no-store",
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Failed to load company.");
        hydrateEditor(data.company);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to load company.");
      } finally {
        setLoadingCompany(false);
      }
    },
    [hydrateEditor],
  );

  const savePatch = useCallback(
    async (
      patch: {
        stage?: OutreachStage;
        service?: Line | null;
        personalLine?: string;
        projectIdea?: string;
        reason?: string;
      },
      successMessage: string,
      advanceNext = false,
    ) => {
      if (!company) return;
      setSaving(true);
      setError("");
      setNotice("");
      try {
        const res = await fetch("/api/member/outreach", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            id: company.id,
            slot: company.hand?.slot ?? 1,
            version: company.version,
            ...patch,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not save changes.");
        const updated: OutreachCompany = data.company;
        setCounts(data.counts);

        // Update or remove item from current list cleanly
        const currentIndex = items.findIndex((i) => itemKey(i) === itemKey(updated));
        const staysInView =
          view === "review"
            ? updated.stage === "Review"
            : view === "send"
              ? updated.stage !== "Cut"
            : stageFilter === "all" ||
              (stageFilter === "active"
                ? !["Review", "Approved", "Cut"].includes(updated.stage)
                : updated.stage === stageFilter);

        let nextItems: OutreachListItem[];
        if (!staysInView) {
          nextItems = items.filter((i) => i.id !== updated.id);
          setTotalMatching((t) => Math.max(0, t - 1));
        } else {
          nextItems = items.map((i) =>
            i.id === updated.id
              ? {
                  ...i,
                  stage: updated.stage,
                  version: updated.version,
                  reason: updated.reason,
                  service: updated.service,
                  personalLine: updated.personalLine,
                  hasDraft: updated.personalLine.trim().length > 0,
                  updatedAt: updated.updatedAt,
                }
              : i,
          );
        }
        setItems(nextItems);

        if (advanceNext && !staysInView) {
          const nextCandidate = nextItems[currentIndex] ?? nextItems[currentIndex - 1] ?? null;
          if (nextCandidate) {
            setNotice(successMessage);
            void openCompany(nextCandidate, false);
            return;
          }
          hydrateEditor(null);
          setSelectedId("");
          setMobileDetailOpen(false);
          setNotice(successMessage);
          return;
        }

        hydrateEditor(updated);
        setNotice(successMessage);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save changes.");
      } finally {
        setSaving(false);
      }
    },
    [company, items, view, stageFilter, hydrateEditor, openCompany],
  );

  const sendCommand = useCallback(
    async (op: object, message: string) => {
      if (!company?.hand) return;
      setSaving(true);
      setError("");
      setNotice("");
      try {
        const res = await fetch("/api/member/outreach", {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            id: company.id,
            slot: company.hand.slot,
            version: company.hand.version,
            ...op,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? "Could not save changes.");
        await fetchList();
        hydrateEditor(data.company);
        setNotice(message);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Could not save changes.");
      } finally {
        setSaving(false);
      }
    },
    [company, fetchList, hydrateEditor],
  );

  const openNextInList = useCallback(() => {
    if (!items.length) return;
    const idx = items.findIndex((i) => itemKey(i) === selectedId);
    const next = items[idx + 1] ?? items[0];
    if (next && itemKey(next) !== selectedId) {
      void openCompany(next, false);
    }
  }, [items, selectedId, openCompany]);

  const copyEmail = useCallback(async (step: number, subject: string, body: string) => {
    const text = subject ? `Subject: ${subject}\n\n${body}` : body;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedStep(step);
      setTimeout(() => setCopiedStep(null), 1800);
    } catch {
      setError("Could not copy to clipboard.");
    }
  }, []);

  const totalPages = Math.max(1, Math.ceil(totalMatching / 50));
  const activeEmail = company?.emails.find((e) => e.step === emailTab) ?? company?.emails[0];

  const isDirty =
    company !== null &&
    (personalLine !== company.personalLine ||
      projectIdea !== company.projectIdea ||
      (service || null) !== company.service);

  return (
    <div className="flex flex-col gap-4">
      {/* Top 2-view switcher + counts */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setView("send");
              setStageFilter("all");
              setPage(1);
              setMobileDetailOpen(false);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              view === "send" ? "bg-mecg-navy text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Emails to send
          </button>
          <button
            type="button"
            onClick={() => {
              setView("review");
              setPage(1);
              setMobileDetailOpen(false);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              view === "review"
                ? "bg-mecg-navy text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            Review Queue ({counts.review})
          </button>
          <button
            type="button"
            onClick={() => {
              setView("pipeline");
              setStageFilter("all");
              setPage(1);
              setMobileDetailOpen(false);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-semibold transition ${
              view === "pipeline"
                ? "bg-mecg-navy text-white"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            All companies
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-slate-600">
          <span className="rounded-full bg-slate-100 px-3 py-1">
            {counts.reviewDrafted} drafted
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1">{counts.cut} cut</span>
          <span className="rounded-full bg-slate-100 px-3 py-1">{counts.total} total</span>
        </div>
      </div>

      {/* Filters bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
        <input
          type="search"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search company, domain, or sector..."
          className="min-w-[200px] flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-mecg-blue focus:outline-none"
        />

        {view === "send" && (
          <>
            <select
              value={sender}
              onChange={(e) => {
                setSender(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by sender"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">All senders</option>
              {senders.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={stageFilter}
              onChange={(e) => {
                setStageFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by send status"
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            >
              <option value="all">Any status</option>
              {SEND_STATES.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label} ({sendCounts?.[o.value] ?? 0})
                </option>
              ))}
            </select>
          </>
        )}
        {view === "pipeline" && (
          <select
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by stage"
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
          >
            {PIPELINE_STAGE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        )}

        <select
          value={serviceFilter}
          onChange={(e) => {
            setServiceFilter(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by service"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">All services</option>
          {SERVICE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        {view !== "send" && (
        <select
          value={draftFilter}
          onChange={(e) => {
            setDraftFilter(e.target.value as "all" | "yes" | "no");
            setPage(1);
          }}
          aria-label="Filter by draft status"
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
        >
          <option value="all">Drafts: All</option>
          <option value="yes">Has draft</option>
          <option value="no">Needs draft</option>
        </select>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-danger/30 bg-danger-wash px-4 py-3 text-sm text-danger"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-xl border border-success/30 bg-success-wash px-4 py-3 text-sm text-success"
        >
          {notice}
        </div>
      )}

      {/* Main split workspace: List + Company Detail/Editor */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* Left pane: Company list */}
        <section
          className={`flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white ${
            mobileDetailOpen ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 text-xs font-medium text-slate-600">
            <span>
              {loadingList
                ? "Loading..."
                : `${totalMatching} ${totalMatching === 1 ? "company" : "companies"}`}
            </span>
            <span>
              Page {page} / {totalPages}
            </span>
          </div>

          <div className="max-h-[70vh] divide-y divide-slate-100 overflow-y-auto">
            {items.length === 0 && !loadingList ? (
              <div className="p-6 text-center text-sm text-slate-500">
                No companies match these filters.
              </div>
            ) : (
              items.map((item) => {
                const active = itemKey(item) === selectedId;
                return (
                  <button
                    key={itemKey(item)}
                    type="button"
                    onClick={() => void openCompany(item, true)}
                    className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition ${
                      active ? "bg-blue-50/80" : "hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-semibold text-slate-900">{item.name}</span>
                      <span
                        className={`shrink-0 rounded-full border px-2 py-0.5 text-xs font-medium ${stageBadgeClass(
                          item.stage,
                        )}`}
                      >
                        {view === "send" && item.hand ? sendStateLabel(item.hand.state) : item.stage}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{view === "send" ? item.contactName || "No contact yet" : item.domain}</span>
                      {view === "send" && item.hand?.mayBounce && item.hand.state !== "done" && (
                        <span className="rounded bg-warning-wash px-2 py-0.5 font-semibold text-warning">
                          May bounce
                        </span>
                      )}
                      {view === "send" && item.hand?.next && (
                        <span>
                          Email {item.hand.next.step} due {item.hand.next.day}
                        </span>
                      )}
                      {item.service && (
                        <>
                          <span>·</span>
                          <span className="capitalize text-slate-700">{item.service}</span>
                        </>
                      )}
                      {item.michigan && (
                        <span className="rounded bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-900">
                          MI
                        </span>
                      )}
                      {view === "send" ? null : item.hasDraft ? (
                        <span className="rounded bg-success-wash px-2 py-0.5 text-xs font-semibold text-success">
                          Draft ready
                        </span>
                      ) : (
                        <span className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-500">
                          No draft
                        </span>
                      )}
                    </div>
                    {item.personalLine && (
                      <p className="line-clamp-2 text-xs text-slate-600">{item.personalLine}</p>
                    )}
                  </button>
                );
              })
            )}
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-3 py-2 text-xs">
              <button
                type="button"
                disabled={page <= 1 || loadingList}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loadingList}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="rounded-lg border border-slate-300 px-3 py-2 font-medium text-slate-700 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </section>

        {/* Right pane: Selected company detail + 3-email editor */}
        <section
          className={`flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6 ${
            mobileDetailOpen ? "flex" : "hidden lg:flex"
          }`}
        >
          <button
            type="button"
            onClick={() => setMobileDetailOpen(false)}
            className="self-start text-xs font-semibold text-mecg-blue lg:hidden"
          >
            ← Back to list
          </button>

          {loadingCompany ? (
            <div className="py-12 text-center text-sm text-slate-500">Loading company...</div>
          ) : !company ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Select a company from the list to review its fit and 3-email sequence.
            </div>
          ) : (
            <>
              {/* Company header + fast Approve / Cut / Stage bar */}
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-mecg-navy">{company.name}</h2>
                    {(!company.hand || company.stage !== "Review") && (
                    <span
                      className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${stageBadgeClass(
                        company.stage,
                      )}`}
                    >
                      {company.stage}
                    </span>
                    )}
                    {company.michigan && (
                      <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-900">
                        Michigan
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <a
                      href={`https://${company.domain}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-mecg-blue underline"
                    >
                      {company.domain}
                    </a>
                    {company.sector && (
                      <>
                        <span>·</span>
                        <span>{company.sector}</span>
                      </>
                    )}
                    {company.staff && (
                      <>
                        <span>·</span>
                        <span>{company.staff.toLocaleString()} staff</span>
                      </>
                    )}
                    <span>·</span>
                    <span className="font-mono text-xs text-slate-400">{company.id}</span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {company.stage !== "Cut" ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setShowCutBox((s) => !s)}
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Cut
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() =>
                        void savePatch(
                          { stage: "Review", reason: "" },
                          `Moved ${company.name} back to Review.`,
                        )
                      }
                      className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      Restore to Review
                    </button>
                  )}

                  {view === "pipeline" && (
                    <select
                      value={company.stage}
                      disabled={saving}
                      onChange={(e) =>
                        void savePatch(
                          { stage: e.target.value as OutreachStage },
                          `Moved ${company.name} to ${e.target.value}.`,
                        )
                      }
                      aria-label="Change stage"
                      className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
                    >
                      {EDITABLE_STAGES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  )}

                  <button
                    type="button"
                    onClick={openNextInList}
                    className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Next →
                  </button>
                </div>
              </div>

              {/* Inline cut reason prompt */}
              {showCutBox && (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <input
                    type="text"
                    value={cutReason}
                    onChange={(e) => setCutReason(e.target.value)}
                    placeholder="Short reason for cutting (e.g. too small, consulting firm, not a fit)"
                    className="min-w-[220px] flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() =>
                      void savePatch(
                        { stage: "Cut", reason: cutReason || "Cut during board review" },
                        `Cut ${company.name}.`,
                        view === "review",
                      )
                    }
                    className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    Confirm Cut
                  </button>
                </div>
              )}

              {company.warnings.length > 0 && (
                <div className="rounded-xl border border-warning/30 bg-warning-wash p-3 text-xs text-warning">
                  <strong className="font-semibold">Rule check warnings:</strong>
                  <ul className="mt-1 list-disc pl-4">
                    {company.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {company.hand && (
                <SendPanel
                  key={`${itemKey(company)}-${company.hand.version}`}
                  company={company}
                  saving={saving}
                  unsaved={isDirty}
                  onCommand={(op, message) => void sendCommand(op, message)}
                />
              )}

              {/* Contact & Fit summary */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs">
                  <div className="font-semibold uppercase tracking-wide text-slate-500">
                    Fit & Service
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <select
                      value={service}
                      onChange={(e) => setService(e.target.value as Line | "")}
                      aria-label="Service line"
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900"
                    >
                      <option value="">Unclassified</option>
                      {SERVICE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {company.fitReason && (
                    <p className="mt-2 text-slate-700">{company.fitReason}</p>
                  )}
                  {company.reason && (
                    <p className="mt-1 text-slate-600">
                      <strong>Note:</strong> {company.reason}
                    </p>
                  )}
                </div>

                <div
                  hidden={Boolean(company.hand)}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 text-xs"
                >
                  <div className="font-semibold uppercase tracking-wide text-slate-500">
                    Contact
                  </div>
                  {company.contact ? (
                    <div className="mt-2 space-y-1 text-slate-800">
                      <div className="font-semibold">{company.contact.name}</div>
                      {company.contact.title && <div>{company.contact.title}</div>}
                      {company.contact.email && (
                        <div className="font-mono text-xs text-mecg-blue">
                          {company.contact.email}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="mt-2 text-slate-500">No contact enriched yet.</p>
                  )}
                </div>
              </div>

              {/* Editable Opening Line + Call-prep Project Idea */}
              <div className="space-y-3 rounded-xl border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="outreach-personal-line"
                    className="text-xs font-semibold uppercase tracking-wide text-slate-600"
                  >
                    Research note (internal only, not sent in the email)
                  </label>
                  <button
                    type="button"
                    disabled={saving || !isDirty}
                    onClick={() =>
                      void savePatch(
                        {
                          personalLine,
                          projectIdea,
                          service: (service || null) as Line | null,
                        },
                        "Saved draft.",
                      )
                    }
                    className="rounded-lg bg-mecg-navy px-3 py-2 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-40"
                  >
                    {saving ? "Saving..." : "Save Draft"}
                  </button>
                </div>
                <textarea
                  id="outreach-personal-line"
                  rows={2}
                  value={personalLine}
                  onChange={(e) => setPersonalLine(e.target.value)}
                  placeholder="One concrete, plain fact from their site..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-mecg-blue focus:outline-none"
                />

                <div>
                  <label
                    htmlFor="outreach-project-idea"
                    className="text-xs font-semibold uppercase tracking-wide text-slate-600"
                  >
                    Call-Prep Project Idea (internal only — not sent in email)
                  </label>
                  <input
                    id="outreach-project-idea"
                    type="text"
                    value={projectIdea}
                    onChange={(e) => setProjectIdea(e.target.value)}
                    placeholder="Concrete <=12-week technical example for discovery call..."
                    className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-mecg-blue focus:outline-none"
                  />
                </div>
              </div>

              {/* 3-Email Sequence Preview */}
              <div className="rounded-xl border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
                  <div className="flex items-center gap-2">
                    {[1, 2, 3].map((step) => (
                      <button
                        key={step}
                        type="button"
                        onClick={() => setEmailTab(step)}
                        className={`rounded-lg px-3 py-1 text-xs font-semibold transition ${
                          emailTab === step
                            ? "bg-mecg-navy text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        Email {step}
                      </button>
                    ))}
                  </div>
                  {activeEmail && (
                    <button
                      type="button"
                      onClick={() =>
                        void copyEmail(activeEmail.step, activeEmail.subject, activeEmail.body)
                      }
                      className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      {copiedStep === activeEmail.step ? "Copied!" : "Copy email"}
                    </button>
                  )}
                </div>

                {activeEmail && (
                  <div className="space-y-2 p-4 text-sm">
                    {activeEmail.subject && (
                      <div className="border-b border-slate-100 pb-2 text-xs text-slate-600">
                        <strong>Subject:</strong> {activeEmail.subject}
                      </div>
                    )}
                    <pre className="whitespace-pre-wrap font-sans leading-relaxed text-slate-800">
                      {activeEmail.body}
                    </pre>
                  </div>
                )}
              </div>

              {/* Source Quotes */}
              {company.sources.length > 0 && (
                <details className="rounded-xl border border-slate-200 bg-slate-50/60 p-4 text-xs">
                  <summary className="cursor-pointer font-semibold text-slate-700">
                    Source Quotes ({company.sources.length})
                  </summary>
                  <div className="mt-3 space-y-3">
                    {company.sources.map((src, i) => (
                      <div
                        key={`${src.label}-${i}`}
                        className="rounded-lg border border-slate-200 bg-white p-3"
                      >
                        <div className="flex items-center justify-between gap-2 font-semibold text-slate-700">
                          <span>{src.label}</span>
                          {src.date && <span className="text-slate-400">{src.date}</span>}
                        </div>
                        {src.quote && (
                          <blockquote className="mt-1 border-l-2 border-slate-300 pl-2 text-slate-700">
                            “{src.quote}”
                          </blockquote>
                        )}
                        {src.url && (
                          <a
                            href={src.url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-1 block truncate text-mecg-blue underline"
                          >
                            {src.url}
                          </a>
                        )}
                      </div>
                    ))}
                  </div>
                </details>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
