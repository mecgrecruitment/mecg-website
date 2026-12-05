# MECG complete redesign: before rush, Winter 2027

Started December 2, 2026. Process: web-designer-pro plus design-system-workflow.

## Brief (owner answers, December 2, 2026)

- **Scope: everything.** The public site (home, work, team, join, contact), the applicant flow, and the member and board recruitment workspace.
- **Why:** the current site looks generic and templated, doesn't make students want to join, feels dated and flat, and is too busy.
- **Identity:** a fresh look. Keep the original gear logo. Blue and orange stay as brand anchors, but type, layout and how colour is used are all open.
- **Images:** real photos only. **No generated images of any kind.** The owner will supply a large set of photos.
- **Deadline:** rush next semester. The exact date of the first rush event is still unknown.
- **Feel (owner, December 2):** welcoming, not AI-looking, interactive.
- **Rush schedule:** the owner will provide it later.
- **Photo sources:** 99 photos recovered from git history into `photos-incoming/from-git/` (78 community shots, plus older board, founder and Chicago photos). The owner's Mac Photos library will be searched with the Pool CLI (pool.day, Mac only) to fill the gaps below.

## Current

Captured December 2, 2026 from the local preview harness with sample data, at 390 and 1440 px. Screens and scans are in `before/<page>/`.

### Audit

- **Slop faces:** the first-screen headline is "Pro bono consulting, from Michigan." with "Michigan" in blue (the one-coloured-word move). Every page opens with an uppercase tracked kicker. The Join page opens with a split hero, and the scan warns about it. The Team page headline "Different majors. One chapter." is a two-beat aphorism, and the scan warns about that too. Below the hero, most sections are type and hairlines with 01–05 numbered tabs. The home page and the `/work` page use isometric line-art illustrations in place of photos.
- **It doesn't sell to students:** the home page speaks to clients first ("Discuss a project"), and students get one secondary text link. The Join page's first screen is a blue block with a small photo, and its strongest content (why join, how selection works) sits below the fold as three equal columns of grey text.
- **Too busy:** the home page has hero, facts, logos, a 5-tab question explorer, a 4-step process selector, FAQ, and community. That's two interactive explorers on one page.
- **Flat:** photos sit in plain rectangles, and nothing overlaps anything. One cool-paper ground throughout, plus one blue band.
- **Scan FAILs**, ignoring the harness's own "Preview role" select:
  - Home: a control label wraps ("Recommend and hand off").
  - Admin: status labels wrap ("Waiting on applicant", "Passed application round").
  - Every page: `100vh` and `100vw` warnings.
  - Member: running text at 12px.
- **Workspace:** functional and task-first, but visually a default admin template. Every sidebar item uses the same document icon.

### Keep (the contract)

- The original gear logo and lockups.
- The real club photos: the PwC Chicago group, the Chicago River selfie, the chapter formal, the chapter presentation, the board portraits, the president's photo.
- The client logos (GM, LSX, Glo, Koops, Gypsy Spirits, Here Here Market) and the approval boundary for case studies.
- These facts: 70+ members, 30+ organizations, founded 2023 (first cohort Winter 2024), all majors, pro bono, one semester, 6–8 member teams, NDAs supported.
- Live recruitment dates and the availability routing on Join. The application flow and its validation behaviour (DESIGN.md "Application form").
- All workspace behaviour: Hash ballot, Speed Dating, Group Case, decisions, conflict checks, blind review, offline retry, and release. **This is a redesign of the visuals and layout, not of the recruitment logic.**
- Accessibility rules already in place: 44px targets, visible focus, Windows High Contrast borders, Reduce Motion.

### Lose

- The isometric line-art illustrations: the owner wants real photos only.
- The two interactive explorers stacked on the home page.
- The uppercase kickers on every section, and the numbered tabs.

## Decisions for the owner

1. **Who the home page is for during rush.** Recommendation: from January to the end of rush, students come first (Join is the main action on the home page) and clients get one clear path. After rush it switches back. This changes the navigation, so it's the owner's call.
2. **Which typeface.** Archivo plus the system sans may be replaced.
3. **The workspace's blue sidebar.** It was chosen on October 20 from three directions. It's in scope for the redo, but members already know it.

## Direction (December 3, 2026)

Three first screens were rendered (`explore/a.html`, `b.html`, `c.html`; shots in `shots/explore-*`, side by side in `shots/compare-abc.jpg`). The owner asked to keep building without choosing, so the recommendation is in progress and is still open to change:

