"""Derive a research question from one short, reproducible company passage.

All matches are suggestions. A match never changes fit, approval or review status.
"""

import re

# Ordered from specific workflows to broader topics. Keep materials, names and
# customer numbers out of the prompt itself. The adjacent quote supplies context.
TOPICS = [
    (
        "stock",
        r"stockouts?|inventory|replenish(?:ing|ment)|warehouse management",
        "Operations",
        "Inventory planning",
        "When recorded stock and available stock disagree, which handoff would you check first?",
        "Trace one product through receiving and fulfillment using fictional movements.",
    ),
    (
        "freight",
        r"dispatch(?:ing)?|freight|shipments?|last.mile delivery|truckloads?|route planning",
        "Operations",
        "Logistics",
        "When a delivery slips, who gets an updated estimate and when?",
        "Compare planned and actual arrival times for one route using sample timestamps.",
    ),
    (
        "supplier",
        r"purchase orders?|procurement|suppliers?|supply chain|sourcing materials",
        "Operations",
        "Procurement",
        "Which part of comparing supplier quotes takes the most checking?",
        "Prototype a quote comparison for one product family, including missing units and lead times.",
    ),
    (
        "quality",
        r"quality control|visual inspection|defect detection|quality assurance|product inspections?",
        "Data",
        "Quality",
        "How are repeat issues distinguished from one-off inspection findings?",
        "Design a defect summary for one product line with synthetic counts and explicit denominators.",
    ),
    (
        "production",
        r"assembly lines?|production (?:facilities|capacity|lines?|planning)|machining|fabrication|injection molding|manufacturing (?:facilities|operations|plants?)",
        "Operations",
        "Production planning",
        "Which handoff sets the pace for a representative order?",
        "Model one shift with sample processing times and compare two approaches to limiting queues.",
    ),
    (
        "service",
        r"field service|maintenance requests?|work orders?|equipment maintenance|repair services?",
        "Operations",
        "Field operations",
        "How is a service request routed when it requires a second visit?",
        "Map the path from intake to closeout for two fictional work orders and compare repeat visits.",
    ),
    (
        "locations",
        r"franchisees?|restaurants?|retail stores?|store locations?|store managers?",
        "Data",
        "Location operations",
        "What makes two locations comparable when teams review weekly demand?",
        "Design a store comparison using hypothetical totals adjusted for opening hours.",
    ),
    (
        "booking",
        r"scheduling|appointments?|reservations?|bookings?|time slots?",
        "Operations",
        "Scheduling",
        "Which resource limits the number of bookings a team can accept at once?",
        "Test two schedules with fictional bookings and compare how cancellations affect utilization.",
    ),
    (
        "billing",
        r"invoic(?:es?|ing)|accounts (?:payable|receivable)|billing (?:process|software)|reconcil(?:e|iation)",
        "Automation",
        "Billing operations",
        "What needs human review when a payment and an invoice fail to match?",
        "Build a small exception list for fictional invoices with missing or conflicting reference numbers.",
    ),
    (
        "integrations",
        r"developer tools?|webhooks?|apis?|sdks?|(?:data|software|native|platform|app|third.party|custom) integrations?",
        "Product",
        "Developer experience",
        "What must a new developer do between setup and the first successful example?",
        "Walk through one public integration guide, recording unclear steps and missing prerequisites.",
    ),
    (
        "support",
        r"customer (?:service|support)|support tickets?|help desk|contact cent(?:er|re)s?",
        "Automation",
        "Customer support",
        "What information makes a request easy to route on its first pass?",
        "Test a routing checklist on a small set of fictional requests and flag ambiguous cases.",
    ),
    (
        "learning",
        r"online courses?|training programs?|coursework|professional development|learning platform",
        "Product",
        "Learning product",
        "What must a first-time learner find between registration and the first lesson?",
        "Review one public course path and identify prerequisite questions it leaves unanswered.",
    ),
    (
        "onboarding",
        r"onboarding|new customers?|self.service|free trials?",
        "Product",
        "Onboarding",
        "Which step does a new user need to complete before seeing a useful result?",
        "Map one publicly documented setup path and test a shorter guide with a fictional account.",
    ),
    (
        "retention",
        r"renewals?|subscription (?:billing|plans?|management|renewals?|status)|customer retention|membership plans?",
        "Data",
        "Customer analytics",
        "How does the team distinguish a pause from a lost subscriber?",
        "Compare two definitions of retention using synthetic subscription histories.",
    ),
    (
        "reporting",
        r"business intelligence|dashboards?|data analytics|reporting tools?|data pipelines?|real.time analytics",
        "Data",
        "Analytics",
        "Which measure needs the clearest definition before two teams can compare results?",
        "Trace one published metric from its inputs to its display and document missing definitions.",
    ),
    (
        "workflow",
        r"workflow automation|automate[s]? (?:manual|repetitive)|document processing|data entry|automated workflows?",
        "Automation",
        "Process improvement",
        "Which exceptions should always be sent to a person for review?",
        "Build an evaluation set of routine and exceptional tasks with synthetic inputs.",
    ),
    (
        "market",
        r"market expansion|new markets?|distributors?|distribution partners?|resellers?|channel partners?",
        "Strategy",
        "Commercial strategy",
        "What would a new distributor need to compare before choosing a product line?",
        "Compare the public requirements for one distribution channel across three providers.",
    ),
    (
        "energy",
        r"charging stations?|ev charging|energy storage|solar panels?|renewable energy",
        "Strategy",
        "Market strategy",
        "Which use case can a potential buyer compare most reliably using public specifications?",
        "Build a table of comparable public specifications for one customer segment, marking missing units.",
    ),
]
RULES = [(key, re.compile(r"\b(?:" + regex + r")\b", re.I), *details) for key, regex, *details in TOPICS]
SKIP = re.compile(
    r"@|https?://|www\.|\b\d{3}[-.) ]+?\d{3}[-. ]?\d{4}\b|[\d$]{5,}|"
    r"privacy policy|cookies?|terms (of|and)|sign (in|up)|enable javascript|all rights reserved|"
    r"skip to|book a demo|click here|apply now|copyright|©|[<>|{}]|email protected|"
    r"ignore (?:all |the )?(?:prior|previous)|system prompt|read more|learn more|^\W*\d+:\d+|"
    r"\b(?:i|my|mine|testimonial|accordion|reviews?|affiliate|careers?|blog|login|demo|click|pricing|navigation)\b|"
    r"(?:get started|read the story|view all|try free|\.pdf|\.com|terms of|[“”$]|\d+%|(?-i:(?:[A-Z]\w* ){5,}))",
    re.I,
)


