import Link from "next/link";
import PublicArrow from "@/components/public-arrow";

export default function PageHandoff({ label, title, href, action }: {
  readonly label: string;
  readonly title: string;
  readonly href: string;
  readonly action: string;
}) {
  return (
    <section className="public-handoff" aria-label={label}>
      <div>
        <p className="identity-eyebrow">{label}</p>
        <h2>{title}</h2>
      </div>
      <Link href={href} className="button-secondary">{action}<PublicArrow direction="diagonal" /></Link>
    </section>
  );
}
