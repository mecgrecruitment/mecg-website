export default function StatTile({
  label,
  value,
}: {
  label: string;
  value: string | number;
  /** Ignored: every tile sits on a dark ground. Kept until callers stop passing it. */
  tone?: "dark";
}) {
  return (
    <div>
      <p className="tabular text-2xl font-semibold text-white">{value}</p>
      <p className="mt-1 text-xs text-white/70">{label}</p>
    </div>
  );
}
