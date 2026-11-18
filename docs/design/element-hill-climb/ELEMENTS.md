# Element roles and ownership

The unit of review is a reusable role with its important variants, not every
repeated DOM node. Whole pages and information architecture are scored separately.

| Group | Canonical implementation / content | Relationship to the whole |
|---|---|---|
| Brand mark | public/logos; SiteHeader, SiteFooter | Identity anchors arrival and closure |
| Desktop navigation | SiteHeader NAV_LINKS and pathname current state | Client/work, people/team and contact paths; Join and member access |
| Mobile menu | SiteHeader local open state and Escape/focus logic | Same routes with explicit menu state |
| Headline ladder | PageIntro, studio-craft.css; Home/Team covers | Individual page voice inside shared Archivo scale |
| Body/labels | Source Sans3; globals/identity/studio-craft | Reading measure, quiet support and small navigational cues |
| Grid/rhythm | MarketingSection, home.css, identity/studio-craft | Contained reading and full-width tonal rooms |
| Buttons/arrows | globals.css, studio-craft.css | Consistent action grammar and press/hover states |
| Text links/index | SiteHeader, Work public-page-index, page anchors | Where you are, what's next and long-page orientation |
| Imagery/captions | Existing real public/mecg and board files | Subject evidence; never invented people |
| Service selector | HomeProjectExplorer + SERVICES | One content source; selected area links to prefilled inquiry |
| Client profiles | ClientProjectGrid + PAST_PROJECTS | Real organization evidence, not employer placement |
| Engagement | HomeEngagement + ENGAGEMENT_STEPS/SEMESTER_FACTS | Selection describes output and client responsibilities |
| Team portraits | Team page + BOARD | Direct people/role identification and external profile |
| Recruitment | public-recruitment.ts + Join | Public RPC owns live status/events; explicit fallback |
| Preparation/FAQ | join-content.ts + Join | Explains expectations and selection without invented policy |
| Contact | ContactForm + FormField + contact-validation | URL prefill, editable state, explicit delivery/retry |
| Placement belt | MemberPlacements, LogoConveyor, placement-content | Separate, source-backed employer records and user-controlled motion |
| Handoffs/footer | PageHandoff, SiteFooter | Student-specific next steps and shared directory |

Visual styles are in three pre-existing layers plus the scoped craft layer.
Review this layering as maintainability evidence, but do not rewrite the whole
stylesheet during a design repair unless a concrete defect requires it. Private
workspace and database ownership are preserved. Public content ordering is open
to improvement; truth and authorization gates are not.
