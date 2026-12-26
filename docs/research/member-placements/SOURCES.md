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

## Fall 2026 roster logo carousel

The Join page combines the five existing placements with employer names supplied
in the Fall 2026 MECG roster. The roster is the source of the internship claims.
The links below are the sources of the visual marks. Where a full wordmark was
unavailable, the carousel uses the organization’s published site icon. ESG,
DACLab, and Turner were omitted at the owner’s request.

- Abercrombie & Fitch — [source asset](https://corporate.abercrombie.com/wp-content/uploads/2022/11/AnF-Logo.svg)
- AHT Global — [source asset](https://ahtglobal.com/images/SVG/AHT%20Global%20Header%20Logo%202.svg)
- Ally — [source asset](https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=http://www.ally.com&size=128)
- Archwest Capital — [source asset](https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=http://archwestcapital.com&size=128)
- BlackRock — [source asset](https://s24.q4cdn.com/856567660/files/doc_multimedia/2026/5/1011106766/BlackRock_Wordmark_Blk_RGB-R-20%28003%29.jpg)
- Capital One — [source asset](https://www.capitalone.com/)
- Citadel — [source asset](https://d2qpirhrfplx04.cloudfront.net/535c433f-317a-4b68-93fc-180b27b2376c.png)
- Cummins — [source asset](https://www.uschina.org/wp-content/uploads/2017/09/cummins_logo_black_on_clear_background.png)
- Daimler Truck North America — [source asset](https://northamerica.daimlertruck.com/_assets/75f6226c09e5c007d8cd4cce58533bf2/Images/logo-dtna.svg)
- Dana Corp — [source asset](https://www.dana.com/globalassets/dana_logo.png)
- Deloitte — [source asset](https://www.deloitte.com/content/dam/assets-shared/logos/png/a-d/deloitte-print.png)
- Disney — [source asset](https://static-mh.content.disney.io/matterhorn/assets/goc/disney_logo_dark@2x-45d70f7dd57b.png)
- ESPN BET — [source asset](https://www.gamingintelligence.com/wp-content/uploads/2024/03/ESPN-BET-Logo-Primary.jpg)
- General Motors — existing copy in `public/images/clients/general-motors.svg`
- Goldman Sachs — [source asset](https://cdn.gs.com/images/goldman-sachs/v2/gs-favicon.svg)
- Helix Linear Technologies — [source asset](https://storage.googleapis.com/s.mkswft.com/RmlsZTpiMGIwMTc0OS1lMzIyLTQxY2MtYjcwZS1jNjYyNGMwNjkwOWY=/HLT%20logo.svg)
- Huntington Bank — [source asset](https://www.multivu.com/huntington/image/logo-pic.jpg)
- IBM — [source asset](https://assets.ibm.com/is/image/ibm/ibm-logo-2x1?ts=1796049779437&dpr=off)
- Jane Street — [source asset](https://www.janestreet.com/assets/logo_horizontal-16929188a56384c8e77bea91967c4553146ed7293f60a8f4f2ab6a06187881ce.svg)
- K2 Integrity — [source asset](https://t1.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=http://www.k2integrity.com&size=128)
- KLA — [source asset](https://d1io3yog0oux5.cloudfront.net/_188dfffe948655771a9ebb5f1b53c52e/klatencor/files/theme/images/logo.svg)
- Lockheed Martin — [source asset](https://www.lockheedmartin.com/content/dam/lockheed-martin/general/lm-logo.svg)
- Pennoni Engineering — [source asset](https://cdn.pennoni.com/website-media/2026/03/30131026/Pennoni-60-Logo-RGB_Black.svg)
- Pratt & Whitney — [source asset](https://prd-sc102-cdn.rtx.com/prattwhitney/-/media/extension-themes/pw-theme/logo/pw-logo.svg?rev=47cb54994ad1409a964c515ac9269df7&rid=a5829bdc17c74537842441a8a1b055f2)
- PwC — [source asset](https://cdn.phenompeople.com/CareerConnectResources/PACPACGLOBAL/images/pwc-updated-logo-2025-1750083412848.png)
- Razors Edge Ventures — [source asset](https://razorsvc.com/static/images/logo-razors-edge.svg)
- RJW Logistics — [source asset](https://rjwgroup.com/wp-content/uploads/2021/02/RJW_Full_Color_Logo.png)
- Stellantis — [source asset](https://cdn.worldvectorlogo.com/logos/stellantis-1.svg)
- Tenneco — [source asset](https://www.tenneco.com/content/experience-fragments/tenneco/language-masters/en/header/header-overlay/_jcr_content/root/header_copy/image.coreimg.svg/1786373689942/logo.svg)
- Tesla — [source asset](https://t3.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=http://www.tesla.com&size=128)
- The Keystone Group — [source asset](https://static.wixstatic.com/media/73565d_7a61809f88fd40cbabb618f1d4b65b52~mv2.png/v1/crop/x_4,y_2,w_4436,h_1981/fill/w_270,h_120,al_c,q_85,usm_0.66_1.00_0.01,enc_avif,quality_auto/Keystone-Master-Logo-7-28-21_cities.png)
- URBN — [source asset](https://www.urbn.com/static/images/logo-investor-relations.svg)
- Vertiv — [source asset](https://d1.awsstatic.com/onedam/marketing-channels/website/aws/en_US/product-categories/ai-ml/artificial-intelligence/approved/images/Vertiv-Logo-600x400.c8ede99f144aece9fe55ca0138b3300a8e76d152.png)
- Wexford Capital Partners — [source asset](https://ztjukvoqayopizaulnlv.supabase.co/storage/v1/object/public/logos/wexfordcp.com/sm-light.webp)

A few marks on the Join wall use white-on-transparent WebP versions in
`public/images/employers/mono/`, derived from the local source marks above
(`src/lib/placement-content.ts` names each file). Original assets are retained for
provenance.

## MECG Network slide

The owner supplied the 2026 MECG Network slide on December 4, 2026. Fifteen
additional organizations and their marks came from that slide. The slide
identifies them as part of the MECG network. It provides no individual placement
records. Existing logos also shown on the slide use their existing sources.

### Colour marks for the network organizations (December 6, 2026)

The owner asked for a colourful carousel. These network logos now use colour
versions instead of the white cutouts in `mono/`:

- BCG — [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Boston_Consulting_Group_2020_logo.svg)
- EY — [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:EY_logo_2019.svg)
- Ford — [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Ford_logo_flat.svg)
- Meta — [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Meta_Platforms_Inc._logo.svg)
- Microsoft — [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Microsoft_logo_(2012).svg)
- NASA — [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:NASA_logo.svg)
- SpaceX — [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:SpaceX_logo_black.svg)
- BNP Paribas, Blue Cross Blue Shield and United Airlines — the slide cutouts
  recoloured in brand colour (#00915A, #0072CE and #005DAA).

AlphaSights, ClearView, Cornerstone Research, INSIGHT2PROFIT and JPMorgan Chase
still use the dark cutouts until verified colour marks are sourced.

## Added logos

Fetched from Wikimedia Commons (rendered at 800px wide, trimmed, converted to WebP):

- Apple — [Apple logo black.svg](https://commons.wikimedia.org/wiki/File:Apple_logo_black.svg)
- KPMG — [KPMG blue logo.svg](https://commons.wikimedia.org/wiki/File:KPMG_blue_logo.svg)
- LEK Consulting — [LEK Logo.png](https://commons.wikimedia.org/wiki/File:LEK_Logo.png)

Employer marks are identifiers; their presence is not a sponsorship claim.
