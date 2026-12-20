import { formatEasternDateTime } from "@/lib/date-time";
import { BuddyButton, SlotButton } from "./actions";
import type { ApplicantScheduleState } from "./next-action";
import { recruitmentDates, scheduleForDisplay } from "./portal-data";
import { mapSearchUrl, safeHumanLocation } from "./safe-location";
import ScheduleActionButton from "./schedule-action";

function easternDay(value: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(value));
}

function easternTime(value: string) {
  return `${new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", hour: "numeric", minute: "2-digit" }).format(new Date(value))} ET`;
}

function DateTimeRange({ startsAt, endsAt }: { startsAt: string; endsAt: string }) {
  const sameDay = easternDay(startsAt) === easternDay(endsAt);
  return (
    <>
      <time dateTime={startsAt}>{formatEasternDateTime(startsAt)}</time>
      {" to "}
      <time dateTime={endsAt}>{sameDay ? easternTime(endsAt) : formatEasternDateTime(endsAt)}</time>
    </>
  );
}

// A calendar page for a booking: month over day, in Eastern time.
function DateTile({ value }: { value: string }) {
  const date = new Date(value);
  const month = new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", month: "short" }).format(date);
  const day = new Intl.DateTimeFormat("en-US", { timeZone: "America/Detroit", day: "numeric" }).format(date);
  return <span className="applicant-date-tile" aria-hidden="true"><span>{month}</span><b>{day}</b></span>;
}

