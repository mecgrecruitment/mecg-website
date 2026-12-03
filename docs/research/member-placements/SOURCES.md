# MECG member/alumni employers

Researched November 12, 2026 at the owner's request to find employers and obtain
logos for a member-placement conveyor. This is a bounded, source-backed selection,
not a complete club placement list or a claim that MECG caused an offer.

## Included employers

| Employer | Placement and MECG affiliation evidence | Scope supported |
|---|---|---|
| Crowe | [U-M Tauber, Jonathan Fay biography](https://tauber.umich.edu/news/introducing-the-tauber-institutes-2026-student-advisory-board/) identifies him as MECG's founder and reports three Crowe Consulting internships. [Andrew Ramsahoi II's own post](https://www.linkedin.com/posts/andrew-ramsahoi_reflecting-on-my-semester-of-nights-in-the-activity-7272066206470176768-mSNz) independently identifies his MECG education committee work and Crowe internship. | Member/alumni internship employer. |
| Procter & Gamble | [Lucy McLean's public profile](https://www.linkedin.com/in/lucy-mclean) lists MECG Strategic Lead/Project Manager under education, P&G under Experience, and her own announcement of a Summer 2026 Brand Management internship. | Member internship employer. |
| Milwaukee Tool | [Claire Wattenbach's self-authored WayUp profile](https://www.wayup.com/profile/Claire-Wattenbach-73568de3a7/) lists a May–August 2025 Mechanical Engineering internship and January–October 2024 MECG project analyst experience. | Former member internship employer. |
| Comcast | [Sophie Cartwright's public profile](https://www.linkedin.com/in/-sophiecartwright) lists Comcast under Experience and MECG under university activities. | Member employer; no precise role title or dates shown publicly, so the UI does not invent them. |
| rand* construction | [Jandy Arias's public profile](https://www.linkedin.com/in/jandy-arias) lists rand* construction under Experience and MECG VP Recruitment/Project Manager roles under education. | Member employer; the UI does not invent role title, dates or offer details. |

University and self-authored sources are used for placement claims. Public LinkedIn
search-index content was readable where direct profile fetches were rate-limited.
Profiles can change; these are retrieval-time claims, not independently audited
employment records. No private contact information was collected or published.

## Excluded evidence

- MECG's Chicago trek thanks McKinsey, PwC, Capital One and The Keystone Group
  for hosting visits. These are not placement evidence.
- Several search snippets show member profiles liking or reposting somebody else's
  Tesla, SpaceX, FTI, Moeller Aerospace or other internship announcement. Those
  snippets are not sufficient to attribute the placement to that member.
- MECC Consulting Group is a different Michigan organization; its alumni-employer
  directory was excluded entirely.
- The historical `/placement` route in commit 24925a0 explicitly says its index is
  provisional and shows client projects, not employers. It was not reused.

## Logo provenance

Files are hosted locally in `public/images/employers/`; no browser-side remote
logo service, tracking requests, external fonts or fabricated company marks.

- `pg.svg`: [official P&G home](https://us.pg.com/), [original SVG](https://images.ctfassets.net/oggad6svuzkv/7znyJc3Y7SecEoKSYKWoaQ/4a24e9015c360799cfb072adcd92cc5e/P_G_Logo_RGB.svg).
- `comcast.png`: [official Comcast home](https://corporate.comcast.com/), [logo URL in official organization metadata](https://corporate.comcast.com/media/img/original/2024/03/corporate_NewComcastLogo_16x9.png).
- `rand.png`: [official rand* home](https://randcc.com/), [original logo](https://randcc.com/wp-content/uploads/2019/10/rand_logo_trans.png).
- `milwaukee.svg`: official inline `milwaukee-tool-logo` SVG from [Milwaukee Tool home](https://www.milwaukeetool.com/); CSS classes removed to make the original paths self-contained, using the default black one-color presentation. Paths and geometry are unchanged.
- `crowe.png`: [Wikimedia Commons Crowe Logo record](https://commons.wikimedia.org/wiki/File:Crowe_Logo.png), [original PNG](https://upload.wikimedia.org/wikipedia/commons/7/77/Crowe_Logo.png). Record attributes the 2018 mark to Crowe Global with crowe.com as its source. Direct official downloads returned HTTP 403, so this attributed copy was used.

The five exact local marks were visually inspected together. Employer marks are
identifiers; their presence is not a sponsorship claim. Asset hashes are in
`public/images/employers/SHA256SUMS`.
