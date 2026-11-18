import LogoConveyor from "@/components/logo-conveyor";
import { MEMBER_PLACEMENTS } from "@/lib/placement-content";

export default function MemberPlacements() {
  if (MEMBER_PLACEMENTS.length === 0) return null;

  return (
    <section className="member-placements" aria-labelledby="placements-title">
      <div className="home-container">
        <p className="identity-eyebrow">Beyond MECG</p>
        <h2 id="placements-title">Where our members go next.</h2>
        <p className="placements-intro">A selection of publicly reported internships and roles across MECG members and alumni.</p>
        <LogoConveyor label="Placements" items={MEMBER_PLACEMENTS.map(employer => ({ name: employer.name, logo: employer.logo, caption: "Member placements" }))} />
      </div>
    </section>
  );
}
