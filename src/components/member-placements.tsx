// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Image from "next/image";
import { MEMBER_PLACEMENTS, PEOPLE_PLACEMENTS } from "@/lib/placement-content";

// With consented people, Join shows a wall of members and alumni: face, name, class and where they went.
// Until then it shows the still row of employer logos from public sources.
export default function MemberPlacements() {
  const people = PEOPLE_PLACEMENTS.filter(person => person.consentedOn);
  if (people.length > 0) {
    return (
      <section className="member-placements rush-placements" aria-labelledby="placements-title">
        <h2 id="placements-title" className="rush-display">Where members go next</h2>
        <ul className="rush-people">
          {people.map(person => (
            <li key={`${person.name}-${person.employer}`}>
              <span className="rush-person-photo"><Image src={person.photo} alt="" fill sizes="(max-width: 640px) 50vw, 240px" /></span>
              <b>{person.name} <span>’{person.classYear.slice(-2)}</span></b>
              <small>{person.major}</small>
              <p>
                {person.employerLogo ? <span className="rush-person-logo"><Image src={person.employerLogo} alt="" fill sizes="96px" className="object-contain" /></span> : null}
                <span>{person.role}, {person.employer}</span>
              </p>
              <small className="rush-person-kind">{person.kind}</small>
            </li>
          ))}
        </ul>
        <p>Shared with each person’s permission.</p>
      </section>
    );
  }

  if (MEMBER_PLACEMENTS.length === 0) return null;
  return (
    <section className="member-placements rush-placements" aria-labelledby="placements-title">
      <h2 id="placements-title" className="rush-display">Where members go next</h2>
      <ul>
        {MEMBER_PLACEMENTS.map(employer => (
          <li key={employer.name}>
            <span className="rush-placement-logo"><Image src={employer.logo} alt="" fill sizes="120px" className="object-contain" /></span>
            {employer.name}
          </li>
        ))}
      </ul>
      <p>Publicly reported internships and roles of members and alumni.</p>
    </section>
  );
}