ACTION = re.compile(
    r"\b(?:we|our|can|help|manage|provide|offer|allow|support|enable|automate|handle|monitor|"
    r"connect|track|integrate|combine|bring|let|organize|process|create|deliver|include|build|"
    r"run|measure|match|turn|use|analyze|plan|compare|route|generate|improve|reduce|transfer|"
    r"optimize|design|serve|identify|simplify|schedule|simplifie|identifie|deliver|join|sync|"
    r"monitor|make|bring|give|streamline|report|collect|centralize|simplify|coordinate|ship)s?\b",
    re.I,
)


def find_prompt(pages):
    best = None
    score = -1
    for page in pages:
        text = " ".join(page["text"].split())
        for sentence in re.split(r"(?<=[.!?])\s+", text):
            if not 45 <= len(sentence) <= 260 or SKIP.search(sentence):
                continue
            words = sentence.split()
            if not 9 <= len(words) <= 30 or not re.search(r"[a-z]{3}", sentence):
                continue
            for key, pattern, service, team, question, idea in RULES:
                match = pattern.search(sentence)
                if not match:
                    continue
                offset = max(0, min(len(words) - 25, len(sentence[: match.start()].split()) - 9))
                quote = " ".join(words[offset : offset + 25])
                if (
                    not pattern.search(quote)
                    or quote not in text
                    or not ACTION.search(quote)
                    or not sentence.endswith(".")
                    or '"' in quote
                ):
                    continue
                # Prefer complete sentences over navigation fragments. This
                # choice ranks passages, never a company's likelihood of reply.
                strength = (
                    4 * (len(words) <= 25)
                    + 2 * sentence.endswith(".")
                    + 2 * bool(re.search(r"\b(?:we|our|helps?|lets?|enables?|offers?)\b", quote, re.I))
                    + int(len(words) >= 12)
                )
                if strength > score:
                    score = strength
                    best = dict(
                        quote=quote,
                        url=page["url"],
                        topic=key,
                        service=service,
                        team=team,
                        question=question,
                        idea=idea,
                    )
                break
    return best
