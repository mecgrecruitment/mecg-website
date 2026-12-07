// Small server-rendered charts for /admin/insights. One series each, in the brand blue, with a
// native hover title on every mark and the exact number printed beside it.

export type Ranked = { name: string; value: number; detail?: string };

export function BarList({ rows, empty = "Nothing recorded yet.", unit = "" }: { rows: Ranked[]; empty?: string; unit?: string }) {
  if (!rows.length) return <p className="mt-4 text-sm text-muted">{empty}</p>;
  const peak = Math.max(1, ...rows.map((row) => row.value));
  return (
    <ol className="mt-4 flex flex-col gap-2">
      {rows.map((row) => (
        <li key={row.name} title={`${row.name}: ${row.value.toLocaleString()}${unit}${row.detail ? ` · ${row.detail}` : ""}`}
          className="relative grid grid-cols-[1fr_auto] items-center gap-3 overflow-hidden rounded-md px-2 py-1 text-sm">
          <span aria-hidden="true" className="absolute inset-y-0 left-0 rounded-md bg-mecg-blue/15" style={{ width: `${(row.value / peak) * 100}%` }} />
          <span className="relative truncate text-mecg-navy">{row.name}</span>
          <span className="relative tabular-nums font-semibold text-mecg-navy">
            {row.value.toLocaleString()}{unit}
            {row.detail ? <span className="ml-2 font-normal text-muted">{row.detail}</span> : null}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function DailyChart({ days }: { days: Array<{ day: string; visitors: number; pageviews: number }> }) {
  if (!days.length) return <p className="mt-4 text-sm text-muted">No visits in this range yet.</p>;
  const peak = Math.max(1, ...days.map((day) => day.pageviews));
  const width = 720;
  const height = 180;
  const step = width / days.length;
  const barWidth = Math.max(2, step - 2);
  const y = (value: number) => height - (value / peak) * (height - 8);
  const line = days.map((day, index) => `${index ? "L" : "M"}${index * step + step / 2},${y(day.visitors)}`).join(" ");
  return (
    <figure className="mt-4">
      <svg viewBox={`0 0 ${width} ${height + 20}`} className="h-auto w-full" role="img" aria-label="Page views and visitors per day">
        <line x1="0" x2={width} y1={height} y2={height} className="stroke-mecg-navy/20" strokeWidth="1" />
        {days.map((day, index) => (
          <g key={day.day}>
            <title>{`${day.day}: ${day.pageviews} page views, ${day.visitors} visitors`}</title>
            <rect x={index * step} y="0" width={step} height={height} fill="transparent" />
            <rect x={index * step + 1} y={y(day.pageviews)} width={barWidth} height={height - y(day.pageviews)} rx="2" className="fill-mecg-blue/25" />
          </g>
        ))}
        <path d={line} fill="none" className="stroke-mecg-blue" strokeWidth="2" strokeLinejoin="round" pointerEvents="none" />
        <text x="0" y={height + 16} className="fill-mecg-navy/60 text-xs">{days[0].day}</text>
        <text x={width} y={height + 16} textAnchor="end" className="fill-mecg-navy/60 text-xs">{days[days.length - 1].day}</text>
        <text x="4" y="12" className="fill-mecg-navy/60 text-xs">{peak} views</text>
      </svg>
      <figcaption className="mt-2 flex gap-4 text-xs text-muted">
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm bg-mecg-blue/25" />Page views</span>
        <span className="flex items-center gap-1"><span className="inline-block h-0.5 w-4 bg-mecg-blue" />Visitors</span>
      </figcaption>
    </figure>
  );
}

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function Heatmap({ cells }: { cells: Array<{ dow: number; hour: number; pageviews: number }> }) {
  const lookup = new Map(cells.map((cell) => [`${cell.dow}:${cell.hour}`, cell.pageviews]));
  const peak = Math.max(1, ...cells.map((cell) => cell.pageviews));
  return (
    <div className="mt-4 overflow-x-auto">
      <div className="grid min-w-[40rem] grid-cols-[3rem_repeat(24,1fr)] gap-0.5 text-xs text-muted">
        <span />
        {Array.from({ length: 24 }, (_, hour) => (
          <span key={hour} className="text-center">{hour % 3 === 0 ? (hour === 0 ? "12a" : hour < 12 ? `${hour}a` : hour === 12 ? "12p" : `${hour - 12}p`) : ""}</span>
        ))}
        {DAYS.map((label, index) => (
          <div key={label} className="contents">
            <span className="self-center">{label}</span>
            {Array.from({ length: 24 }, (_, hour) => {
              const value = lookup.get(`${index + 1}:${hour}`) ?? 0;
              return (
                <span key={hour} title={`${label} ${hour}:00 · ${value} page views`} className="relative h-6 rounded-sm bg-wash">
                  {value ? <span className="absolute inset-0 rounded-sm bg-mecg-blue" style={{ opacity: 0.15 + 0.85 * (value / peak) }} /> : null}
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">Detroit time. Darker means more page views.</p>
    </div>
  );
}

export function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-white p-4 inset-ring inset-ring-line">
      <p className="text-xs font-semibold text-muted">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums text-mecg-navy">{value}</p>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
