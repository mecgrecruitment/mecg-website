import "server-only";

export type ClubResource = {
  id: string;
  title: string;
  purpose: string;
  format: string;
  period: string;
  guidance: string;
  access: string;
  sourceKind: "drive" | "external";
  sources: readonly { title: string; url: string }[];
};

function official(id: string, title: string, purpose: string, access: string, url: string): ClubResource {
  return {
    id, title, purpose, access,
    format: "Official resource", period: "Reviewed November 12, 2026", sourceKind: "external",
    guidance: "Read the linked provider’s current terms before downloading, adapting, or using tools with client information. This resource does not imply a MECG partnership.",
    sources: [{ title, url }],
  };
}

export const resourceGroups: readonly {
  id: string;
  title: string;
  description: string;
  resources: readonly ClubResource[];
}[] = [
  {
    id: "templates", title: "Consulting templates",
    description: "Preparation worksheets, communication examples, and presentation starting points.",
    resources: [
      {
        access: "Google account with permission to the original required.", sourceKind: "drive",
        id: "behavioral-prep", title: "Behavioral interview preparation", format: "Google Sheets", period: "Term not specified",
        purpose: "Find the behavioral-preparation worksheets together instead of sorting through repeated file names.",
        guidance: "Two source files share the same title. Neither is designated as the master here; confirm the intended version before using it. Additional ‘Copy of’ files are omitted from this directory, not deleted from Drive. If using a worksheet, work in your own copy rather than changing a shared original.",
        sources: [
          { title: "MECG Behavioral Interview Preparation Template — source A", url: "https://docs.google.com/spreadsheets/d/1F8pfvlORvqMF4dQ2M2bZR5nM-x3XTyRQyK35TvBKjS4/edit" },
          { title: "MECG Behavioral Interview Preparation Template — source B", url: "https://docs.google.com/spreadsheets/d/1QiBFPxYhydO_2rwG4sU2D35clGDw7G25MQyS7XNjPa0/edit" },
        ],
      },
      {
        access: "Google account with permission to the original required.", sourceKind: "drive",
        id: "email-examples", title: "Email examples", format: "Google Docs", period: "Term not specified",
        purpose: "Locate the club’s sample-email document for reference when preparing a draft.",
        guidance: "Examples are references, not approval to send a message. Check the original and adapt names, facts, and context before use.",
        sources: [{ title: "Sample Email Examples", url: "https://docs.google.com/document/d/1-mw3bepuwB0r0aTRIcriQM9bOkf78UgC9sJ0WcqGf9w/edit" }],
      },
      {
        access: "Google account with permission to the original required.", sourceKind: "drive",
        id: "interview-guide", title: "Consulting interview preparation guide", format: "Word document in Drive", period: "Term not specified",
        purpose: "Open the interview-preparation guide listed in Consulting Resources.",
        guidance: "The source is an Office document. Other copies exist; this listing does not establish which version is authoritative. Review the original before relying on its advice.",
        sources: [{ title: "Consulting Interview Prep Guide.docx", url: "https://docs.google.com/document/d/1YwfQpVnG1K-BRO2MZ9Qw2QyGtuuz3aC2/edit" }],
      },
      {
        access: "Google account with permission to the original required.", sourceKind: "drive",
        id: "slide-deck", title: "MECG presentation deck", format: "Google Slides", period: "Term not specified",
        purpose: "Find the MECG slide deck alongside other consulting preparation materials.",
        guidance: "This deck has not been verified as the current brand master or a blank template. Review it before reusing layouts or claims; keep your working edits separate from the original.",
        sources: [{ title: "MECG Slide Deck", url: "https://docs.google.com/presentation/d/1jNCyqjouseHusj99auq0v2p-gHue9OZTjP-hphXimKg/edit" }],
      },
    ],
  },
  {
    id: "workshops", title: "Workshop materials",
    description: "Club workshop decks, with the source’s semester label preserved where available.",
    resources: [
      {
        access: "Google account with permission to the original required.", sourceKind: "drive",
        id: "ai-workshop", title: "AI workshop", format: "Google Slides", period: "Fall 2026 · F26",
        purpose: "Return to the deck titled F26 MECG AI Workshop.",
        guidance: "The semester comes from the source title. This listing does not confirm an event date, completion of the workshop, or the current accuracy of its contents.",
        sources: [{ title: "F26 MECG AI Workshop", url: "https://docs.google.com/presentation/d/1V8fdF1xvHPG3SyPSx1wlGqWnd-OcjkiNBVCTw4mLltM/edit" }],
      },
      {
        access: "Google account with permission to the original required.", sourceKind: "drive",
        id: "recruiting-workshop", title: "Recruiting workshop", format: "Google Slides", period: "Term not specified",
        purpose: "Find the Recruiting Workshop deck from the member-resource folder.",
        guidance: "The source title does not specify a semester. This is a learning resource, not a statement of MECG recruitment policy, deadlines, or evaluation criteria.",
        sources: [{ title: "Recruiting Workshop", url: "https://docs.google.com/presentation/d/1aMT8khCrRtA-__Nveco3Fvzuk1XKTsimS1RUE8cSweY/edit" }],
      },
    ],
  },
{
  "id": "case-interview-practice",
  "title": "Case interview practice",
  "description": "Practice structuring problems and explaining your reasoning. Firm interview guidance does not define MECG recruitment policy.",
  "resources": [
    official(
      "official-1", "McKinsey interview preparation",
      "Practice sample business cases and prepare detailed personal-experience examples.",
      "Public guidance and sample cases; no purchase needed to read. This does not grant access to assessments or imply MECG selection policy.",
      "https://www.mckinsey.com/careers/interviewing",
    ),
    official(
      "official-2", "BCG case interview preparation",
      "Practice structuring a business challenge, explaining calculations, and clarifying assumptions.",
      "Public guidance. Linked OneDay simulation has a separate sign-up; participation was not tested.",
      "https://careers.bcg.com/global/en/case-interview-preparation",
    ),
    official(
      "official-3", "Bain case interview preparation",
      "Use Bain’s Coffee Shop Co. and FashionCo. practice cases and case-performance guidance.",
      "Public hub and linked sample cases. External prep products linked from it have separate terms; do not assume those products are entirely free.",
      "https://www.bain.com/careers/hiring-process/case-interview/",
    )
  ]
},
{
  "id": "client-discovery-and-strategy",
  "title": "Client discovery and strategy",
  "description": "Understand the client problem, test assumptions, and explore business models.",
  "resources": [
    official(
      "official-4", "IDEO.org interview method",
      "Prepare interview roles and broad-to-specific questions; distinguish observations from interpretation.",
      "Method text publicly readable. Site also offers accounts; no account created. Obtain appropriate participant consent and protect confidential notes.",
      "https://www.designkit.org/methods/2.html",
    ),
    official(
      "official-5", "Stanford Design Thinking Bootleg",
      "Choose activities for empathizing, defining, ideating, prototyping, and testing.",
      "Public page with downloadable PDF. Explicit CC BY-NC-SA 4.0 license: retain attribution and check noncommercial/share-alike restrictions before adapting or using in a paid engagement.",
      "https://dschool.stanford.edu/tools/design-thinking-bootleg",
    ),
    official(
      "official-6", "Strategyzer Business Model Canvas",
      "Map customers, value, delivery, costs, and revenue on one page, then identify assumptions to investigate.",
      "Official tool advertised as free to download and share with the team; guided playbooks are paid. Download flow and reuse terms should be checked before redistribution.",
      "https://www.strategyzer.com/library/the-business-model-canvas",
    )
  ]
},
{
  "id": "market-research-and-data",
  "title": "Market research and data",
  "description": "Find original data and check its definitions before drawing conclusions.",
  "resources": [
    official(
      "official-7", "SBA market research and competitive analysis",
      "Frame research around demand, market size, location, saturation, pricing, and competitors.",
      "Public guidance with market-research and competitive-analysis sections. Old /business-guide/plan-your-business/market-research-competitive-analysis URL redirects here.",
      "https://www.sba.gov/counseling/plan-your-business/",
    ),
    official(
      "official-8", "Census Business Builder",
      "Find demographic and business data by location and business type; compare areas and download reports.",
      "Public Census page and linked tool. Check data vintage, geography, and definitions before using figures; interactive download workflow not exercised.",
      "https://www.census.gov/data/data-tools/cbb.html",
    ),
    official(
      "official-9", "BLS data tools",
      "Find official labor, wage, employment, inflation, and productivity series for market context.",
      "Public tables and data tools; API also offered. Check units, seasonal adjustment, geography, and reference period before comparing series.",
      "https://www.bls.gov/data/",
    ),
    official(
      "official-10", "World Bank indicators",
      "Find country-level economic, population, and sector indicators for international market context.",
      "Public indicator catalog. Coverage and methodology vary by indicator; check source notes, units, reference years, and licensing for any selected dataset.",
      "https://data.worldbank.org/indicator",
    )
  ]
},
{
  "id": "analysis-skills",
  "title": "Analysis skills",
  "description": "Develop spreadsheet and reporting skills with official learning material.",
  "resources": [
    official(
      "official-11", "Microsoft Excel help and learning",
      "Use official spreadsheet help and learning material while preparing a workbook or analysis.",
      "Public help content. Excel application access is separate and may require a license; no student entitlement assumed. Older video-training URL redirects here.",
      "https://support.microsoft.com/en-us/excel/",
    ),
    official(
      "official-12", "Microsoft Learn for Power BI",
      "Learn data connection, Power Query preparation, modeling, reports, and visualization through official learning paths.",
      "Public training catalog and learning pages. Sign-in may be used for progress; product sharing, instructor-led training, and certification have separate access/cost requirements.",
      "https://learn.microsoft.com/en-us/training/powerplatform/power-bi",
    )
  ]
},
{
  "id": "project-delivery",
  "title": "Project delivery",
  "description": "Plan the work, clarify decisions, and review progress with your team.",
  "resources": [
    official(
      "official-13", "Atlassian project plan template",
      "Define project roles, scope, milestones, and reference materials before delivery starts.",
      "Public instructions and example. Using the hosted template requires an Atlassian workspace/account and its plan limits; no club subscription assumed.",
      "https://www.atlassian.com/software/confluence/templates/project-plan",
    ),
    official(
      "official-14", "Atlassian project poster",
      "Keep the project problem, assumptions, supporting evidence, and possible solutions in a living reference.",
      "Public play instructions; hosted templates/tools have separate account requirements. Can apply the planning questions in an approved existing workspace.",
      "https://www.atlassian.com/team-playbook/plays/project-poster",
    ),
    official(
      "official-15", "Atlassian DACI decision framework",
      "Clarify the driver, approver, contributors, and informed participants for a specific decision.",
      "Public instructions. Optional Confluence template requires its own account; this is a proposed method, not MECG approval authority.",
      "https://www.atlassian.com/team-playbook/plays/daci",
    ),
    official(
      "official-16", "Atlassian retrospective",
      "Review what worked, identify improvements, and assign follow-through actions after a project milestone.",
      "Public play instructions. Optional Atlassian tools/templates have separate account terms; do not upload client information without authorization.",
      "https://www.atlassian.com/team-playbook/plays/retrospective",
    )
  ]
},
];