- **First screen: B, "The trek."** Full-bleed chapter trek photos (the Bean, McKinsey, the Chicago River) change as the visitor scrolls past them in a sticky frame. "Welcome to MECG." (owner, December 3: a simple consulting line or "welcome to MECG"; it replaced "You'd be on this trip." and a short-lived "Everyone here was new once.") is set in Big Shoulders Display, uppercase, white with "MECG." in logo orange.
- **One section down: A, "The table."** Real prints the visitor can pick up and throw ("Come meet the rest of us."). This is the interactive part the owner asked for.
- **C lost** because it was too dark and had no point of light on arrival, which is not welcoming. Its line "Everyone here was new once." was tried as the headline and turned down by the owner.
- **Departure from the skill rule.** The three explorations share one richness source, photography, because the owner banned generated images and real photos are the strongest evidence. Grounds (image, light, dark), type and accents still differ.

### Tokens

`src/app/(marketing)/rush.css`, scoped to `[data-rush]`:

- **Colour (December 3, owner: "use the colours from the logo"):** every colour comes from the gear logo. Gear orange `#fe904d` is the one hot colour (actions, the hot word, the current page), always as a fill or as display type on dark, with ink `#1f0d00` on it (8.3:1). Orange text on light grounds fails contrast (2.3:1) and is not allowed. MECG blue `#3f63af` is the lit work card and small accents on light grounds (5.2:1 on the ground). CONSULTING light blue `#90b7fc` is the accent on dark (captions, the active dot, labels; 7.9:1 on deep). Shades of the logo blue's hue: deep `#102042` (grounds), ink `#0b1428`, ground `#eff3fb`, wash `#d2dff9`, muted `#3f4d69`. Maize is gone.
- **Type:** Big Shoulders Display carries display text; it was drawn for Chicago, where the treks happen. Public Sans carries text and UI. Both are self-hosted under SIL OFL.
- **Type, December 5 update (owner):** the site now uses one face, Funnel Sans (SIL OFL), chosen as the closest free match to Gerstner Programm, the grotesk on General Matter's site. Gerstner is a paid Forgotten Shapes release and is not copied here; with a licence it can replace `funnel-sans-latin-variable.woff2` in `src/app/fonts/sans.ts`. Display lines are sentence case, Bold 700, −0.02em tracking (General Matter's setting); section headings dropped from 112px to 88px max because the face is wider than Big Shoulders. The Big Shoulders and Public Sans notes below are history.
- **Shape:** 4 px for physical prints and small focus outlines, 12 px for fields and small tiles, 20 px for media and compact cards, 28 px for feature cards, and capsules for the floating controls and primary actions. In tightly nested groups, subtract the inset from the outer radius. A 44 px circular reel control has a 22 px radius, so a 4 px inset gives the outer capsule a 26 px radius.
- **Material:** The floating public header and applications notice share one navy glass treatment. The expanded menu, cards, fields, and content panels use solid fills. The glass falls back to solid navy without backdrop support or with reduced transparency or increased contrast, and to system colors in forced-colors mode. [Apple's guidance and web references](LIQUID-GLASS.md).
- **Navigation:** A slim, full-width strip over the photo aligns the logo, centered site links, and right-side account actions on desktop. At the top of a photo opening the strip has no fill: the links sit on the photo's own top scrim so the hero reads edge to edge. It takes the navy glass once the page scrolls or the phone menu opens. On phones, the menu opens below the same strip with the logo and trigger in place. The photo caption sits below the header.

### Home grammar

Each section answers one visitor question:

1. The reel: what is this, and would I fit?
2. The work card, crossing up out of the reel: what would I actually do? It carries the facts and the client names.
3. The photo table: who are these people?
4. How rush works: the four real steps from `RECRUITMENT_STEPS`, each with a photo.
5. The client band: I'm an organization, so where do I go?
6. Placements and the footer: these are still on the old system and get rebuilt next.

The home reel places small previous and next chevrons at the left and right edges of the photo. Each has a 44 px tap target and a visible focus state. The caption sits directly on the photo, separate from the controls.

The reel crossfades in 300 ms and shows the photo's position beside its caption. Chevron presses and CTA arrows use 150 ms feedback. The photo table opens a close-up on tap or keyboard activation, while drag and arrow keys still move the print. Its stacking stays below the header. Rush step numbers settle once when their cards enter view. Reduced motion skips those effects.

The current homepage puts a compact rush row below the reel. Public events show their date, calendar action, and directions when available. Between events the row points to applications, the interest list, or the Board depending on the published cycle. The work section uses a white ground and a pale blue brief with the first public case study and its deliverable summary. When no case is published, the brief shows how a semester project works. The photo close-up includes captions and previous/next controls. A vertical touch gesture over the prints scrolls the page, while a horizontal drag moves the print.

### Photo rules

- No drinks, cups or bar scenes. No shirts with crude text (community #41, #56 and #08 are excluded).
- December 4: The owner excluded `laptop-session.jpg` from future designs. The homepage Apply card uses the Keystone office visit photo, which also appears on Join.
- Each photo should appear once per site. The river photo currently appears twice, as a stopgap until the Pool finds arrive.

### Less on the page (December 3, owner: "reduce the amount of information")

Each section keeps one idea and one line at most. Cut from home: the founding-year stat, the table's extra sentence, the step descriptions (title and round type stay; details live on Join), the steps intro and footnote, the client band (the footer already carries "Let's talk about your project."), and the placements block (it stays on Join).

### Join (December 3)

Same system as home. One idea per section: the photo opening ("Join MECG.", the live status line and the main action), then the rush dates straight away (live events, the countdown, or the empty state with the interest form), why join (three photos), how rush works with what we look for, before you apply (materials plus what members owe the team), placements, questions, and the Team handoff. The header floats over the photo here too. The old split hero, page index, isometric chair and section kickers are gone.

### Team, Work, Contact and the shared endings (December 3)

- **Join photo:** the chapter in suits in front of the MECG slides replaced the St. Patrick's Day photo. The bright staircase photo (`members-board-professional`) was rejected: git history shows it was removed earlier as not a real MECG photo.
- **Team:** "Meet the club." (owner, December 3; was "Meet the chapter.") over the 2026 formal, then the board as portraits linking to LinkedIn, then the Join handoff. The second chapter section and its duplicate Chicago photo are gone.
- **Work:** "Bring us a question." over the PwC visit, four figures, the example questions (each still carries its area into the contact form), the client grid, the four project steps, practical details and a handoff to Contact. The isometric handoff drawing and the page index are gone.
- **Contact:** one deep page, "Get in touch.", the form on a white card, then what happens next, socials and the address.
- **Endings:** placements are a still row of six logos (the conveyor is gone), the page handoff is a big line plus one action, and the footer is the deep ground. The home footer keeps "Have a project for us?" as the client path; other pages hide it.
- **Type:** every public page now uses only Big Shoulders Display and Public Sans. The old global heading and form-control fonts are reset inside `[data-rush]`, and the old Contact, footer and handoff rules were deleted.

### Case studies, workspace and cleanup (December 3)

- **Case study (`/work/[slug]`):** the client question on a logo-blue card in a deep head, plain rows for context and delivery, the method steps in the same deep band as Work's project steps, and a handoff to Contact. It no longer uses `PageIntro` or `MarketingSection`.
- **Workspace and applicant flow:** page titles ("RECRUITMENT", "MY WORK") and the application step heading use Big Shoulders in uppercase at 800. The stage counts use 800, and empty stages are lighter in colour instead of hairline weight. Each sidebar link has its own icon.
- **Cleanup:** the Archivo-era weight and stretch overrides are gone. Ten home and explorer components no longer had importers and were deleted, along with `conveyor.css`, `public-home.css`, `public-composition.css` and `home/home.css`. Every remaining old public stylesheet was pruned at the selector level to rules whose classes still exist in the markup. That also cleared the raw-colour flags the token lint had carried.

### Every remaining screen (December 3)

- **Sign-in, password, access, check-in and 404 screens** (`PortalShell`) and the applicant portal heading use the uppercase display face and pill actions. The 404 now loads the site fonts (it renders outside the root layout), and its label reads "Page not found".
- **Workspace section headings** below 24px moved to bold Public Sans, because Big Shoulders reads thin at that size. Page titles stay in the display face.
- **Global error page** uses the two faces and pill buttons instead of a monospace label and system font.
- **Share images** use the same frame: "Welcome to MECG." (or the case-study title) on deep blue, with the chapter photo on the right. Satori needs static fonts, so `src/app/fonts` carries 800 and 500 cuts (`big-shoulders-display-800.ttf`, `public-sans-500.ttf`) made from the variable files. `next.config.ts` traces them for the per-request case-study image.
- **Redirects:** `/about` now goes to `/team` (the old `#our-history` anchor is gone), and `/socials` lands on the contact page's `#socials` block.

### Home on a laptop (December 3, owner: "this is ass, fix it")

On a short laptop window, the work card rose over the photo and covered "MECG." and the intro line. The card no longer overlaps the photo. It sits under the photos in one row with the client list. The headline is capped by window height as well as width (`min(13vw, 22svh)`), and phones get `19vw`. The middle shade over the photos is lighter so faces show, and the photo section scrolls for 220svh instead of 280svh.

## Rush features (December 3, 2026)

Five additions (member video clips were built, then removed at the owner's request on December 3). Anything that shows people or results stays hidden until real, consented content exists.

- **Rush links**: Admin → Rush links. The board names a flyer or post and gets a tagged link and a QR code. Visits are counted per tag per day, and a sign-up that arrives through a tag records it in "how heard". Needs the migration `20261203120000_rush_link_visits.sql` applied.
- **Rush week**: when a rush event is today or next, Home shows it under the reel with a countdown, directions and a calendar file. Join tags today's events.
- **Placements wall**: consented people with role and employer replace the logo row. Guide: `docs/content/placements.md`.
- **Case studies**: Admin → Projects. Guide: `docs/content/case-studies.md`.
- **Polish**: public pages crossfade (React ViewTransition, off under reduced motion); the photo table deals spare prints into random slots each visit; first images use `preload` (Next 16) and the later reel frames load at low priority.

## Applicant home (December 3, 2026)

- A deep navy welcome band carries the headline and a four-step progress track (Submitted, In review, Final review, Decision). Before, the current application never showed where it stood.
- Two columns: the application on the left; the schedule and recruitment dates on the right, in their own column so there is no gap under the schedule.
- The next-action card speaks first: an orange tint when there is something to do, a white card with a blue edge when there isn't.
- Resume and photo sit as a pair of file tiles; buttons are pills, like the public site.
- Message history and answers open with a + marker. Withdraw is small, at the bottom of the card.
- Bookings show a calendar tile; same-day times read "6:00 PM ET to 8:00 PM ET" without repeating the date.

## Rush tools, second round (December 3, 2026)

- **Founders on Team**: "How MECG started." beside the 2024 photo of Jonathan Fay and Aaryan Singh. The text is the club's own published history from the earlier About page, lightly edited, in the third person. `FOUNDERS_MESSAGE` in `src/lib/site-content.ts` is `null` and renders nothing; when the founders send a statement in their own words, set it there and it appears as a quote. Nobody should write it for them.
- **Rush calendar feed**: `/api/events/calendar.ics` serves every public event of the current cycle as one subscribable calendar (refreshes every 6 hours in most apps). Join and the rush-week card offer "Subscribe" (webcal) and "Add to Google Calendar". The single-event `.ics` route now uses the same builder, which folds long lines as RFC 5545 requires.
- **Applications-open banner**: a dismissible pill at the bottom of every public page while the cycle is taking applications, counting down to the deadline and linking to /apply. It disappears by itself when the window closes. The marketing layout revalidates every 60 seconds so the banner follows the cycle.
- **Paste the rush calendar**: Admin → Interviews → Add events. Paste rows from the sheet (Date, Event, Time, Location), check the preview, pick kinds and create them all. Check-in opens 30 minutes before each event and closes when it ends.
- **Check-in screen**: after creating or rotating an event's code, "Open check-in screen" shows a full-screen QR code and a live count for a laptop or projector at the door. It shows no names.
- **Rush funnel**: Admin → Rush links now starts with how many people joined the interest list, checked in, started and submitted an application, and the link table follows each link's sign-ups to check-in and application (matched by email).
- **Thank-you email**: a student's first check-in at an event sends a thank-you that names the next public event with a calendar link, and links to /apply while applications are open.
- **Draft nudge**: one email to anyone with an unsubmitted draft when the deadline is 48 hours away. Needs `20261203130000_application_draft_reminders.sql`; proof: `node scripts/verify-draft-reminders.mjs`.
- **Coffee chats**: Join has "Coffee chat before you apply." Requests land in Admin → Coffee chats, where the Board matches a member, marks it done or declines. Needs `20261203140000_coffee_chat_requests.sql`; proof: `node scripts/verify-coffee-chats.mjs`.
- **Not built**: "find someone in your major" on Team. The board list has no majors, and member majors are not published anywhere. The coffee chat form asks for a major so the Board can match by it instead.

## Join rush dates (December 5, 2026)

- **A printed programme, not a card grid.** The schedule is a list of hairline rows under one ink rule: a large Big Shoulders day numeral with the month and weekday beside it, the event name, a short time ("6–8 PM", "7:30–8:30 PM") and the room. The section states "All times Eastern" once beside the cycle name, so rows no longer repeat "EDT" twice.
- **One lit row.** The next upcoming event is the only white row: it bleeds 24 px into the gutter so its text stays on the column line, carries an orange "Next up" (or "Today") tag, a blue numeral and the only filled calendar button. Past events fade to half strength, show "Done" and drop the calendar action.
- **One subscribe action.** The calendar feed is a single ink pill ("Subscribe to rush calendar") with Google Calendar as the text link beside it. Each row's calendar link names its event for screen readers. On phones the non-next rows show the calendar action as a plain text link.
- The public rows no longer carry the workspace `recruitment-event` class, whose bordered-panel styles were leaking in. Date parts and the compact time range come from `src/lib/rush-dates.ts`.
