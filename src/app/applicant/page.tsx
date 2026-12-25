import type { Metadata } from "next";
import Link from "@/components/workspace-link";
import { redirect } from "next/navigation";
import { destinationForUser, requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import PortalShell from "@/components/portal-shell";
import LogoutButton from "@/components/logout-button";
import { OfferButtons, SurveyForm, WithdrawButton } from "./actions";
import ApplicantStatusRefresh from "./status-refresh";
import StatusAnnouncer from "./status-announcer";
import HeadshotUpload from "./headshot-upload";
import ResumeReplace from "./resume-replace";
import { formatEasternDateTime, parseDatabaseDateTime } from "@/lib/date-time";
import { decisionOutcomeLabel } from "@/lib/labels";
import ApplicantOnboarding from "./onboarding";
import { ONBOARDING_LABELS, onboardingRpc, parseApplicantOnboarding } from "./onboarding-data";
import ScheduleView from "./schedule-view";
import { applicationEditAccess, editableApplicationNextAction, editableApplicationStatus } from "./application-status";
import { confirmedBooking, readSchedule, recruitmentDates, submissionReceipt } from "./portal-data";
import { scheduleNextAction, type NextAction } from "./next-action";

export const metadata: Metadata = { title: "Applicant portal" };

const STAGE_LABELS = ["Submitted", "In review", "Final review", "Decision"] as const;
const IN_REVIEW_STATUSES = new Set(["ELIGIBLE", "INVITED", "GROUP_CASE", "IN_PROCESS"]);

function pipelineStage(displayStatus: string, released: boolean) {
  if (released) return 3;
  if (displayStatus === "FINAL_REVIEW") return 2;
  if (IN_REVIEW_STATUSES.has(displayStatus)) return 1;
  return 0; // Submitted applications; editable states do not render this stepper.
}

function applicationHeadline(application: { display_status: string; released_outcome: string | null; offer_response?: string | null }) {
  const editable = editableApplicationStatus(application);
  if (editable) return editable.headline;
  if (application.display_status === "WITHDRAWN" && !application.released_outcome) return "Application withdrawn";
  if (application.released_outcome === "OFFER" && application.offer_response === "ACCEPTED") return "Welcome to MECG.";
  if (application.released_outcome === "OFFER" && application.offer_response === "DECLINED") return "Thank you for considering MECG.";
  if (application.released_outcome === "OFFER") return "You have an offer to join MECG.";
  if (application.released_outcome === "WAITLIST") return "You're on the waitlist.";
  if (application.released_outcome === "REJECT") return "We won't be extending an offer this cycle.";
  if (application.released_outcome) return decisionOutcomeLabel(application.released_outcome);
  if (application.display_status === "SUBMITTED") return "Application submitted";
  if (application.display_status === "FINAL_REVIEW") return "Application in final review";
  if (IN_REVIEW_STATUSES.has(application.display_status)) return "Application in review";
  return "Your application";
}

function NextActionCard({ action }: { action: NextAction }) {
  return (
    <section className="applicant-next-action" data-has-action={Boolean(action.href && action.label)} aria-labelledby="next-action-heading">
      <p className="applicant-next-eyebrow">{action.eyebrow}</p>
      <h2 id="next-action-heading">{action.title}</h2>
      <p className="applicant-next-detail">{action.detail}</p>
      {action.href && action.label && (
        <Link href={action.href} className="button-primary mt-4 inline-flex text-sm">
          {action.label}
        </Link>
      )}
    </section>
  );
}

function StatusStepper({ stage, dark = false }: { stage: number; dark?: boolean }) {
  return (
    <ol className="applicant-progress" data-dark={dark || undefined} aria-label="Application progress">
      {STAGE_LABELS.map((label, index) => {
        const state = index < stage ? "done" : index === stage ? "current" : "upcoming";
        return (
          <li key={label} data-state={state} aria-current={state === "current" ? "step" : undefined}>
            <span aria-hidden="true">{state === "done" ? "✓" : index + 1}</span>
            <span>{label}{state === "current" && <span className="sr-only"> · Current</span>}</span>
          </li>
        );
      })}
    </ol>
  );
}

function OutcomeCard({ outcome }: { outcome: string }) {
  if (outcome === "OFFER") {
    return (
      <div className="applicant-offer mt-1">
        <p className="text-sm text-mecg-orange-ink">Decision released</p>
        <h2 className="mt-2 text-2xl font-semibold">You have an offer to join MECG.</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">The Board reviewed your full file and would like to bring you into the group. Accept below to lock in your spot, or decline if it&rsquo;s not the right fit right now.</p>
      </div>
    );
  }
  if (outcome === "WAITLIST") {
    return (
      <div className="mt-1 rounded-xl bg-mecg-blue/10 p-4 inset-ring inset-ring-mecg-blue/20">
        <p className="text-sm text-mecg-blue">Waitlisted</p>
        <h2 className="mt-2 text-xl font-semibold">You&rsquo;re on the waitlist.</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">We don&rsquo;t have a spot to offer right now, but your file stays active. If room opens up in this cohort, we&rsquo;ll come back to it, no action needed from you. Anything that changes will show up here first.</p>
      </div>
    );
  }
  if (outcome === "REJECT") {
    return (
      <div className="mt-1 rounded-xl bg-wash p-4 inset-ring inset-ring-line">
        <p className="text-sm text-muted">Decision released</p>
        <h2 className="mt-2 text-xl font-semibold">We won&rsquo;t be extending an offer this cycle.</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">Thank you for the time you put into your application. There is nothing further you need to submit for this cycle. You are welcome to apply again in a future cycle.</p>
      </div>
    );
  }
  return (
    <div className="mt-1">
      <p className="text-sm text-muted">Decision released</p>
      <h2 className="mt-2 text-xl font-semibold">{decisionOutcomeLabel(outcome)}</h2>
    </div>
  );
}

export default async function ApplicantDashboard({ searchParams }: { searchParams: Promise<{ submitted?: string; action?: string; slot?: string }> }) {
  const { submitted, action, slot } = await searchParams;
  const user = await requireUser();
  const supabase = await createClient();
  // The routing check and this page both need the intake. A Supabase query sends
  // again on every await, so start it once as a real promise and share that.
  const intakeRead = Promise.resolve(supabase.rpc("intake_schema"));
  // Every read here returns only the caller's own rows or public dates, so it
  // can run beside the routing check. Nothing is used until that check passes.
  const [destination, dashboard, schedule, intake, deadlinesResult, recruitment, onboardingResult, intakeResult] = await Promise.all([
    destinationForUser(supabase, user.id, intakeRead),
    supabase.rpc("applicant_dashboard"),
    supabase.rpc("applicant_schedule"),
    supabase.rpc("can_start_application"),
    supabase.rpc("my_offer_deadlines"),
    supabase.rpc("public_recruitment"),
    onboardingRpc<unknown>(supabase, "my_member_onboarding"),
    intakeRead,
  ]);
  // /apply is allowed through. A past applicant with a newly open cycle is now
  // routed there on login, but must still be able to open their own history.
  // This stays ahead of the dashboard checks: staff have no dashboard rows.
  if (destination !== "/applicant" && destination !== "/apply") redirect(destination);
  if (dashboard.error) throw dashboard.error;
  const dashboardApplications = dashboard.data;
  if (!dashboardApplications?.length) redirect("/apply");
  const heroApplication = dashboardApplications[0];
  const heroEditable = editableApplicationStatus(heroApplication);
  const needsReceipt = !heroEditable && heroApplication.display_status !== "WITHDRAWN";
  const editableIds = dashboardApplications.filter((item) => editableApplicationStatus(item)).map((item) => item.application_id);
  // Scope every follow-up lookup to the authenticated dashboard, never to a URL.
  const [messagesResult, receiptResult, ownedResult] = await Promise.all([
    supabase.from("messages").select("id,kind,subject,created_at,application_id")
      .in("application_id", dashboardApplications.map((item) => item.application_id))
      .order("created_at", { ascending: false }),
    needsReceipt ? supabase.from("applications").select("id,status,submitted_at")
      .eq("id", heroApplication.application_id).maybeSingle() : null,
    editableIds.length ? supabase.from("applications").select("id,cycle_id,status").in("id", editableIds) : null,
  ]);
  const editableIntake = intakeResult.error ? null : intakeResult.data;
  const ownedEditableApplications = ownedResult?.error ? null : ownedResult?.data;
  const receipt = !receiptResult?.error && needsReceipt
    ? submissionReceipt(receiptResult?.data, heroApplication.application_id) : null;
  const submissionConfirmed = Boolean(receipt && submitted === receipt.id);
  const canStartApplication = !intake.error && intake.data;
  const now = new Date().getTime();
  const scheduleState = readSchedule(schedule.data, Boolean(schedule.error));
  const bookingNotice = confirmedBooking(scheduleState, action, slot, now);
  const timeline = recruitment.error ? [] : recruitmentDates(recruitment.data);
  for (const [resource, problem] of [
    ["applicant schedule", scheduleState.kind === "unavailable"],
    ["applicant editing access", editableIds.length && intakeResult.error], ["applicant application identity", ownedResult?.error],
    ["member onboarding", onboardingResult.error], ["applicant message", messagesResult.error],
    ["applicant receipt", needsReceipt && !receipt], ["offer deadline", deadlinesResult.error],
    ["recruitment schedule", recruitment.error], ["current application availability", intake.error],
  ] as const) if (problem) console.error(`${resource} lookup failed`);
  const deadlineData: unknown = deadlinesResult.data;
  const deadlines: Record<string, string | null> = {};
  let deadlinesAvailable = !deadlinesResult.error && !!deadlineData && typeof deadlineData === "object" && !Array.isArray(deadlineData);
  if (deadlinesAvailable && deadlineData && typeof deadlineData === "object") {
    for (const [applicationId, value] of Object.entries(deadlineData)) {
      if (value === null || (typeof value === "string" && parseDatabaseDateTime(value))) deadlines[applicationId] = value;
      else deadlinesAvailable = false;
    }
  }
  // The RPC deliberately omits applications whose offer_expires_at is null.
  // A missing key in a successful valid map means no deadline; a bad map is unknown.
  const messagesByApplication = new Map<string, Array<{ id: string; kind: string; subject: string; created_at: string }>>();
  for (const message of messagesResult.data ?? []) {
    if (!message.application_id) continue;
    const existing = messagesByApplication.get(message.application_id) ?? [];
    existing.push(message);
    messagesByApplication.set(message.application_id, existing);
  }
  const releasedSurveyApplication = dashboardApplications.find((application) => application.released_outcome);
  const onboardingItems = parseApplicantOnboarding(onboardingResult.error ? null : onboardingResult.data).filter((item) => item.applicationId === heroApplication.application_id);
  const onboardingRemaining = onboardingItems.filter((item) => !item.completedAt).length;
  const applicantOnboardingRemaining = onboardingItems.filter((item) => !item.completedAt && ONBOARDING_LABELS[item.key]?.selfCompletable).length;
  const heroEditAccess = applicationEditAccess({ applicationId: heroApplication.application_id, intake: editableIntake, ownedApplications: ownedEditableApplications });
  const offerDeadline = deadlines[heroApplication.application_id];
  const offerExpired = offerDeadline ? new Date(offerDeadline).getTime() <= now : false;
  let nextAction: NextAction;
  if (heroApplication.released_outcome === "OFFER" && !heroApplication.offer_response && !deadlinesAvailable) {
    nextAction = {
      eyebrow: "Offer deadline unavailable",
      title: "Check your offer response window",
      detail: "We could not verify your deadline. Retry below or contact the Board before relying on the response window.",
      href: "#current-application", label: "View retry options",
    };
  } else if (heroApplication.released_outcome === "OFFER" && !heroApplication.offer_response && !offerExpired) {
    nextAction = {
      eyebrow: "Decision ready",
      title: "Respond to your offer",
      detail: offerDeadline ? `Choose by ${formatEasternDateTime(offerDeadline, "full")}.` : "Review the offer and record your response.",
      href: "#current-application",
      label: "Review offer",
    };
  } else if (heroApplication.released_outcome === "OFFER" && !heroApplication.offer_response && offerExpired) {
    nextAction = {
      eyebrow: "Response window closed",
      title: "Your offer deadline has passed",
      detail: "Contact the Board if you still want to join MECG.",
      href: "mailto:mecg-board@umich.edu",
      label: "Contact the Board",
    };
  } else if (heroApplication.offer_response === "ACCEPTED" && onboardingResult.error) {
    nextAction = {
      eyebrow: "Acceptance recorded",
      title: "Onboarding steps unavailable",
      detail: "We couldn’t load your checklist. Reload this page or contact the Board before assuming you’re finished.",
      href: "mailto:mecg-board@umich.edu", label: "Contact the Board",
    };
  } else if (heroApplication.offer_response === "ACCEPTED" && onboardingRemaining > 0) {
    nextAction = {
      eyebrow: "Member onboarding",
      title: applicantOnboardingRemaining > 0
        ? `${applicantOnboardingRemaining} ${applicantOnboardingRemaining === 1 ? "step" : "steps"} for you to complete`
        : "Your steps are complete",
      detail: applicantOnboardingRemaining > 0
        ? "Review your contact and profile details below. Board-owned steps are listed separately."
        : "MECG is completing the remaining onboarding steps. You can check their progress below.",
      href: "#member-onboarding",
      label: "Continue onboarding",
    };
  } else if (heroEditable && (heroEditAccess === "available" || canStartApplication !== true)) {
    nextAction = editableApplicationNextAction(heroEditable, heroEditAccess);
  } else if (canStartApplication === true) {
    nextAction = {
      eyebrow: "Next action",
      title: "Start this cycle's application",
      detail: "Applications are open and your earlier applications will stay available here.",
      href: "/apply",
      label: "Start application",
    };
  } else if (heroApplication.display_status === "WITHDRAWN" && !heroApplication.released_outcome) {
    nextAction = {
      eyebrow: "Application closed",
      title: "Withdrawal recorded",
      detail: "You don’t need to submit anything else for this cycle.",
    };
  } else if (heroApplication.released_outcome) {
    nextAction = {
      eyebrow: "No action needed",
      title: heroApplication.offer_response === "ACCEPTED"
        ? "Your acceptance is recorded"
        : heroApplication.offer_response === "DECLINED"
          ? "Your response is recorded"
          : "Your decision is complete",
      detail: heroApplication.offer_response === "ACCEPTED"
        ? "The Board will follow up with onboarding details. Any update will also appear here."
        : "There is nothing else you need to submit for this cycle.",
    };
  } else {
    nextAction = scheduleNextAction({ schedule: scheduleState, now });
  }

  return (
    <PortalShell
      eyebrow={heroApplication.cycle_name}
      title={applicationHeadline(heroApplication)}
      description={heroApplication.applicant_name}
      workspace
      headerAction={<LogoutButton />}
      heroPhoto={heroApplication.released_outcome === "OFFER" && heroApplication.offer_response !== "DECLINED" ? { src: "/mecg/formal-group-2026.jpeg", alt: "MECG members together at the 2026 club formal" } : undefined}
      heroExtra={heroEditable
        ? <p className="applicant-hero-flag">{heroEditable.label}</p>
        : heroApplication.display_status === "WITHDRAWN" && !heroApplication.released_outcome
          ? undefined
          : <StatusStepper stage={pipelineStage(heroApplication.display_status, Boolean(heroApplication.released_outcome))} dark />}
    >
      <div className="applicant-dashboard-layout">
        <StatusAnnouncer status={applicationHeadline(heroApplication)} />
        <div className="applicant-main">
        {submissionConfirmed && (
          <section role="status" className="applicant-submitted">
            <h2>Application received</h2>
            <p className="mt-2 text-sm leading-6">Your written packet omits profile identifiers. Assigned reviewers may view your original resume, which can identify you. Released updates will appear on this page.</p>
          </section>
        )}
        {bookingNotice && <p role="status" className="applicant-booking-notice">{bookingNotice}</p>}
        <NextActionCard action={nextAction} />
        {onboardingItems.length > 0 && <ApplicantOnboarding items={onboardingItems} />}
        {dashboardApplications.map((application) => {
          const responses = Array.isArray(application.responses) ? application.responses as { key: string; prompt?: string; answer?: string }[] : [];
          const editable = editableApplicationStatus(application);
          const editAccess = applicationEditAccess({ applicationId: application.application_id, intake: editableIntake, ownedApplications: ownedEditableApplications });
          const withdrawn = application.display_status === "WITHDRAWN" && !application.released_outcome;
          const deadline = deadlines[application.application_id];
          const expired = Boolean(deadline && Date.parse(deadline) <= now);
          const isCurrentApplication = application.application_id === heroApplication.application_id;
          return (
            <details id={isCurrentApplication ? "current-application" : undefined} key={application.application_id} open={isCurrentApplication} className="applicant-application scroll-mt-6">
              <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 marker:content-none">
                <span>
                  <span className="applicant-card-title">{isCurrentApplication ? receipt ? "Submission details" : "Your application" : "Earlier application"}</span>
                  <span className="mt-1 block text-sm text-muted">{application.cycle_name}{editable ? ` · ${editable.label}` : ""}</span>
                </span>
                <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" className="disclosure-chevron shrink-0 text-mecg-blue" aria-hidden="true">
                  <path d="M5 8l5 5 5-5" />
                </svg>
              </summary>
              <div className="disclosure-panel">
              {isCurrentApplication && receipt && (
                <dl className="applicant-receipt">
                  <div><dt>Submitted</dt><dd><time dateTime={receipt.submittedAt}>{formatEasternDateTime(receipt.submittedAt)}</time></dd></div>
                  <div><dt>Application reference</dt><dd><code>{receipt.id}</code></dd></div>
                </dl>
              )}
              {isCurrentApplication && needsReceipt && !receipt && (
                <p className="message-warning" role="status">We couldn’t verify your submission receipt. Reload this page or <a href="mailto:mecg-board@umich.edu" className="underline">contact recruitment</a> before submitting again.</p>
              )}
              {editable ? (
                <>
                  <p className="mt-3 text-2xl font-semibold">{editable.headline}</p>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">{editable.detail}</p>
                  {!isCurrentApplication && <p className="mt-2 text-sm text-muted">{editAccess === "available" ? "You can continue this application in the application workspace." : editAccess === "unavailable" ? "Editing and submission are not available for this application right now." : "We could not verify editing and submission access for this application."}</p>}
                  {editAccess === "available" && <Link href="/apply" className="button-secondary mt-4 inline-flex text-sm">{editable.actionLabel}</Link>}
                </>
              ) : withdrawn ? (
                <>
                  <p className="mt-3 text-2xl font-semibold">Application withdrawn</p>
                  <p className="mt-2 text-sm leading-6 text-muted">This application is no longer in the running.</p>
                </>
              ) : application.released_outcome ? (
                <>
                  {/* Once an offer is answered, the response box below says what happened; the "accept below" copy would be stale. */}
                  {!(application.released_outcome === "OFFER" && application.offer_response) && <OutcomeCard outcome={application.released_outcome} />}
                  {application.application_id !== heroApplication.application_id && <StatusStepper stage={pipelineStage(application.display_status, true)} />}
                </>
              ) : (
                <>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">No final outcome has been released yet. Check for updates here.</p>
                  {application.application_id !== heroApplication.application_id && <StatusStepper stage={pipelineStage(application.display_status, false)} />}
                  {isCurrentApplication && <ApplicantStatusRefresh />}
                </>
              )}
              {/* The RPCs refuse a replacement once a screening packet exists or
                  the window closes; this only hides the control for files that
                  are already finished either way. */}
              {isCurrentApplication && !withdrawn && !editable && !application.released_outcome && application.display_status !== "REJECTED" ? (
                <div className="applicant-files">
                  <h3>Your files</h3>
                  <div className="applicant-file">
                    <p className="applicant-file-state" data-on-file={application.has_resume}>{application.has_resume ? "Resume on file." : "No resume on file."}</p>
                    <ResumeReplace hasResume={application.has_resume} />
                  </div>
                  <div className="applicant-file">
                    <p className="applicant-file-state">Photo</p>
                    <HeadshotUpload />
                  </div>
                </div>
              ) : (
                application.released_outcome ? null : <p className="mt-4 text-sm text-muted">{application.has_resume ? "Resume on file." : "No resume on file."}</p>
              )}
              {application.released_outcome === "OFFER" && (
                <>
                  {(() => {
                    if (application.offer_response) return null;
                    if (!deadlinesAvailable) return (
                      <div role="alert" className="mt-4 rounded-xl bg-warning-wash px-4 py-3 text-sm text-warning">
                        <p>We could not verify your offer deadline. Your response window may have closed.</p>
                        <form action="/applicant#current-application" method="get" className="mt-3"><button type="submit" className="button-secondary">Retry offer deadline lookup</button></form>
                        <a href="mailto:mecg-board@umich.edu" className="mt-3 inline-flex min-h-11 items-center underline">Contact the Board</a>
                      </div>
                    );
                    if (!deadline) return null;
                    return (
                      <p className={`mt-4 rounded-xl px-4 py-3 text-sm font-medium ${expired ? "bg-danger-wash text-danger" : "bg-mecg-orange/15 text-mecg-orange-ink"}`}>
                        {expired ? "This offer expired on " : "Respond by "}
                        <time dateTime={deadline}>
                          {formatEasternDateTime(deadline, "full")}
                        </time>
                        {expired ? ". Contact the board if you still want to join." : "."}
                      </p>
                    );
                  })()}
                  {(application.offer_response || (deadlinesAvailable && !expired)) && <OfferButtons applicationId={application.application_id} initialResponse={application.offer_response as "ACCEPTED" | "DECLINED" | null} />}
                </>
              )}
              {isCurrentApplication && messagesResult.error && <p className="mt-4 text-sm text-muted">Message history is unavailable. Reload to check again.</p>}
              {(messagesByApplication.get(application.application_id)?.length ?? 0) > 0 && (
                <details className="applicant-record-disclosure mt-5">
                  <summary className="min-h-11 cursor-pointer font-semibold">Message history</summary>
                  <ul className="mt-2 flex flex-col gap-2">
                    {(messagesByApplication.get(application.application_id) ?? []).map((message) => (
                      <li key={message.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 rounded-xl bg-white px-4 py-3 inset-ring inset-ring-line">
                        <span className="text-sm font-medium text-mecg-navy">{message.subject}</span>
                        <time dateTime={message.created_at} className="tabular text-xs text-muted">
                          {formatEasternDateTime(message.created_at)}
                        </time>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-2 text-xs text-muted">These records show which messages MECG logged. If one is missing from your inbox, check your spam folder.</p>
                </details>
              )}
              {responses.length > 0 && (
                <details className="applicant-record-disclosure mt-5">
                  <summary className="min-h-11 cursor-pointer font-semibold">{editable ? "Saved answers" : "Application answers"}</summary>
                  <dl className="mt-3 space-y-4">
                  {responses.map((response) => (
                    <div key={response.key}>
                      <dt className="text-sm font-medium">{response.prompt}</dt>
                      <dd className="mt-1 whitespace-pre-wrap text-sm leading-6 text-muted">{response.answer}</dd>
                    </div>
                  ))}
                  </dl>
                </details>
              )}
              {/* The RPC refuses DRAFT, WITHDRAWN and REJECTED; mirror that here
                  so the option only appears when it would actually work. An
                  answered offer is already a final decision either way. */}
              {!withdrawn
                && application.released_outcome !== "REJECT"
                && !["DRAFT", "REJECTED"].includes(application.display_status)
                && !application.offer_response && (
                <div className="applicant-withdraw"><WithdrawButton applicationId={application.application_id} /></div>
              )}
              </div>
            </details>
          );
        })}
        </div>
        <div className="applicant-side">
        <ScheduleView schedule={scheduleState} now={now} timeline={timeline} />
        {releasedSurveyApplication && (
          <section className="rounded-xl p-6 inset-ring inset-ring-line">
            <h2 className="text-lg font-semibold">How was this cycle?</h2>
            {releasedSurveyApplication.survey_submitted ? (
              <p className="mt-4 text-sm text-muted">{"Thanks for the feedback. It's anonymous and goes straight to the Board."}</p>
            ) : (
              <SurveyForm applicationId={releasedSurveyApplication.application_id} />
            )}
          </section>
        )}
        </div>
      </div>
    </PortalShell>
  );
}
