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
