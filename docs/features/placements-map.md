# Where we work (placements map)

An animated map, inside the signed-in workspace, of where members interned each summer and where alumni work. Arcs fly out from Ann Arbor to each city. The page is never public and the site sends nothing.

- `/member/placements` (member nav: "Where we work").

## What works

- **Filters.** One button per summer that has internships (newest first, the default), "Alumni & full-time" and "Everyone", each with its count.
- **Three areas.** United States, Michigan (so Detroit, Dearborn, Troy and Warren don't sit on Ann Arbor) and World. Pins closer than 30 screen pixels merge into one ("Redmond +2"). A label that would cover another label or pin is left off; the side list always has every city.
- **Details.** Choosing a pin or a city in the list shows the people there with role, employer and year. With nothing chosen, the side panel lists cities and top employers.
- **Members add themselves.** Each member adds as many entries as they need (up to 12): internship or full-time, year, employer, optional role, and a city from a fixed list. They edit or remove their own entries.
- **The board adds others.** Active BOARD and OWNER members add named entries for people without an account, such as past members, and edit or remove them. The board can remove a member's own entry but not edit it.
- **Alumni directory.** Opted-in listings that share both an employer and a city appear automatically under "Alumni & full-time". Free-text cities are matched against the city list (for example "Detroit, Michigan" or "NYC"). Listings that don't match are counted under the map and not shown.

## Motion

Arcs draw out from Ann Arbor and pins land once, when the page opens, when the filter or area changes, or when Replay is pressed. Nothing loops. With Reduce Motion, the finished map shows at once. This is a scoped exception to the workspace motion rule; see `docs/DESIGN.md`.

## Data and access

- `rush.placements` (`supabase/migrations/20261217200000_member_placements_map.sql`): RLS forced, no policies, no table grants. A row is either a member's own (`profile_id` set; the name shown is their current profile name) or a board entry (`profile_id` null, `person_name` set). Deleting a profile deletes their rows.
- `rush.placements_map()`, `rush.save_placement(target_id, expected_revision, payload)` and `rush.remove_placement(target_id)` check the caller on every call. They use the same readers and writers as the alumni directory: any active member except PANEL-only. The SQL removal function lets a caller with an existing profile remove their own entry after membership ends. The map and its controls require workspace access. Former members can ask the board to remove an entry.
- Edits carry an optimistic revision (a stale edit gets a 409). Saving an unchanged form makes no new revision.
- Audit events (`PLACEMENT_ADDED`, `_UPDATED`, `_REMOVED`, resource `Placement`) hold only whether it is a board entry, changed field names, the revision and whether the person removed it themselves. They never hold a name, employer, role or city.
- Routes: `POST /api/member/placements` (save; checks the same city list as the database) and `POST /api/member/placements/remove`.

## Map geometry and cities

- Cities: `src/lib/placement-map/cities.ts`. Keys are permanent. To add a city, add it there, update the database catalog through a migration, and run `npm run placement-map:generate`, which rewrites `src/lib/placement-map/geometry.ts`.
- The generator uses `d3-geo`, `topojson-client`, `us-atlas` and `world-atlas` (dev dependencies only; Natural Earth and US Census data, public domain). The page ships only SVG path strings. The land is drawn by the server component, so it isn't in the client bundle.

## Verification

- `npm run verify:placement-map`: applies the alumni and placements migrations to a disposable PostgreSQL 17 container (no network). It checks access by role, validation, own versus board entries, revisions and no-op saves, the 12-entry cap, removal after membership ends, which alumni fields the map can read, that audit metadata holds no values, and the profile cascade. One deliberate mutation (letting a member add someone else) made it fail.
- Unit tests: `src/lib/placement-map/model.test.ts` (city list against the migration's key rule and every map view, free-text city matching, input and response parsing, filters and grouping), `src/app/api/member/placements/route.test.ts` and `remove/route.test.ts`.
- Rendered with fictional preview fixtures at 1440 and 390 wide, in every area and filter, mid-animation and settled: no horizontal overflow and no console errors.
- Not verified: hosted Clerk and PostgREST, staging, real saves in a browser, Safari and Firefox.

## Rollout

1. Apply the migration to staging, then production. Until it is applied, the page shows "unavailable".
2. Tell members the page exists and ask them to add last summer and this summer.

## Owner decisions (defaults chosen)

- Every active member sees every name on the map. Should members be able to hide their name and show only employer and city?
- Board entries show a name the person didn't type. The page asks the board to add only people who agreed. Should board entries be company-only instead?
- A public, company-only version for the marketing site is not built.
- No retention or expiry. `docs/data-retention.md` should list placements next to alumni listings.
