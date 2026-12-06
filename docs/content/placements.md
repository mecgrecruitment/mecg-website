# The placements wall

The placements wall on Join stays hidden until real people agree to appear. Nothing here is generated or invented.

**Collect, for each member or alumnus:** name, class year, major, role and employer (for example "Summer Analyst, Deloitte"), Internship or Full-time, a square photo (600px or larger), and the date they agreed to appear.

**Add a person:** put the photo in `public/mecg/placements/`, then add an entry to `PEOPLE_PLACEMENTS` in `src/lib/placement-content.ts`. An employer logo is optional (`employerLogo`, kept in `public/images/employers/`).

Consented profiles appear below the employer carousel on Join. The carousel
combines the publicly sourced employers in `MEMBER_PLACEMENTS` with organizations
from the Fall 2026 roster’s Internships column and the existing network directory. The two-row grid shows complete
tiles, each with a local logo and a visible employer name. Keep names unique across
both lists and record new logo sources in [the placement source register](../research/member-placements/SOURCES.md).
