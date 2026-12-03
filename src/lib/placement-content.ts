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

/** People on the placements wall. Add someone only after they agree to appear; `consentedOn` records when
 * (an ISO date) and is required so nobody lands on the public site by accident. While this list is empty,
 * Join shows the employer logo row above instead. Photos go in public/mecg/placements/ (square, ~600px). */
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
