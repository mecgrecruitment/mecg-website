// design-owner: client:MECG because this is the MECG club website under the club's own identity
import Image from "next/image";
import { MEMBER_PLACEMENTS, NETWORK_ORGANIZATIONS, PEOPLE_PLACEMENTS, ROSTER_INTERNSHIP_ORGANIZATIONS } from "@/lib/placement-content";
import PlacementCarousel from "./placement-carousel";
import styles from "./placement-carousel.module.css";

// Most prestigious first (a judgment call; edit freely). Anything not listed follows alphabetically.
const featuredEmployers = [
  "BCG", "Deloitte", "PwC", "EY",  "Goldman Sachs", "Jane Street", "Citadel", "BlackRock", "JPMorgan Chase & Co.", "Microsoft", "Meta", "SpaceX", "NASA", "Tesla", "Palantir", "Disney", "General Motors", "IBM", "Lockheed Martin", "Capital One",
  "Procter & Gamble", "Comcast", "BNP Paribas", "Cornerstone Research",
  "Crowe", "Stellantis", "Abercrombie & Fitch", "Ally", "Cummins",
];
const featuredOrder = new Map(featuredEmployers.map((name, index) => [name, index]));

// The bottom belt ends with these, in this order.
const bottomLine = ["INSIGHT2PROFIT", "LEK Consulting", "Apple", "KPMG", "AlphaSights", "Ford", "United Airlines"];
// The least prestigious employers, dropped to make room for the bottom line (a judgment call; edit freely).
const leastPrestigious = new Set([
  "Razors Edge Ventures", "RJW Logistics", "Helix Linear Technologies", "AHT Global", "Pennoni Engineering", "Archwest Capital", "Wexford Capital Partners",
  "rand* construction", "Dana Corp", "K2 Integrity", "ESPN BET", "Huntington Bank", "Milwaukee Tool", "Tenneco", "Vertiv", "URBN", "Daimler Truck North America", "ClearView Healthcare Partners", "Abercrombie & Fitch", "Ally",
]);

const everyEmployer = [
  ...MEMBER_PLACEMENTS,
  ...ROSTER_INTERNSHIP_ORGANIZATIONS,
  ...NETWORK_ORGANIZATIONS,
];
const byName = new Map(everyEmployer.map(employer => [employer.name, employer]));

const employers = [
  ...everyEmployer
    .filter(({ name }) => !bottomLine.includes(name) && !leastPrestigious.has(name))
    .sort((first, second) => {
      const firstPosition = featuredOrder.get(first.name) ?? featuredEmployers.length;
      const secondPosition = featuredOrder.get(second.name) ?? featuredEmployers.length;
      return firstPosition - secondPosition || first.name.localeCompare(second.name, "en");
    }),
  ...bottomLine.flatMap(name => byName.get(name) ?? []),
];

export default function MemberPlacements() {
  const people = PEOPLE_PLACEMENTS.filter(person => person.consentedOn);
  return (
    <>
      {employers.length > 0 ? (
        <section id="placements" className={`member-placements ${styles.section}`} aria-labelledby="placements-title">
          <PlacementCarousel items={employers.map(({ name, logo }) => (
            <li key={name}>
              <span className={styles.logo} data-monochrome={logo.includes("/mono/") || undefined}>
                <Image src={logo} alt={name} fill sizes="160px" loading="eager" fetchPriority="low" className="object-contain" />
              </span>
            </li>
          ))} />
        </section>
      ) : null}
      {people.length > 0 ? (
        <section className="rush-placements" aria-labelledby="placement-profiles-title">
          <h2 id="placement-profiles-title" className="rush-display">Member and alumni profiles</h2>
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
      ) : null}
    </>
  );
}
