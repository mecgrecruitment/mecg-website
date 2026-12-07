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
    logo: "/images/employers/crowe.png",
    source: "https://tauber.umich.edu/news/introducing-the-tauber-institutes-2026-student-advisory-board/",
  },
  {
    name: "Procter & Gamble",
    logo: "/images/employers/pg.svg",
    source: "https://www.linkedin.com/in/lucy-mclean",
  },
  {
    name: "Milwaukee Tool",
    logo: "/images/employers/milwaukee.svg",
    source: "https://www.wayup.com/profile/Claire-Wattenbach-73568de3a7/",
  },
  {
    name: "Comcast",
    logo: "/images/employers/comcast.png",
    source: "https://www.linkedin.com/in/-sophiecartwright",
  },
  {
    name: "rand* construction",
    logo: "/images/employers/rand.png",
    source: "https://www.linkedin.com/in/jandy-arias",
  },
];

/** Roster organizations with local logos. Asset provenance lives in the placement source register. */
export const ROSTER_INTERNSHIP_ORGANIZATIONS: readonly Pick<MemberPlacement, "name" | "logo">[] = [
  { name: "Abercrombie & Fitch", logo: "/images/employers/abercrombie.webp" },
  { name: "AHT Global", logo: "/images/employers/aht-global.webp" },
  { name: "Ally", logo: "/images/employers/ally.webp" },
  { name: "Archwest Capital", logo: "/images/employers/archwest.webp" },
  { name: "BlackRock", logo: "/images/employers/blackrock.webp" },
  { name: "Capital One", logo: "/images/employers/capital-one.webp" },
  { name: "Citadel", logo: "/images/employers/citadel.webp" },
  { name: "Cummins", logo: "/images/employers/cummins.webp" },
  { name: "Daimler Truck North America", logo: "/images/employers/daimler-truck.webp" },
  { name: "Dana Corp", logo: "/images/employers/dana.webp" },
  { name: "Deloitte", logo: "/images/employers/deloitte.webp" },
  { name: "Disney", logo: "/images/employers/disney.webp" },
  { name: "ESPN BET", logo: "/images/employers/espn-bet.webp" },
  { name: "General Motors", logo: "/images/clients/general-motors.svg" },
  { name: "Goldman Sachs", logo: "/images/employers/goldman-sachs.webp" },
  { name: "Helix Linear Technologies", logo: "/images/employers/helix-linear.webp" },
  { name: "Huntington Bank", logo: "/images/employers/huntington.webp" },
  { name: "IBM", logo: "/images/employers/ibm.webp" },
  { name: "Jane Street", logo: "/images/employers/jane-street.webp" },
  { name: "K2 Integrity", logo: "/images/employers/k2-integrity.webp" },
  { name: "KLA", logo: "/images/employers/kla.webp" },
  { name: "Lockheed Martin", logo: "/images/employers/lockheed-martin.webp" },
  { name: "Palantir", logo: "/images/employers/palantir.webp" },
  { name: "Pennoni Engineering", logo: "/images/employers/pennoni.webp" },
  { name: "Pratt & Whitney", logo: "/images/employers/pratt-whitney.webp" },
  { name: "PwC", logo: "/images/employers/pwc.webp" },
  { name: "Razors Edge Ventures", logo: "/images/employers/razors-edge.webp" },
  { name: "RJW Logistics", logo: "/images/employers/rjw-logistics.webp" },
  { name: "Stellantis", logo: "/images/employers/stellantis.webp" },
  { name: "Tenneco", logo: "/images/employers/tenneco.webp" },
  { name: "Tesla", logo: "/images/employers/tesla.webp" },
  { name: "The Keystone Group", logo: "/images/employers/keystone.webp" },
  { name: "URBN", logo: "/images/employers/urbn.webp" },
  { name: "Vertiv", logo: "/images/employers/vertiv.webp" },
  { name: "Wexford Capital Partners", logo: "/images/employers/wexford.webp" },
];

export const NETWORK_ORGANIZATIONS: readonly Pick<MemberPlacement, "name" | "logo">[] = [
  { name: "AlphaSights", logo: "/images/employers/mono/alphasights.webp" },
  { name: "Apple", logo: "/images/employers/apple.webp" },
  { name: "BCG", logo: "/images/employers/bcg.webp" },
  { name: "Blue Cross Blue Shield", logo: "/images/employers/blue-cross-blue-shield.webp" },
  { name: "BNP Paribas", logo: "/images/employers/bnp-paribas.webp" },
  { name: "ClearView Healthcare Partners", logo: "/images/employers/mono/clearview.webp" },
  { name: "Cornerstone Research", logo: "/images/employers/mono/cornerstone-research.webp" },
  { name: "EY", logo: "/images/employers/ey.webp" },
  { name: "Ford", logo: "/images/employers/ford.webp" },
  { name: "INSIGHT2PROFIT", logo: "/images/employers/mono/insight2profit.webp" },
  { name: "JPMorgan Chase & Co.", logo: "/images/employers/mono/jpmorgan-chase.webp" },
  { name: "KPMG", logo: "/images/employers/kpmg.webp" },
  { name: "LEK Consulting", logo: "/images/employers/lek-consulting.webp" },
  { name: "Meta", logo: "/images/employers/meta.webp" },
  { name: "Microsoft", logo: "/images/employers/microsoft.webp" },
  { name: "NASA", logo: "/images/employers/nasa.webp" },
  { name: "SpaceX", logo: "/images/employers/spacex.webp" },
  { name: "United Airlines", logo: "/images/employers/united-airlines.webp" },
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
