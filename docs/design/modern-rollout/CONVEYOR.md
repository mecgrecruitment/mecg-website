# Immediate content and conveyor

Owner request: nothing appears progressively while scrolling; placements should
use a conveyor belt. Public reveal targets now explicitly render at full opacity
with no entrance animation, transform or delay. Existing public image grids,
portraits and below-fold photos load eagerly. Deliberate interactive disclosure
and form states remain intact.

LogoConveyor renders the existing organization list on Home as a seamless
horizontal belt: blue bed, orange rails, white panels, fastener/roller details,
manual pause/resume and pointer-hover pause. Duplicated panels are hidden from
assistive technology. Reduced motion replaces the strip with a complete static
grid. No employer placement facts were supplied or found; the visible section
remains labeled as client organizations. An asynchronous clarification asks
whether placements means this existing logo section or internship/job employers.
The component accepts a verified employer list without changing its behavior.

Checks: targeted ESLint and design-token checks pass. Local Home SSR contains the
belt, pause control, real organization records and aria-hidden duplicate. Actual
animation, responsive screenshots and browser input remain unverified; shared
runner capacity remains occupied by other projects. No deployment occurred.


## Owner clarification

Placements means members' internship/job employers. The client-logo conveyor
has been removed and the static client list restored. MemberPlacements is now
wired into Home and Join with its own source-backed employer data. No approved
employer list is currently present, so the placements section is intentionally
absent pending the owner's requested list. The reusable belt is ready; placement
content and rendered verification of that section remain incomplete.

## Sourced population completed

The owner instructed us to find the employer list. Public member/alumni and U-M
sources now support five employers: Crowe, P&G, Milwaukee Tool, Comcast and rand*
construction. Logos were obtained from official sites, except the attributed
Crowe copy from Wikimedia after official downloads returned 403. The belt now
renders on both Home and Join. See ../../research/member-placements/SOURCES.md
and validation.json for retained placement/asset evidence and local HTTP checks.
Targeted ESLint, token checks, both page responses and all five logo responses
pass. Exact logo files were visually inspected as a contact sheet. Browser motion
and responsive layout remain unverified under the shared runner capacity limit.
