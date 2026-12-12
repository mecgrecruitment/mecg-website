// design-owner: client:MECG because this is the club's recruitment calendar
import { rushMonths } from "@/lib/rush-dates";

export default function RushCalendar({ events }: { events: Parameters<typeof rushMonths>[0] }) {
  const months = rushMonths(events);
  return (
    <nav data-single={months.length === 1 || undefined} className="rush-calendar" aria-label="Jump to a rush event">
      {months.map(({ label, offset, length, days }) => (
        <div key={label}>
          <h3 className="rush-display">{label}</h3>
          <div className="rush-month">
            {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(day => <small key={day} aria-hidden="true">{day}</small>)}
            {Array.from({ length }, (_, i) => {
              const day = i + 1;
              const entry = days.get(day);
              return (
                <span key={day} style={i === 0 ? { gridColumnStart: offset + 1 } : undefined}>
                  {entry ? (
                    <a href={`#event-${entry.id}`} data-next={entry.id === events[0].id || undefined}
                      aria-label={`${entry.label} · ${entry.names.join(", ")}`}
                      title={entry.names.join(", ")}>{day}</a>
                  ) : <span aria-hidden="true">{day}</span>}
                </span>
              );
            })}
          </div>
        </div>
      ))}
      <div className="rush-calendar-key"><span>Next event</span>{months.length > 1 || months[0].days.size > 1 ? <span>Other events</span> : null}</div>
    </nav>
  );
}
