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

- **Colour (December 3, owner: "use the colours from the logo"):** every colour comes from the gear logo. Gear orange `#fe904d` is the one hot colour (actions, the hot word, the current page), always as a fill or as display type on dark, with ink `#1f0d00` on it (8.3:1). Orange text on light grounds fails contrast (2.3:1) and is not allowed. The one exception (December 21) is the full stop that closes a page title, because it is punctuation and carries no information. MECG blue `#3f63af` is the lit work card and small accents on light grounds (5.2:1 on the ground). CONSULTING light blue `#90b7fc` is the accent on dark (captions, the active dot, labels; 7.9:1 on deep). Shades of the logo blue's hue: deep `#0b1339` (grounds; owner chose it December 7), ink `#0b1428`, ground `#eff3fb`, wash `#d2dff9`, muted `#3f4d69`. Maize is gone.
- **Type:** Schibsted Grotesk carries display text at 800 in sentence case (owner's choice on December 5, 2026, "simple but good", from ten rendered options; it replaced Big Shoulders Display). Public Sans carries text and UI. Both are self-hosted under SIL OFL.
- **Shape:** 28px cards, pill actions, 4px prints.
- **Navigation:** The 64 px header follows the hero gutters, with the logo at left, centered links, and account actions at right. A fine underline marks the current desktop page. The header sits directly on the photo at the top. After scrolling, an inset navy-glass surface appears with a hairline and 12 px corners. The phone menu opens within the same shape on solid navy. The photo caption sits below the header.

### Home grammar

Each section answers one visitor question:

1. The reel: what is this, and would I fit?
2. The work card, crossing up out of the reel: what would I actually do? It carries the facts and the client names.
3. The photo table: who are these people?
4. How rush works: the four real steps from `RECRUITMENT_STEPS`, each with a photo.
5. The client band: I'm an organization, so where do I go?
6. Placements and the footer: these are still on the old system and get rebuilt next.

The home reel groups the caption, progress marks, and 44 px previous and next buttons in a frosted charcoal pane below the header. A thin highlight defines the edge against the photographs. The pane uses a solid fill when blur is unavailable or the visitor prefers reduced transparency or higher contrast.

**Homepage corners.** Full-width sections and the hero-to-content edge are square. The case brief and photo prints use 4 px corners to read as paper. Rush-step photos and utility controls share 12 px corners. The photo viewer uses 20 px on the shell and 8 px on the image, derived from its 12 px inset. Primary buttons use capsules.

**Homepage entrance.** On a direct load, the centered MECG wordmark and orange period resolve over navy. The word then travels into the live headline over 680 ms while navy fades into the real club photo. The header fades in with the photo. The overlay is decorative and clears on input, scroll, or resize. Reduced motion and in-site visits show the hero immediately, and a CSS fallback clears the overlay if the handoff cannot start.

The reel crossfades in 360 ms when the next photo is ready. The incoming image settles from a 3.5% zoom with a slight shift in the chosen direction, and the photo caption and position indicator update together. Chevron presses and link arrows use 150 ms feedback. The photo table opens a close-up on tap or keyboard activation, while drag and arrow keys still move the print. Its stacking stays below the header. Each rush step settles once on entry, with the photo, number, and orange rule moving together. Opening the case-study deliverables or the rush event details rotates the chevron and fades in the content. Reduced motion shows the selected states immediately.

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
- **Endings:** Join shows a navy employer wall with two staggered rows of monochrome marks and visible employer names. Both rows advance together by swipe, keyboard scrolling or arrow controls. Reduced motion switches off smooth scrolling. The page handoff has a big line and one action, and the footer uses the deep ground. The home footer keeps "Have a project for us?" as the client path; other pages hide it.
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
- **Placements wall**: consented profiles appear below the employer logos with their role and employer. Guide: `docs/content/placements.md`.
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
- **Entrance (December 5).** The schedule's one signature move lives in `src/components/rush/rush-event-list.tsx`:
  - The ink rule draws left to right (1 s).
  - Then each row settles in reading order: its date numeral rises 0.35 em, its text and calendar action fade up 12 px, and its hairline draws across.
  - Rows that arrive together are staggered 90 ms, six at most. Rows reached later by scrolling start on arrival.
  - The next event's white card fades and scales up from 97% behind its text, and the "Next up" tag lands last.
  - Transform and opacity only, once per visit.
  - Without JavaScript or with Reduce Motion, the list is never armed, so every row is simply in place.
  - Hovering a plain row darkens its hairline (150 ms).

## Join review loop (December 5, 2026)

Three rounds of render, independent critic and fix, at 1440 and 390 px with sample rush data. Kept:

- **Rush dates:** finished events fold into one "Earlier this cycle" line, and the lit card clears its neighbours.
- **Hero:** the status line no longer says "Applications open" twice.
- **Interest list:** the heading is "Get recruitment updates", matching the hero action. On desktop the card is a 4/8 split, heading left and fields right.
- **How rush works:** a sticky intro column and larger step numerals.
- **What we look for:** a ruled four-column table on the page ground replaces the gradient panel.
- **Before you apply:** a one-line heading over a 7/5 split, with dashes for bullets.
- **Coffee chat:** on the shared 1320 px edge, with a full-height photo. "Before you apply." is now logo blue, because orange text fails on light grounds.
- **Edges:** How rush works, Before you apply and Questions share the 1320 px edge.

Left open for the owner:

- the critics' content suggestions (overlapping FAQ entries, moving "Your part once you're in", moving coffee chat above placements)
- every primary button in orange

## Join "Why join?" scroll sequence (December 5, 2026)

The owner asked for parallax after looking at meg-consulting.org's About page. We took its structure, not its look: a photo opens out of a small shape, then full-screen panels slide over each other. The type, colours and photos are MECG's own.

- **Opener:** `src/components/rush/rush-why-opener.tsx` pins the stage for 3 screens and writes the scroll progress to `--why-p`. A small rounded window of the chapter formal photo, the sharpest group photo at 2048 px, grows to full bleed. Its corners are gone by 80% of the reveal. The progress is smoothstep-eased and holds over the last 15% of the pin. The photo eases from 115% to 100%, framed on the faces from the first frame. "Why join?" rises from under the window and settles in the lower third, on a scrim weighted under the headline and clear of the faces.
- **Reasons:** each reason is a full-screen sticky panel that slides up over the last one, with a soft top shadow. Reason 01 uses the Capital One office visit (a 768 px source, so photo panels sit at half width, where it stays sharp) and reason 02 the chapter in suits on an office staircase (`members-board-professional.jpeg`, restored from history and used nowhere else). The Chicago River photo belongs to the full-width band below "How rush works". The Keystone visit stays only in the home page strip. "Learn across majors" is a type-only deep panel, with its large numeral as a faint light-blue fill, so none of the reason photos appears anywhere else on the site. Two older repeats remain open: the coffee-chat photo (Ann Arbor friends) is also in the home strip, and the hero (chapter presentation) is shared with Apply, Member, the portal and the share image. Where `animation-timeline: view()` is supported, each panel's photo also drifts slower than the page as it arrives.
- **Fallback:** with Reduce Motion or without JavaScript, the opener is one screen with the full photo and the panels are ordinary stacked sections. Content fits each panel down to 375×667; below 560px of height the panels stay in flow instead of pinning, so nothing is clipped.
- **Fix:** "How rush works" now pins inside its own column (`.rush-rounds-pin`), so it no longer slides over "What we look for".

- **Hill climb (December 5):** a circle iris, a split headline and a rounded window were each rendered at five scroll points and judged by an independent critic. The rounded window won (8/8/8/8) and scored 8/9/9/9 after one round of fixes, when the critic called it ready to ship.

## Previous homepage entrance and type study (December 5, 2026)

- **Type:** headings moved from Big Shoulders Display (uppercase, condensed) to Schibsted Grotesk at 800 in sentence case. The owner turned down Big Shoulders, Bricolage Grotesque and several other options before choosing it. Heading sizes came down about 20% for the wider face. The notes above that say "uppercase" or "Big Shoulders" describe the earlier state.
- **Entrance:** after General Matter's homepage (generalmatter.com). An ink curtain builds "MECG." letter by letter. The white drains out of the letters to show the hero photo through them, then the view rushes through the stem of the E onto the photo, and "Welcome to MECG." rises. That prototype played on a full page load only. Without JavaScript the reveal runs from CSS at 4 s; with Reduce Motion there is no curtain. The owner picked this "portal" version from three recorded candidates (the others were the word flying into the headline, and the four words folding into their initials).
- **Scroll:** the hero photo stays pinned and pushes in while the headline lines drift apart and blur, and the next section rises over it as a card. The figures under "Do meaningful work." count up the first time they come into view.

## Public scroll and motion (December 6, 2026)

- (The Join rush dates are an exception since December 21, 2026.) Keep headings, figures, rush dates, and timeline steps visible at their final positions. The Home hero scrolls with the page. On Join, a chapter photo introduces the reasons, which follow in content-sized sections.
- The Team photo band has a short image-only drift as it passes through the viewport. FAQ answers ease in when opened. Keep both static in reduced motion.
- Use the navigation surface change to keep the header readable over page content. The desktop rush guide can stay alongside the steps it introduces.
- Reserve short transitions for feedback when a visitor changes a photo, opens details, or navigates to another page. The direct-load Home wordmark is the signature entrance. Reduced motion shows those states immediately.
- (Superseded on December 21, 2026; see "Rush dates as a lineup".) Rush dates use boxed date stamps with a warm accent on the next event. One short orange line draws across the top of the date column when the first row enters view. The printed ticks at the edge of each stamp drift with the viewport while the date text stays still. Completed events use muted ink at full opacity. Reduced motion shows the line and ticks in their resting positions.

## Join page hierarchy (December 6, 2026)

The shorter chapter-photo hero keeps eligibility, application status, and the primary action together. The floating application banner is hidden on Join so the schedule stays visible on phones. Links below the hero lead to dates, selection, preparation, and membership. Dates and application guidance come first. One formal photo sits beside three reasons to join, followed by placements and questions. The public coffee-chat form and its availability check were removed from Join.

### Winter 2027 public schedule

Join, Home, and the calendar feed show upcoming public events. The January calendar supplies five public events while the live site still shows the prior application cycle. The live Winter 2027 cycle takes over its schedule once published. The announcement does not open applications or route signups to Fall 2026.

## Home as a scroll story (December 6, 2026)

The owner asked for the home page to tell the club's story as you scroll, with unitedcarriers.com (an Awwwards Site of the Day) as the structural reference. **This reverses the December 6 "Public scroll and motion" rule for Home only:** headings and figures on Home now play with the scroll. Join, Team, Work and Contact keep the December 6 rule.

**Taken from the reference:** tall sections whose sticky stage plays forward with the page's own scroll, one scroll-linked instrument per stage, words that darken from grey to ink, counts that run once, and a lighter phone version. **Not taken:** the WebGL globe and 3D vehicles (real photos only), and smooth-scroll libraries. Home keeps native scrolling.

Order: the reel → the rush row → **Story** → **Semester** → the photo table → **Your turn**. The old work card, client strip and photo step grid are gone from Home; their facts moved into the stages.

- **Story** (`StoryStage`, navy lightroom with a drifting blue light pool, 560svh pinned; the year is an odometer whose last digit rolls 3 → 4 → 6 in orange; photos sit at three depths and drift at depth-set rates): the year is the instrument. 2023 ("Michigan had few ways to try consulting outside the business school. So two engineering students started one.", words darkening as you scroll, with a 0.48 opacity floor so grey text still passes AA for large text) → Winter 2024 ("The first cohort joins. Any major, any year.") → 2026 ("Two founders. Now a club of 80+.", members counting from 2, majors, organizations). The founders' photo opens from a small window, then steps back as six club prints are dealt over it. The year is set huge and the prints never cover its last digit, because that digit carries the information. A white radial wash under the prints is the point of light.
- **Semester** (`SemesterStage`, logo blue, 330svh pinned): a 01/02/03 rail whose orange line fills with the scroll. The question (three real client questions from `SERVICES` on white briefs that fan out), the research (6–8 students, one semester, NDAs, senior review), the handoff (six client tiles land one after another, plus the case study link when one is published).
- **Your turn** (`YourTurn`, navy): the timeline's last stop, 2027 "You", in orange. "Winter 2027 / Your turn.", one line, the main action, "See rush dates", then the four rush steps. A view-timeline draws the timeline where supported.
- **Facts:** only what `site-content.ts` and `join-content.ts` publish. No milestones between 2024 and 2026 were invented. When the Board supplies them (first client, first trek, member counts by year), they go in as more stops on the Story stage.
- **Fallbacks:** `ScrollStage` arms only with motion allowed, at ≥901px wide and ≥560px tall. Phones and short windows get normal flow: prints deal in and counts run once on arrival. Reduce Motion and no JavaScript show every print, word and final number in place.
- **Photos:** the founders' photo now appears on Home and Team (the story needs it). `chicago-community-2026.jpeg` was left out because the river photo already appears on Home.
- **Left for later:** `rush.css` still carries the unused `.rush-work*`, `.rush-clients`, `.rush-facts` and `.rush-steps*` rules. They were not pruned because another session was committing to that file at the same time.
- History: recorded with `--force` against the October 19 MECG row. It is the same club identity (the owner fixed fonts, palette and real photos) with a lead reference, not a new look.

## Owner changes on December 6, 2026 (evening)

- **Home reel controls:** the owner turned down the frosted control pane and asked for the earlier look. The caption, title and progress dashes sit straight on the photo at top right with a text shadow, and the previous and next arrows sit at the left and right edges of the hero.
- **Header logo:** the MECG letters sit in the top part of the lockup, so the logo is nudged down 12.5% of its height to put the wordmark on the nav text line.
- **Rush dates:** the Join dates pin while the section scrolls. Each event takes the centre in turn, and a rail of dates jumps to any event. Reduce Motion keeps the plain list.
- **What We Look For:** a Join section after "How rush works", in the format of a reference the owner supplied. The fall retreat lake photo opens it under a navy wash, with "What We Look For" at right. A navy stage then pins while the four traits pass through the centre, and the two gears from the MECG logo turn with the scroll at their tooth ratio. Phones, short windows and Reduce Motion keep a plain list. It replaces the four-column traits table.
- **Photos:** "Why join?" uses the office-visit group in suits. Will Hernly, Donny Cooney and Giada Garzelloni use their professional headshots.

## Home semester section: photos and glass (December 7, 2026)

Owner: "make the homepage feel less flat", then "add some glass effects". The section was type and a logo table on flat blue, with each step named twice (rail and a large heading).

- **A photo per step**, none used elsewhere on Home: the club outside PwC in Chicago (the question), the office-visit group in suits (the research), and the club in front of the "Final Deliverable" slides (the handoff).
- **One name per step**: the rail names the step, so the step's label is screen-reader only when pinned; the step's sentence is its display line. Phones keep a small "01 The question" label.
- **Three layers**: blue ground, the photo (20 px), and a card (briefs, team size, recent clients) crossing the photo's left edge.
- **Motion** (from Awwwards sticky clip-path reveals and depth parallax): each photo wipes up over the one before and settles from a zoom, the image drifts inside its frame with the step's own scroll, and the card drifts about twice as far so it reads in front. Copy and card enter after the wipe; client logos land last. Reduce Motion, phones and short windows get the static layout.
- **Glass**: the cards are frosted light glass (white 86% to 70%, `blur(22px) saturate(1.5)`, a bright inner edge) and each photo carries a navy glass tag. This departs from the earlier rule that content cards stay opaque, at the owner's request. Both start solid and turn to glass only with backdrop support; reduced transparency and higher contrast keep them solid.

## Join flat spaces (December 7, 2026)

Owner: "how can we improve the flat spaces on the page", then "do all five join fixes". The fifth, the bonfire behind the closer, had already landed in #127. Everything here is static, so Join keeps the December 6 motion rule.

- **Grounds alternate:** Rush Dates (ground) → How rush works (white) → What We Look For (deep) → Before you apply (ground) → Why join? (white) → Questions (ground) → the bonfire closer (#127). Old `#how-we-evaluate` and `#prepare` paper rules in `public-pages.css` and `public-editorial.css` were removed so `rush.css` owns these grounds.
- **How rush works:** a line runs from numeral to numeral so the steps read as a route. The two scored rounds carry a blue "Evaluated Round" chip. Under the intro, a lit blue card says what counts (from the FAQ: attendance is never a score; Speed Dating and Interviews are scored) and links to What We Look For. No unused photo of members at work was available, so the card fills the empty column instead.
- **Before you apply:** one white paper notice with an orange tab and a layered navy-tinted shadow (`--rush-shadow-notice`). It hangs over the edge into Why join?.
- **Questions:** the side column stays on screen beside the list and adds a lit "Still unsure?" card with the board email. The questions sit on a white panel.
- Lit card text is full white, and the light inside the card is capped at 20% so the text keeps 4.5:1 at its brightest point.

## Home gear story (December 21, 2026)

The owner asked for a stronger identity on Home, then for a page that "should make us feel something" with the right amount of information. The page now tells one story with the logo's gears: a small gear arrives, meets a team, and sets something larger moving. This is a local candidate until the owner approves it. It replaces the year odometer and the per-year statistics.

- **Orange is the reader.** It marks the full stop in "Welcome to MECG.", "Your turn." and the buttons. Progress marks are white and the club's gears are blue. Gears are flat, with no gradient or glow. The full stop was briefly a gear; the owner removed it on December 21, 2026, so keep it a plain full stop.
- **Story, the table fills up (December 22, 2026):** the owner liked the photos coming together and asked for a story out of it. Four years, then a finale, on one pinned stage. 2023: the founders' print alone on the navy table. 2024: the Fall 2024 cohort and The Keystone Group land around it. 2025: Trek to Detroit, the Chicago trek and the retreat. 2026: the 2026 board, an office staircase and the formal. The founders' print is the largest and stays on top at the heart of the table; each year's prints are dealt around it, flying in from the lower right and settling with their shadow tightening, and older years settle back a little as the next land. The table is lit from behind the founders' print with a soft MECG-blue glow and the navy stages' grain. Finale: the pile slides out to make room and the dinner photo opens from exactly where the founders' print sat, so two people become everyone, under "Still making room." The year leads as a rolling odometer with an orange last digit, and the members, majors and projects row climbs at the foot of the column on its own between stops. The story's gears are gone; the photos carry it. Phones get each year's words, figures and prints in normal flow. Every print is a club photo not used elsewhere on the site; `formal-social-2026.jpeg` was left out because it shows a drink.
- **One composed table (December 23, 2026, candidate):** the owner said the 2026 table still felt off. Eight same-size prints floated around the founders, older ones were dimmed to grey, and some captions and photos were cut off. The prints now sit on one square table, so the arrangement is the same at every window size. The camera pulls back each year: the founders start large and end up among everyone. Nothing is dimmed, every caption stays readable, no print runs off the screen, and photos are cropped in on their people. Only the Fall 2024 print laps over the founders' print, on the stadium roof. This replaces the "older years settle back" dimming and the fixed founders size described above.
- **Dinner photo, brighter (December 23, 2026):** the owner asked for more light. The finale uses `chapter-dinner-lit.jpg`, and the navy shading now covers only the ceiling and the corner under the figures, so the faces stay lit. Recheck the figures' contrast if either changes.
- **Counts** come from `STORY_YEARS`, all four years. The 2025 line is the earlier published one.
- **Copy:** "Still making room." was drafted with Opus 4.5 and needs the owner's approval. The other lines were already on the page.
- **Semester:** one client question per screen, and one tone-on-tone gear behind the glass cards on the pinned desktop stage. NDA support stays on Client Services.
- **Your turn:** the lake photo, the headline and the actions, with no gears. The closing gear cluster (blue gears and an orange one rolling in) was removed on December 22, 2026: the owner found it redundant after the story's gears, and on phones it sat over faces.
- **Prints:** story photos carry their caption inside the white border, like the prints on the photo table.
- **Phones and Reduce Motion:** the same beats in normal flow. With Reduce Motion every gear rests in mesh. High-contrast mode hides the decorative gears.
- **Geometry:** `src/components/rush/mecg-gears.ts` computes the trains, and its test checks that teeth never cross. Gear sizes are composition, not data.

Still needed from the club: one publishable client project from question to outcome, two or three member quotes in their own words, and candid working photos.

## Elevate the public pages, keep the identity (December 21, 2026)

A first pass gave every public page its own look. The owner's direction: preserve the identity we had, that is the core, and elevate it. So the full-width navy-tinted club photo, the orange last word, rounded photos and cards, and navy grounds all stay. This is a candidate until the owner approves it. [page-briefs.md](page-briefs.md) has one brief per page.

- **Titles:** the last word is orange on photo or navy, on every page including Home. Orange words still never sit on light grounds.
- **Photo openings:** no tint over faces. The navy is a short shade under the menu and a rise behind the words. Each crop lifts the faces clear of the headline. Text over photos keeps 4.5:1, headlines 3:1; recheck both when a photo changes.
- **Our Team:** the staggered, rounded board portraits stay. The frames are square with a light zoom, because the owner found the first 4:5 crop too zoomed in. Heads stay close in size with eyes near one line, and hair and shoulders stay in view; `FRAMING` in `src/components/rush/board-portraits.tsx` holds the measurements, so add an entry when a portrait changes. The retreat photo falls into navy, and the founding story sits on that navy so "started." passes contrast.
- **Client Services:** photo and question list as before. The clients are a colour quilt (owner's pick from five options, December 23, 2026): each tile takes a colour from the client's own logo, General Motors is largest, and a clicked tile grows in place and pushes its neighbours aside, covering none of them. `work` in `PAST_PROJECTS` adds a "what we did" line; fill it only after the client and the board approve it. Add a client in `TILES` in `src/components/client-project-grid.tsx`; without an entry it gets a plain tile. The four project stages get one line each, naming what the client receives (owner's request, December 24, 2026); team, reviews, confidentiality and meetings stay in Practical details. The last number is orange. Phones put the line under its stage.
- **Join:** see "Join tells one story" below.
- **Contact:** the white rounded card stays, lit by logo blue. The board's portraits sit above the line that says the board reads the message.
- **Motion and copy:** nothing new moves on Team, Client Services, Join or Contact. No wording changed.

## Join tells one story (December 21, 2026)

The owner called Join the weakest page, then asked for a better story. Measured before the change: "Why Join?" started about eight screens down on laptop and phone, and "What We Look For" took 40% of the laptop page for 59 words. This is a candidate until the owner approves it.

- **Order:** the people, why join, how rush works, what we look for, before you apply, questions, see you at rush. A reason comes before any process.
- **Opening:** the Chicago River selfie instead of the classroom line-up, and the next event by name, date and time. The photo is no longer on Home.
- **Why Join?** Three reasons, each with its own photo, staggered like the board portraits.
- **How Rush Works** is one route of four numbered steps. The live dates sit inside step 1, so "See Rush Dates" still lands on them. The Apply step shows the published application window, or says the later dates are still to come. Never invent one.
- **What We Look For** was cut to one screen, then the owner asked for the pinned scroll and its gears back. See "The gears come back" below.
- **Cut:** two questions the steps already answer, a repeated "See Rush Dates" button and two of the four "nothing to memorize" lines.
- **Menu bar:** 96% navy once the page scrolls, on every page with a photo opening. At 66% headings showed through the logo.
- **Still needed from the club:** the application deadline, Speed Dating and interview dates, a line on what each event is, and two or three member quotes in their own words.

## Rush dates as a lineup (December 23, 2026)

The owner called the December 21 flight (one 3D camera, club photos, a white card, a track and a ruler) ugly but a good start, asked whether the photos were needed, and said to just show the dates. The lineup replaces it. It is a candidate until the owner approves it.

- **Idea:** every date stands on one line, and the page's own scroll moves the focus along it. The date in focus swells and shows its place and calendar button. The others stay readable beside it with their day, name and time.
- **Same family as Home:** the Home story's navy, soft MECG-blue light and grain; flat white numerals with the date in focus in orange, like the last digit of the year; light blue labels. No photos, card, track, stars or ruler.
- **The gear:** one tone-on-tone logo gear, as on Home's semester stage, stands on the line behind the numerals and rolls to the date in focus. It turns by the distance it covers.
- **Tried and dropped the same day:** flat numerals on plain navy (the owner found it flat) and solid block numerals on MECG blue (the owner found it too different from the rest of the site).
- **Getting around:** scroll, click a date, or tab to its calendar link. "See Rush Dates" lands on the first event.
- **Plain lineup instead:** windows up to 900px wide or under 600px tall, Reduce Motion, no JavaScript, forced colours, print, a single date, and schedules past six dates. Same type, one date under the next, the next date in orange.
- **Cost:** one screen plus 45% of a screen for each further date.

## The gears come back (December 21, 2026)

The owner asked to keep the earlier scroll-through story and its gears and to elevate that design. "What We Look For" on Join is pinned again. It is a candidate until the owner approves it.

- **One idea, second take (same evening):** the owner said the gear-with-a-window version still was not right. It read as clip-art: a plastic gear with a fake 3D edge, a photo in a porthole, and a list beside it that the gear did not touch. It is replaced by a wheel. The retreat photo fills the screen, then the top of one huge gear comes down through it until the club stands inside the rim with navy above the teeth. Each trait stands on its own orange tooth. Each step of scroll turns the wheel four teeth (22.5 degrees), so the next trait rolls up from the right and reads level at the top while the last one rolls off to the left. The gear is flat white-and-orange like the logo, with no bevel, no second gear and no sparks.
- **Depth in the navy (same evening):** the owner liked the wheel and asked for the blue to be less flat. The navy above the wheel is now lit from behind it: a MECG-blue haze over the crest, a thin CONSULTING light-blue edge along the teeth, corners falling away darker, and the Home reel's grain at 7%. It is light only, with no new motion, and it travels with the wheel as it rises. Text over it measures at least 9.3:1 for white body text and 5.4:1 for the orange heading at every size checked.
- **Cut along the way:** a third gear, spark showers, a dial, a photo that slid along the line of people, ghosted words, the porthole and the side list. The rush dates flight was left alone that evening; the lineup replaced it on December 23.
- **Phones** used to get a plain list. They now get the same scene; the wheel is sized to the window's height so the teeth stay chunky.
- **How:** `LookFor` paints the navy around the wheel and the four orange teeth on one canvas (`LOOK_WHEEL` in `mecg-gears.ts`, 64 teeth in the logo's tooth shape). The photo and every word stay page content; the traits are turned about the wheel's centre with CSS transforms. The photo is placed so the back row's heads stay below the tooth roots at every window size. Native scrolling only, and no frames run while the page is still.
- **Plain layout instead:** Reduce Motion, no JavaScript, forced colours, print and short windows (under 600px, or 700px on phones) get the photo, the logo gears and the four traits on one screen.
- **Unchanged:** the Home scroll story and its gears. The headline gear stays removed, as the owner asked.

## Light grounds, trial (December 21, 2026)

An audit of every public page found the identity lived in the navy scenes (the Home story, the rush calendar, the gear wheel) while the white and pale sections between them read as a generic template. The owner asked to trial the fix. It is one commit so it can be dropped.

- **Rack edges:** where a navy section meets a light one, the boundary is a gear rack in the logo's tooth shape. The upper colour's teeth hang into the section below; under a photo, the light section's teeth rise into it instead (Team and Join heroes, the end of the Join wheel). Light-to-light and navy-to-navy boundaries stay straight.
- **Heading mark, removed:** a three-tooth rack (blue, orange middle tooth) above each light-section heading was tried and removed on December 22, 2026 at the owner's request. The Before You Apply card keeps its orange bar.
- **Paper:** light grounds carry a faint navy-tinted grain.
- **Prints:** the Why Join photos have a white border, the photo table's shadow, and a slight tilt on wider screens.
- **Off:** forced colours and print drop the rack edges.


## Audit follow-through (December 22, 2026)

The owner asked to work through the rest of the December 21 audit.

- **Client wall (Client Services; superseded on December 23, 2026 by the colour quilt):** one ruled wall, three logos to a row on phones (it was two, about three screens of logos) and five on wide screens, with larger logos. Logos sit in greyscale at 80% until pointed at, focused or selected, which evens out the mixed quality of the files. The details still open directly under the tapped row.
- **Figures strip (Client Services):** "1 semester / 6–8 students / 30+ projects" is gone; the hero already says semester and team. "30+ projects since 2023" now stands beside "Who we've worked with", the list it proves.
- **Join steps 2–4:** on wide screens the dates stay full width as step 1, then Apply, Speed Dating and Interviews run across one row, a line carrying on from numeral to numeral, each step explained under its own number. Phones keep the vertical route.
- **Photo repeats:** Home's third reel slide (the Chicago river selfie) is gone because it is Join's opening photo, and the "National Champs" spare is off Home's table because the story now opens on the founders. Our Team's staircase strip is cut (below), which also removes its repeat on Join. The photo pool cannot remove every repeat. The Join dates no longer use photos.
- **Our Team:** the dark staircase strip between the board and the founding story is cut; the white board meets the navy story on a rack edge. The page now ends on its own line, "Talk to the board.", with Contact the board as the action and How to join beside it. Join keeps "See you at rush."
- **Home's ending:** "Have a project for us?" is a single quiet row with an outlined button under "Your turn.", so the page ends once and keeps one orange button on screen.
- **Contact:** Follow MECG and the address sit side by side under the form, so both columns end together instead of the left column running a screen past the form.
