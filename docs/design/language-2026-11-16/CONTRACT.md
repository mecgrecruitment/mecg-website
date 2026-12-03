# Shared design language implementation contract

Owner: Codex supporting Rahil. User request, November 16, 2026 in T3 96f9e218-44c1-42f2-aace-d51072e8d514: “Go ahead and implement this, use council to review and approve the updated design language. The design lanuage will be used for marketing as well”.

## Outcome and scope

Implement the previously proposed spacing, hierarchy, public navigation/control/form and responsive principles in the active MECG website. Establish one canonical token source, applied to real Home, Client Services and Contact tasks, shared public components and reusable marketing specimens. Preserve the original gear identity, blue/orange, Archivo/Source Sans, documentary photography, actual product facts and private workflow behavior. Generate a component specimen and editable/PNG marketing examples. These are local edits and drafts, not deployment or publication.

## Observable checks

- Canonical JSON and generated CSS agree; website and marketing use byte-identical shared roles and existing brand values.
- Actual public routes remain usable at 320, 390, 768 and 1440px with clear headings, actions, readable text, no document overflow and at least 44px main targets. Controls are 48px minimum where newly styled.
- Home service selection remains keyboard-operable, with matching selected text/artwork and a functioning question-bearing contact URL.
- Contact preserves error associations, sending lock, entered values and request identity across a failed/retried submission; successful confirmed response clears entered Name/Email and restores the prefilled Subject/Message. All POSTs in behavior proof are locally intercepted, never delivered.
- Mobile menu Escape/focus return, reduced-motion treatment, existing client interactions and recovery routes remain exercised.
- Marketing templates fit 1080×1080, 1080×1350 and 1200×630, preserve the example disclosure, use existing or explicitly identified paraphrased public copy, and are inspected at 390px feed width.
- Local production build and relevant tests pass; source changes are reviewed against the saved pre-task local versions, including pre-existing uncommitted work.
- Three-provider council independently reviews the exact source, renders and evidence. One initial round, one shared repair at most, one fresh confirmation at most. A rejection remains visible; missing seats are not approval.

## Baseline and boundaries

The active checkout had extensive prior local work. 65 source baselines are saved under the owner’s scratch baseline; baseline renders of Home/Work/Contact at 1440/390 were captured from an isolated source copy with no .env files. Current task files/diff will be retained in the review packet. No Git reset, branch checkout or deployment is performed.

One prerequisite build correction lies outside public UI: ResourcesPage's default empty argument made Next's generated PageProps include undefined. Removing that default and updating direct tests to pass an empty props object fixes the type boundary. Membership selection, authorization and resource filtering are unchanged; the existing membership/filter test passed. The initial build failure and later passing production build logs remain recorded.

Verification uses an isolated production source copy on 127.0.0.1:3157 with invalid provider configuration and no delivery credentials. Webpack is used because Turbopack rejects the shared node_modules symlink; the rejection and bundler difference are disclosed, not described as hosted CI. Browser evidence is Chromium on Linux. Live provider data, true email delivery, physical devices, actual social-platform crops, screen readers and real audience response are outside this local task.

## Current status

Initial implementation and verification in progress; independent council pending. See reviews/COUNCIL.md for the eventual exact-artifact decision and any remaining limits.
