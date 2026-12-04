/** Publicly sourced member/alumni employers, separate from clients and firm visits.
 * Evidence and logo provenance: docs/research/member-placements/SOURCES.md.
 */
export type MemberPlacement = {
  readonly name: string;
  readonly logo: string;
  readonly source: string;
};

export const MEMBER_PLACEMENTS: readonly MemberPlacement[] = [
  {
    name: "Crowe",
    logo: "/images/employers/mono/crowe.webp",
    source: "https://tauber.umich.edu/news/introducing-the-tauber-institutes-2026-student-advisory-board/",
  },
  {
    name: "Procter & Gamble",
    logo: "/images/employers/mono/pg.webp",
    source: "https://www.linkedin.com/in/lucy-mclean",
  },
  {
    name: "Milwaukee Tool",
    logo: "/images/employers/mono/milwaukee.webp",
    source: "https://www.wayup.com/profile/Claire-Wattenbach-73568de3a7/",
  },
  {
    name: "Comcast",
    logo: "/images/employers/mono/comcast.webp",
    source: "https://www.linkedin.com/in/-sophiecartwright",
  },
  {
    name: "rand* construction",
    logo: "/images/employers/mono/rand.webp",
    source: "https://www.linkedin.com/in/jandy-arias",
  },
];

/** Roster organizations with local logos. Asset provenance lives in the placement source register. */
export const ROSTER_INTERNSHIP_ORGANIZATIONS: readonly Pick<MemberPlacement, "name" | "logo">[] = [
  { name: "Abercrombie & Fitch", logo: "/images/employers/mono/abercrombie.webp" },
  { name: "AHT Global", logo: "/images/employers/mono/aht-global.webp" },
  { name: "Ally", logo: "/images/employers/mono/ally.webp" },
  { name: "Archwest Capital", logo: "/images/employers/mono/archwest.webp" },
  { name: "BlackRock", logo: "/images/employers/mono/blackrock.webp" },
  { name: "Capital One", logo: "/images/employers/mono/capital-one.webp" },
  { name: "Citadel", logo: "/images/employers/mono/citadel.webp" },
  { name: "Cummins", logo: "/images/employers/mono/cummins.webp" },
  { name: "Daimler Truck North America", logo: "/images/employers/mono/daimler-truck.webp" },
  { name: "Dana Corp", logo: "/images/employers/mono/dana.webp" },
  { name: "Deloitte", logo: "/images/employers/mono/deloitte.webp" },
  { name: "Disney", logo: "/images/employers/mono/disney.webp" },
  { name: "ESPN BET", logo: "/images/employers/mono/espn-bet.webp" },
  { name: "General Motors", logo: "/images/employers/mono/general-motors.webp" },
  { name: "Goldman Sachs", logo: "/images/employers/mono/goldman-sachs.webp" },
  { name: "Helix Linear Technologies", logo: "/images/employers/mono/helix-linear.webp" },
  { name: "Huntington Bank", logo: "/images/employers/mono/huntington.webp" },
  { name: "IBM", logo: "/images/employers/mono/ibm.webp" },
  { name: "Jane Street", logo: "/images/employers/mono/jane-street.webp" },
  { name: "K2 Integrity", logo: "/images/employers/mono/k2-integrity.webp" },
  { name: "KLA", logo: "/images/employers/mono/kla.webp" },
  { name: "Lockheed Martin", logo: "/images/employers/mono/lockheed-martin.webp" },
  { name: "Pennoni Engineering", logo: "/images/employers/mono/pennoni.webp" },
  { name: "Pratt & Whitney", logo: "/images/employers/mono/pratt-whitney.webp" },
  { name: "PwC", logo: "/images/employers/mono/pwc.webp" },
  { name: "Razors Edge Ventures", logo: "/images/employers/mono/razors-edge.webp" },
  { name: "RJW Logistics", logo: "/images/employers/mono/rjw-logistics.webp" },
  { name: "Stellantis", logo: "/images/employers/mono/stellantis.webp" },
  { name: "Tenneco", logo: "/images/employers/mono/tenneco.webp" },
  { name: "Tesla", logo: "/images/employers/mono/tesla.webp" },
  { name: "The Keystone Group", logo: "/images/employers/mono/keystone.webp" },
  { name: "URBN", logo: "/images/employers/mono/urbn.webp" },
  { name: "Vertiv", logo: "/images/employers/mono/vertiv.webp" },
  { name: "Wexford Capital Partners", logo: "/images/employers/mono/wexford.webp" },
];

/** People on the placements wall. Add someone only after they agree to appear; `consentedOn`
 * records when (an ISO date). Photos go in public/mecg/placements/ (square, ~600px). */
export type PersonPlacement = {
  readonly name: string;
  readonly classYear: string;
  readonly major: string;
  readonly photo: string;
  readonly role: string;
  readonly employer: string;
  readonly employerLogo?: string;
  readonly kind: "Internship" | "Full-time";
  readonly consentedOn: string;
};

export const PEOPLE_PLACEMENTS: readonly PersonPlacement[] = [];
