export default function SectionLabel({
  number = "",
  children,
}: {
  number?: string;
  children: React.ReactNode;
}) {
  return (
    <p className="section-label">
      {number ? (
        <>
          <span className="text-mecg-orange-ink">{number}</span> /{" "}
        </>
      ) : null}
      {children}
    </p>
  );
}