function LocationLink({ location }: { location: string | null | undefined }) {
  const safeLocation = safeHumanLocation(location);
  const mapUrl = mapSearchUrl(location);
  if (!safeLocation || !mapUrl) return null;
  return <a href={mapUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-semibold text-mecg-blue underline underline-offset-4">{safeLocation} · Map</a>;
}

export default function ScheduleView({ schedule: scheduleState, now, timeline }: {
  schedule: ApplicantScheduleState;
  now: number;
  timeline: ReturnType<typeof recruitmentDates>;
}) {
  const plan = scheduleState.kind === "loaded" ? scheduleState.plan : {};
  const { rsvps, buddies, openSlots, openBuddy, previous } = scheduleForDisplay(plan, now);
  const bookings = [...rsvps, ...buddies.map((item) => ({ ...item, eventName: "Member chat" }))]
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  const confirmedBookingsByEvent = new Map((plan.rsvps ?? []).map((item) => [item.eventId, item]));
  const buddyByCycle = new Map((plan.buddies ?? (plan.buddy ? [plan.buddy] : [])).map((item) => [item.cycleId, item]));

  return <>
    <section id="applicant-schedule" className="scroll-mt-6 applicant-schedule">
      <h2 className="text-lg font-semibold">Your schedule</h2>
      <p className="mt-1 text-sm text-muted">All times are Eastern. Download the calendar file again if a time changes.</p>
      {scheduleState.kind === "unavailable" ? (
        <div role="alert" className="mt-4">
          <p className="font-semibold">Your schedule could not be loaded</p>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">We could not check your bookings or available times. Retry the lookup, or contact the recruitment team if this continues.</p>
          <div className="mt-4 flex flex-wrap gap-3">
            <form action="/applicant#applicant-schedule" method="get">
              <button type="submit" className="button-primary text-sm">Retry schedule lookup</button>
            </form>
            <a href="mailto:mecg-board@umich.edu" className="button-secondary text-sm">Contact recruitment team</a>
          </div>
        </div>
      ) : (
        <>
          {bookings.length > 0 ? <>
            <h3 className="applicant-schedule-label">Confirmed</h3>
            <ul className="mt-2 space-y-3">
              {bookings.map((item) => (
                <li key={item.slotId} className="applicant-booking">
                  <DateTile value={item.startsAt} />
                  <div className="min-w-0">
                    <span className="applicant-booking-name">{item.eventName}</span>
                    <span className="applicant-booking-when"><DateTimeRange startsAt={item.startsAt} endsAt={item.endsAt} /></span>
                    {"eventId" in item && <div className="applicant-booking-links">
                      <LocationLink location={item.location} />
                      <a href={`/api/events/${encodeURIComponent(item.eventId)}/ics`}>Add to calendar</a>
                    </div>}
                  </div>
                  {Date.parse(item.startsAt) > now && <ScheduleActionButton
                    action={"eventId" in item ? "CANCEL_RSVP" : "CANCEL_BUDDY"} currentSlotId={item.slotId}
                    label={"eventId" in item ? "Cancel RSVP" : "Cancel chat"}
                    confirmationText={`${item.eventName} · ${formatEasternDateTime(item.startsAt)}. This removes your booking.`} />}
                </li>
              ))}
            </ul>
          </> : <p className="mt-4 text-sm">{previous.length ? "No upcoming bookings." : "No RSVPs yet."}</p>}
          {plan.group && <p className="mt-4 text-sm"><strong>{plan.group.name}</strong> {plan.group.prompt}</p>}
          {(openSlots.length > 0 || openBuddy.length > 0) && (
            <>
              <h3 className="applicant-schedule-label">Available times</h3>
              <div className="mt-2 space-y-2">
                {openSlots.map((slot) => {
                  const booked = confirmedBookingsByEvent.get(slot.eventId);
                  return <div key={slot.id} className="applicant-time-option">
                    <span>{slot.eventName} · <DateTimeRange startsAt={slot.startsAt} endsAt={slot.endsAt} /></span>
                    {booked
                      ? <ScheduleActionButton action="RESCHEDULE_RSVP" currentSlotId={booked.slotId} nextSlotId={slot.id} label="Change to this time" confirmationText={`${slot.eventName}: ${formatEasternDateTime(booked.startsAt)} → ${formatEasternDateTime(slot.startsAt)}. Your current booking is replaced only if this change succeeds.`} />
                      : <SlotButton id={slot.id} />}
                  </div>;
                })}
                {openBuddy.map((slot) => {
                  const booked = buddyByCycle.get(slot.cycleId);
                  return <div key={slot.id} className="applicant-time-option">
                    <span>Member chat · <DateTimeRange startsAt={slot.startsAt} endsAt={slot.endsAt} /></span>
                    {booked
                      ? <ScheduleActionButton action="RESCHEDULE_BUDDY" currentSlotId={booked.slotId} nextSlotId={slot.id} label="Change to this time" confirmationText={`Member chat: ${formatEasternDateTime(booked.startsAt)} → ${formatEasternDateTime(slot.startsAt)}. Your current booking is replaced only if this change succeeds.`} />
                      : <BuddyButton id={slot.id} />}
                  </div>;
                })}
              </div>
            </>
          )}
          {previous.length > 0 && <details className="applicant-record-disclosure mt-4">
            <summary>Past bookings</summary>
            <ul>{previous.map((item) => <li key={item.slotId} className="my-2 text-sm">
              <strong>{item.eventName}</strong> · <DateTimeRange startsAt={item.startsAt} endsAt={item.endsAt} />
            </li>)}</ul>
          </details>}
        </>
      )}
    </section>
    {timeline.length > 0 && (
      <details className="applicant-timeline">
        <summary className="min-h-11 cursor-pointer font-semibold">Recruitment dates</summary>
        <ol className="mt-4 flex flex-col gap-2">
          {timeline.map((event) => {
            const past = new Date(event.startsAt).getTime() < now;
            return (
              <li key={event.id} className="applicant-public-event">
                <span className="text-sm font-semibold text-mecg-navy">{event.name}{past && " · Past"}</span>
                <span className="text-right text-xs text-muted">
                  <time dateTime={event.startsAt}>
                    {formatEasternDateTime(event.startsAt)}
                  </time>
                  {safeHumanLocation(event.location) && <> · <LocationLink location={event.location} /></>}
                  {!past && <a href={`/api/events/${encodeURIComponent(event.id)}/ics`} className="ml-3 inline-flex min-h-11 items-center font-semibold text-mecg-blue underline underline-offset-4">Add to calendar</a>}
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-xs text-muted">These dates are public. Attendance and coffee chats are never scores.</p>
      </details>
    )}
  </>;
}
