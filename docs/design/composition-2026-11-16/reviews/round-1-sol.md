# Sol — independent composition review, round 1

## Verdicts

| Application | Verdict | Score |
|---|---|---|
| Website integrated composition | **REVISE** | **6.5/10** |
| Matching marketing applications | **APPROVE** | **7.5/10** |

These are independent visual judgments of this frozen candidate, not inherited token-kit approvals. Marketing approval means suitable local composition drafts; it does not authorize publication. Website revision is warranted by the hierarchy and evidence regressions below, despite real improvements to the service interaction.

## Packet integrity and review method

Manifest SHA256 independently calculated: `4198566873cc57f1d7c5de1e4c5d75f03faac68d98223820168deffaf6f8207a`. All **241/241** listed files exist and match their recorded SHA256; zero mismatches. Reviewed CONTRACT.md, PRODUCER.md, task.diff, changed-source.json, CURRENT-IDENTITY.md, LANGUAGE.md, COMPOSITION.md, relevant composition/source and interaction implementation, build/source-parity receipts, and check receipts. No delegates or implementation edits.

Actually viewed the supplied Home, Work, Join and Contact before/after PNGs at both 1440 and 390 widths; inspected native-size crops of tall pages, including mobile opening sequences and desktop Home proof/people. Viewed all twelve supplied focus screenshots, Contact success/error viewport evidence, both marketing overviews, and all six before/after native marketing PNG exports. Also inspected the three current exports resized in memory to **390px feed width**, and a baseline recruitment feed comparison. Crops/resizes were streamed without writing files. The native image viewer initially omitted some repeated artwork visually; independent ImageMagick image decoding/resizing showed the baseline marketing objects correctly. I do not treat those omissions as product defects.

I did not run a server, change the frozen product, rerun the suite, or interact with a live browser. The 214 checks, 17 interaction assertions and build result are producer receipts inspected here, not my own fresh execution. Supplied screenshots and source are adequate to make the composition findings below; they do not establish audience response or physical-device behavior.

## What improves, and what does not

The Strategy illustration is no longer an undersized stamp in a large empty panel. Its scale, readable question and shared destination now form a meaningful service composition. Selecting a service maps the question, approach, object and question-bearing Contact URL together. The blue rule and ruled action footer give the hero and service example a recognizable relationship. The brief/map distinction also avoids repeating precisely the same object in successive sections. Orange selection is legible without inventing a new identity. These are substantive improvements.

However, larger artwork has also enlarged the containers and displaced useful content. The site still repeatedly uses **label → isolated object → ruled caption inside an inset rectangle**. The labels explain the metaphor, but the objects remain largely exhibits beside the offer rather than working material that advances it. The clickable Home/service instances earn their containers more successfully than the static Work and Join instances. This is partial integration, not sufficient reason to say the original placement objection has been resolved.

Contact is the strongest restraint decision. Removing the desktop speech artwork pulls “What happens next” up beside the form and shortens the page. The mobile before/after is effectively unchanged in its opening form composition, so I do not credit it with a mobile spacing improvement it did not demonstrate. Work remains understandable and keeps documentary proof immediately after its expanded introduction, but its new mobile illustration adds a substantial interruption before that proof.

## Required website defects

### SOL-W01 — Medium: exhibition space outweighs the Home story

**Location/trigger:** `src/app/public-composition.css` — `.home-cover`, `.hero-working-sheet`, `.home-explorer`, `.question-composition`, and `.home-question .working-object`; Home section ordering in `src/app/(marketing)/home/page.tsx`. Observe `evidence/screens/home-1440.png` and `home-390.png` against their `evidence/before/` counterparts.

**Observed consequence:** At desktop, the hero is a four-line headline beside a roughly 626px-tall sheet; the service area then consumes roughly another 830px of sheet/list height. Short selector labels and questions are spread across very tall rows to accompany the illustration. Real client evidence now starts around 2700px down the desktop page, versus the facts/proof band directly after the baseline hero around 720px. On phone, a full brief sheet is followed by another large Strategy sheet before Operations and the remaining services. The initial expanded example was already interrupting the mobile selector list in the baseline; increasing its visual mass compounds that existing issue. The first two objects repeat an exhibition rhythm while proof waits behind the whole process section.

This is not an objection to the authorized question → investigation → evidence sequence. It is an objection to how much low-information space that sequence now requires. The result has clearer assets but weaker scanning and pacing.

**Correction:** Keep the larger semantic objects and unified service link, but tighten their framing and decouple short selector-row heights from illustration-driven panel height. Give the phone hero sheet a substantially more compact treatment; reduce the default example's interruption so visitors can discover other service areas promptly. Shorten the route to the existing evidence without deleting the narrative or reducing readable type. No identity redesign or additional assets are needed.

**Confirmation needed:** Fresh 1440/390 full-page and native opening/service crops showing the revised balance, plus 320 overflow and five-selection destination/focus checks. Show that enlarged objects still read clearly while alternate services and existing proof become easier to reach. A check count alone will not close this finding.

### SOL-W02 — Medium: the opening offer loses its student-led qualification

**Location/trigger:** `src/app/(marketing)/home/page.tsx`, `.home-cover-note`; before/after hero copy at both widths.

**Observed consequence:** The baseline explicitly says “We’re a student-led consulting group at the University of Michigan.” The replacement says “Pro bono consulting from the University of Michigan.” With the new abstract headline and no member photograph in the hero, a first-time visitor gets a weaker account of who provides the service. “For students: Join MECG” identifies a recruitment audience; it does not clearly identify the consulting team. Later text fixes the ambiguity, but the first-screen offer should not depend on it. This is a clarity regression, not a finding that institutional endorsement has actually been claimed or granted.

**Correction:** Restore an explicit student-led/student-team qualification in the opening offer while retaining the new question headline and semester/recommendation facts. For example, describe pro bono consulting by University of Michigan students. Preserve the approved factual scope.

**Confirmation needed:** Exact desktop/phone hero renders with readable revised copy and no new wrapping/CTA displacement problem.

### SOL-W03 — Medium: Join's metaphor replaces the evidence of belonging

**Location/trigger:** `src/app/(marketing)/join/page.tsx`, PageIntro aside; `evidence/screens/join-{1440,390}.png` versus corresponding baseline images.

**Observed consequence:** The baseline pairs “Bring your perspective” with real members together in Chicago. The new hero gives that space to an empty chair, followed by availability recovery, benefits, responsibilities and selection content. The first remaining people photograph is much farther down, in the selection section. The chair communicates “a place” through its caption, but the applicant sees no immediate evidence of the actual community. This is a loss of warmth and specificity on a recruitment route, not simply a preference for blue over paper. Home/Work/Join now opening with nearly the same framed-object rhythm also reduces route-specific character.

**Correction:** Retain the authorized chair motif, but reconnect it to real members near the invitation/early membership explanation. Reuse existing authorized documentary photography and captions; move rather than add a large new section. The chair should introduce belonging, not replace its only early evidence. There is no requirement to restore the exact baseline hero or its blue background.

**Confirmation needed:** Desktop and phone opening-through-membership crops showing the chair, actual people and application availability in a coherent sequence. Preserve current recruitment-status and recovery behavior.

## Marketing judgment and optional preferences

**No required marketing defect found.** The recruitment chair, Strategy map and engagement handoff correspond to the website topics. Text remains dominant, the three exports have usable whitespace, and the orange accent belongs to a meaningful object. At 390px, recruitment eligibility, the example/not-a-result disclosure, offer, semester duration and URLs remain readable. Recruitment makes no unsupported assertion that applications are open. Engagement is appropriately shorter than the portrait applications.

Baseline comparison matters: the native baseline exports already used these same large objects, pale surfaces and lower ruled handoffs. V2 mostly adds a blue top edge, changes headline weight/tracking and enlarges footer type, with a more specific “See how to join” CTA. The overviews show this clearly. These are modest refinements; the website moving toward the existing marketing composition accounts for much of the new resemblance. I approve the actual applications, not a claim that v2 radically reinvented their integration.

- **SOL-P01 — Low, optional:** On recruitment, the chair still sits apart from the text in the lower-right. Closer adjacency to the invitation could make the metaphor more immediate, but the present arrangement is readable and balanced. Not a blocker.
- **SOL-P02 — Low, optional:** In the 1200×630 engagement export at 390px, the destination/CTA is necessarily smaller than the main offer. It remains legible in this inspection; increasing its prominence would be a useful medium-specific refinement, not grounds to fail it.

## Interaction, missing proof and exclusions

Source supports a single service destination, decorative objects without extra keyboard stops, selected-state semantics, and finite four-frame animation: 500ms total with step boundaries at 25/50/75%, returning to rest. The fine-pointer/hover and reduced-motion media condition keeps touch/reduced-motion static. Supplied receipts corroborate all five service destinations and rest/focus behavior; focus screenshots visibly show blue outlines on paper/white, white on the closing brand surface and orange on the conveyor's dark surface. No demonstrated interaction regression warrants a required defect here.

**Missing proof/limits:** I have not watched the actual half-second animation in a browser; source and receipts cannot establish its perceptual quality. The main supplied Home render shows Strategy, not a native visual set of every selected service. 320px is covered by reported checks rather than an equivalent full visual screenshot set. Conditional recruitment-form states were not rerun. Cross-engine, screen-reader, physical-device, live delivery, platform crop and audience-response evidence remain absent as disclosed. None of these absences is evidence that those behaviors failed; any repair that changes their relevant surfaces must refresh the affected proof. The article itself was not used here for an independent frame-by-frame fidelity claim.

**Unrelated/pre-existing:** The conveyor's mechanical aesthetic and long lower-page content already exist in the baseline. The unavailable recruitment dates are an intentionally degraded fixture, not a new product outage. Neither deserves a new required finding in this bounded composition task. Existing mobile insertion of the expanded service panel is distinguished from the increased interruption in SOL-W01.

**Disagreements:** I agree with the producer's improved object scale, full-link service behavior and removal of Contact filler. I disagree that repeating a large working-sheet container establishes sufficient integrated composition by itself, or that retaining photography somewhere later preserves its earlier communicative role. I do not disagree with the chosen MECG objects, 2D adaptation, original gear, fonts or palette. I have not read other seats' reports and make no claim of council unanimity.

Use the single shared repair for SOL-W01–03 together, then perform at most the authorized fresh confirmation on the changed exact artifacts. Marketing needs no mandatory redesign. The website remains **REVISE** until those concrete changes are reviewed; passed checks and prior token approval do not close them.
