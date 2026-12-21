"""Private, read-only audit for every retained company. No contact lists or provider calls."""

import argparse
import csv
import json
import re
import sqlite3
import unicodedata
from collections import Counter, defaultdict
from datetime import datetime, timezone
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit

from assessments import CONTACT, SERVICES
from bank import verify
from campus import campus_context, read_campus
from evidence import (
    apply_angle,
    apply_plan,
    apply_project,
    check_label,
    read_angles,
    read_evidence,
    read_plans,
    read_secondary,
)
from listings import (
    apply_gap,
    compare_listing,
    gap_checks,
    hold,
    identity_check,
    observed_listings,
    small_team,
)
from prompts import find_prompt
from publications import apply_publication, read_publications
from record_checks import (
    historical_reasons,
    link_families,
    read_families,
    repeated_passages,
)
from restrictions import apply_restrictions, individual
from scope_checks import check_refresh, compare_scope, read_checks, refresh_leads
from staffing import read_staffing, validate_project_checks

SUFFIX = re.compile(
    r"\b(incorporated|inc|llc|ltd|limited|pllc|corporation|corp|co|company|gmbh|united states)$"
)
DOMAIN = re.compile(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}")
PARKED = re.compile(
    r"\b(?:this domain (?:name )?is for sale|buy this domain|domain is parked|domain has expired|website coming soon)\b",
    re.I,
)
POSSIBLE_EXCLUSION = re.compile(
    r"\b(?:consultants?|consultancy|law(?:yers?)?|attorneys?|agency|advertising|private equity|venture capital|staffing)\b",
    re.I,
)


def normalized(value):
    value = unicodedata.normalize("NFKD", value).encode("ascii", "ignore").decode().lower()
    return " ".join(re.findall("[a-z0-9]+", value))


def name_key(name):
    value = normalized(name)
    while SUFFIX.search(value):
        value = SUFFIX.sub("", value).strip()
    return value.replace(" ", "")


def prior_domains(ledger):
    """Read only domain matches, never export ledger entries, dates, or people."""
    if not ledger:
        return set()
    with ledger.open(encoding="utf-8-sig", newline="") as stream:
        rows = csv.DictReader(stream)
        if not rows.fieldnames or rows.fieldnames.count("email") != 1:
            raise ValueError("Expected a private contacted ledger with an email column")
        domains = set()
        for row in rows:
            address = (row.get("email") or "").strip().lower()
            if address.count("@") != 1 or not DOMAIN.fullmatch(address.split("@")[1]):
                raise ValueError("Invalid entry in the contacted ledger")
            domains.add(address.split("@")[1])
    return domains


def overlap(hosts, previous):
    return any(
        host and (host == item or item.endswith("." + host) or host.endswith("." + item))
        for host in hosts
        for item in previous
    )


def directory_sources(db):
    # Only named public program directories. Never access people or general
    # contact routes. Do not interpret a portfolio listing as an introduction.
    programs = defaultdict(list)
    for record in db.execute("""SELECT DISTINCT org_id, value, source_url
        FROM routes WHERE kind='introducer' ORDER BY org_id, value, source_url"""):
        label, link = record["value"], record["source_url"]
        parsed = urlsplit(link or "")
        if (
            not label
            or len(label) > 90
            or CONTACT.search(label)
            or parsed.scheme != "https"
            or not DOMAIN.fullmatch(parsed.netloc)
            or parsed.query
            or parsed.fragment
            or not re.fullmatch(r"/[A-Za-z0-9._~/-]*", parsed.path)
        ):
            continue
        programs[record["org_id"]].append(dict(label=label, url=link))
    return programs


def prior_listing(record):
    """Link only to pre-existing organization profiles, never personal routes."""
    slug = record["slug"]
    if (
        isinstance(slug, str)
        and re.fullmatch("[a-z0-9][a-z0-9_-]{0,149}", slug)
        and record["yc_url"] == "https://www.ycombinator.com/companies/" + slug
    ):
        return dict(name="YC", url=record["yc_url"])
    if isinstance(record["wikidata"], str):
        match = re.fullmatch(r"https?://www\.wikidata\.org/entity/(Q[1-9][0-9]*)", record["wikidata"])
        if match:
            return dict(name="Wikidata", url="https://www.wikidata.org/wiki/" + match[1])
    return None


def repair_advice(row):
    """Choose a policy-respecting first step for missing pages."""
    problems = {p["issue"] for p in row["audit"]}
    if "Redirect outside company domain" in problems:
        return "redirect"
    if any(re.search(r"\((?:403|429|999|402)\)", msg) for msg in problems):
        return "restricted"
    if "No usable public text" in problems:
        return "text"
    if any("unavailable" in msg for msg in problems):
        return "failed"
    if problems:
        return "host"
    return "archive"


def usable_pages(bank, row):
    if not row["audit"]:
        return []
    domain = row["domain"]
    if not DOMAIN.fullmatch(domain):
        raise ValueError("Invalid company domain in source collection")
    original = bank / "snapshots" / (domain + ".json")
    pages = (
        json.loads(original.read_text())["pages"]
        if original.exists()
        else json.loads((bank / "directory/pages" / (domain + ".json")).read_text())
    )
    if len(pages) != len(row["audit"]):
        raise ValueError("Snapshot and directory differ in page count")
    verified = []
    for page, audit in zip(pages, row["audit"]):
        if audit["issue"] or not audit["url"]:
            continue
        url = urlsplit(audit["url"])
        if (
            url.scheme != "https"
            or url.netloc.lower().removeprefix("www.") != domain
            or url.query
            or url.fragment
            or page.get("issue")
            or page.get("url") != audit["url"]
            or page.get("checked", "")[:10] != audit["checked"]
            or not page.get("text")
            or sha256(page["text"].encode()).hexdigest() != page.get("digest")
        ):
            raise ValueError("Source metadata, host or text differs from the snapshot")
        verified.append(page)
    return verified


def check_order(row, info):
    """One next step per record. Every underlying warning remains available."""
    if row["state"] == "Excluded":
        return "excluded"
    if (
        row["state"] == "Hold"
        or info.get("restricted")
        or info.get("listingHold")
        or info.get("secondary", {}).get("step") == "hold"
    ):
        return "hold"
    if (
        identity_check(info)
        or info.get("family")
        or info.get("parent")
        or info.get("similar")
        or info.get("repeat")
        or info.get("sharedPage")
        or info.get("category")
        or info.get("parked")
        or info.get("flag", {}).get("kind") in ("change", "duplicate", "brand", "mismatch")
    ):
        return "identity"
    if info.get("gap") and (small_team(info) or info["gap"]["focus"] == "staff"):
        return "size"
    if not info["readable"] or info.get("project", {}).get("warning") == "date":
        return "source"
    if not info["nameMatch"]:
        return "identity"
    if small_team(info):
        return "size"
    if row["state"] == "Opportunity":
        if info.get("comparison", {}).get("result") == "overlap":
            return "scope"
        return "idea"
    if row["state"] == "Background" or row.get("question"):
        return "topic"
    return "passage"


def review_questions(path):
    result = {}
    if path:
        for line in path.read_text().splitlines():
            domain, question = line.split("|")
            if domain in result or not question.endswith("?") or CONTACT.search(question):
                raise ValueError("Duplicate or invalid discovery question")
            result[domain] = question
    if len({normalized(q) for q in result.values()}) != len(result):
        raise ValueError("Tailor each discovery question to its company")
    return result


def read_screens(path):
    """One excerpt screen per unblocked company outside the November shortlist."""
    screens = {}
    if path:
        for i, line in enumerate(path.read_text().splitlines(), 1):
            fields = line.split("|")
            if (
                len(fields) != 8
                or fields[0] in screens
                or CONTACT.search(line)
                or not DOMAIN.fullmatch(fields[0])
            ):
                raise ValueError(f"Check the fields and unique domain in screen {i}")
            screens[fields[0]] = fields[1:]
    return screens


def apply_screen(row, info, source, fields, today):
    if (
        row["short"]
        or row["reviewed"]
        or row["state"] != "Source found"
        or check_order(row, info) not in ("topic", "passage")
    ):
        raise ValueError("New screen conflicts with the shortlist or an existing restriction")
    index, quote, service, team, project, question, reason = fields
    for key in ("question", "service", "topic"):
        row.pop(key, None)
    if index == "-":
        if any((quote, service, team, project, question)) or not reason.lstrip("!").strip():
            raise ValueError("A screen without a usable passage needs one reason")
        if reason.startswith("!"):
            row["state"] = "Hold"
        row.update(reason=reason.lstrip("!").strip(), quote="", url="", idea="", team="")
    else:
        if (
            not index.isdecimal()
            or int(index) >= len(row["audit"])
            or service not in SERVICES
            or not all(t.strip() for t in (quote, team, project, question))
            or reason
            or not question.endswith("?")
        ):
            raise ValueError("A screen needs a cited passage, service, team, project and question")
        meta = row["audit"][int(index)]
        if (
            meta["issue"]
            or not meta["url"]
            or not any(
                p["url"] == meta["url"]
                and p["checked"][:10] == meta["checked"]
                and not verify(p, row["domain"], quote, today)
                for p in source
            )
        ):
            raise ValueError("Refresh the cited screening passage and check its ownership")
        row.update(
            quote=quote,
            url=meta["url"],
            service=service,
            team=team,
            idea=project,
            question=question,
            reason="Find a dated publication and confirm the current service before considering fit.",
        )
    row["screened"] = True


FLAG_KINDS = {
    "brand",
    "change",
    "duplicate",
    "mismatch",
    "weak",
    "scope",
    "team",
    "staff",
    "hiring",
    "timing",
    "stop",
    "preserve",
}


def read_flags(path):
    notes = {}
    if path:
        for i, line in enumerate(path.read_text().splitlines(), 1):
            fields = line.split("|")
            if (
                len(fields) != 6
                or fields[0] in notes
                or CONTACT.search(line)
                or not DOMAIN.fullmatch(fields[0])
                or fields[4] not in FLAG_KINDS
                or not fields[2].isdecimal()
                or not re.fullmatch("[0-9a-f]{64}", fields[3])
                or not 4 <= len(fields[5].strip()) <= 300
            ):
                raise ValueError(f"Check the review fields and unique domain on flag line {i}")
            notes[fields[0]] = fields[1:]
    return notes


def apply_flag(row, info, source, fields):
    """Answer the specific issue that prevented a project review. Never qualify a company."""
    expected, index, digest, kind, note = fields
    step = check_order(row, info)
    if (
        expected != step
        or row["reviewed"]
        or row.get("screened")
        or step not in ("size", "identity", "hold", "excluded")
        or (step in ("hold", "excluded")) != (kind == "preserve")
        or (kind != "preserve" and (row["state"] != "Source found" or row["short"]))
    ):
        raise ValueError("Reconcile the underlying restriction before using this note")
    if int(index) >= len(row["audit"]):
        raise ValueError("Missing source for the company check")
    page = row["audit"][int(index)]
    if (
        page["issue"]
        or not page["url"]
        or not any(
            p["url"] == page["url"] and p["checked"][:10] == page["checked"] and p["digest"] == digest
            for p in source
        )
    ):
        raise ValueError("The company page changed. Recheck the flag against the new source")
    info["flag"] = dict(
        kind=kind, note=note, url=page["url"], checked=page["checked"], original=expected, digest=digest
    )
    for field in ("question", "service", "topic"):
        row.pop(field, None)
    # Old keyword matches cannot establish a company fact or support an offer.
    row.update(quote="", url="", idea="", team="")
    if kind == "stop":
        row.update(
            state="Hold",
            reason="Resolve the change of ownership or operating status before further research.",
        )


def profile(record):
    # Historical research can direct a recheck. It cannot establish a current
    # headcount, role, relationship or open vacancy.
    data = dict(asOf=record["recorded"] or "", michigan=record["michigan"] == 1)
    sources = (record["sources"] or "").split(",")
    data["origin"] = (
        "YC"
        if "yc" in sources
        else "Wikidata"
        if "wikidata-mi" in sources
        else "Detroit Chamber"
        if "src:detroit_chamber" in sources
        else "Legacy directory"
    )
    if isinstance(record["team_size"], int) and record["team_size"] > 0:
        data["staff"] = record["team_size"]
    if record["parent_domain"] and DOMAIN.fullmatch(record["parent_domain"]):
        data["parent"] = record["parent_domain"]
    if record["jobs_date"] and record["total"] is not None:
        data.update(jobCount=record["total"], jobDate=record["jobs_date"])
    if record["restricted"] or record["campaign_conflict"]:
        data["restricted"] = True
    if record["industry"] in (
        "B2B",
        "Healthcare",
        "Industrials",
        "Consumer",
        "Fintech",
        "Real Estate and Construction",
        "Education",
        "Government",
    ):
        data["industry"] = record["industry"]
    return data


def add_example(row, casebook):
    """Suggest only examples explicitly matched in the private brief, inside the selected packet."""
    if row["validation"]["next"] != "idea" or not row.get("service") or not row.get("reviewed"):
        return False
    packet = "software" if row["service"] in ("Product", "Data", "Automation") else "strategy"
    row["packet"] = packet
    match = casebook.get("matches", {}).get(row["domain"])
    if not match:
        return False
    key, reason = match
    example = casebook["examples"].get(packet, {}).get(key)
    if not example or not reason.strip() or CONTACT.search(reason + example):
        raise ValueError("Check the case, its packet and the reason for the match")
    if (
        not re.fullmatch("[a-z]{2,40}", key)
        or len(example) > 130
        or len(reason) > 280
        or re.search(r"[\x00-\x1f<>|]", example + reason)
    ):
        raise ValueError("Check packet entry")
    row["example"] = {"title": example, "reason": reason, "key": key}
    return True


def audit(
    engine,
    data,
    questions,
    casebook=None,
    previous=None,
    screens=None,
    flags=None,
    observations=None,
    secondary=None,
    staff=None,
    projects=None,
    publications=None,
    gaps=None,
    families=None,
    archived=None,
    require_complete=False,
    plans=None,
    angles=None,
    campus=None,
    checks=None,
    staffing=None,
    refresh=None,
):
    today = datetime.now(timezone.utc).date()
    screens = screens or {}
    screened = set()
    flags = flags or {}
    observations = observations or {}
    secondary = secondary or {}
    staff = staff or {}
    projects = projects or {}
    plans = plans or {}
    angles = angles or {}
    campus = campus or {}
    checks = checks or {}
    staffing = staffing or {}
    refresh = refresh or {}
    if refresh.keys() - {r["domain"] for r in data["rows"]}:
        raise ValueError("Unknown company in the proposed updates")
    if staffing.keys() - {r["domain"] for r in data["rows"]}:
        raise ValueError("Unknown company in the staffing checks")
    if checks.keys() - {r["domain"] for r in data["rows"]}:
        raise ValueError("Unknown company in project scope checks")
    if campus.keys() - {r["domain"] for r in data["rows"]}:
        raise ValueError("Unknown company in campus references")
    if angles.keys() - {r["domain"] for r in data["rows"]}:
        raise ValueError("Unknown company in project discussion notes")
    if plans.keys() - {r["domain"] for r in data["rows"]}:
        raise ValueError("Unknown company in proposed tests")
    publications = publications or {}
    gaps = gaps or {}
    if publications.keys() & projects.keys():
        raise ValueError("Reconcile existing and replacement project evidence first")
    if flags.keys() & screens.keys():
        raise ValueError("Each company can have only one type of screen")
    all_questions = [*questions.values(), *(note[5] for note in screens.values() if note[5])]
    if len({normalized(q) for q in all_questions}) != len(all_questions):
        raise ValueError("Each individual question needs distinct wording")
    bank = engine / "data/w27-bank"
    db = sqlite3.connect((engine / "data/outreach.db").as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    try:
        programs = directory_sources(db)
        reasons = historical_reasons(db)
        records = {
            r["id"]: r
            for r in db.execute("""
            SELECT o.id, o.domain, o.sources, o.michigan, o.team_size, o.parent_domain,
                   date(o.retain_until) AS retain_through, o.campaign_conflict, j.total, date(j.fetched_at) AS jobs_date, date(e.at) AS recorded,
                   CASE WHEN json_valid(o.extra) THEN json_extract(o.extra,'$.industry') END AS industry,
                   CASE WHEN json_valid(o.extra) THEN json_extract(o.extra,'$.yc_slug') END AS slug,
                   CASE WHEN json_valid(o.extra) THEN json_extract(o.extra,'$.wikidata') END AS wikidata,
                   (SELECT min(url) FROM pages p WHERE p.org_id=o.id AND p.kind='yc') AS yc_url,
                   (EXISTS(SELECT 1 FROM claims c WHERE c.org_id=o.id) OR
                    EXISTS(SELECT 1 FROM do_not_contact d WHERE lower(d.value)=lower(o.domain)
                           OR lower(d.value) LIKE '%@'||lower(o.domain))) AS restricted
              FROM organizations o LEFT JOIN jobs j ON j.org_id=o.id LEFT JOIN enriched e ON e.org_id=o.id
             WHERE nullif(o.retain_until,'') IS NULL OR date(o.retain_until)>=date('now')""")
        }
    finally:
        db.close()
    rows = data["rows"]
    if (
        len(rows) != len(records)
        or {r["id"]: r["domain"] for r in rows} != {k: v["domain"] for k, v in records.items()}
        or len({r["domain"] for r in rows}) != len(rows)
    ):
        raise ValueError("Rebuild the retained company list before auditing")
    deadlines = [r["retain_through"] for r in records.values() if r["retain_through"]]
    data.pop("retainThrough", None)
    if deadlines:
        data["retainThrough"] = min(deadlines)
    if flags.keys() - {r["domain"] for r in rows}:
        raise ValueError("A flag refers to a missing company")
    if (secondary.keys() | staff.keys() | projects.keys() | publications.keys() | gaps.keys()) - {
        r["domain"] for r in rows
    }:
        raise ValueError("Additional evidence refers to a missing company")
    references = {}
    for key, record in records.items():
        listing = prior_listing(record)
        if listing:
            references[key] = listing
    links = Counter(p["url"] for p in references.values())
    if observations.keys() - links.keys():
        raise ValueError("One or more listings do not match an archived reference")
    repeated = repeated_passages(rows)
    groups = defaultdict(set)
    digests = defaultdict(set)
    pages = {}
    for row in rows:
        domain = row["domain"]
        key = name_key(row["name"])
        if len(key) >= 3:
            groups[key].add(domain)
        pages[domain] = usable_pages(bank, row)
        for p in pages[domain]:
            digests[p["digest"]].add(domain)
    encountered = set()
    matched = set()
    for row in rows:
        domain = row["domain"]
        info = profile(records[row["id"]])
        if previous and overlap([domain, info.get("parent")], previous):
            info["restricted"] = True
        selected = pages[domain]
        if not selected and row["state"] not in ("Excluded", "Hold") and not info.get("restricted"):
            info["repair"] = repair_advice(row)
        info["readable"] = len(selected)
        key = name_key(row["name"])
        info["nameMatch"] = len(key) >= 3 and any(
            key in normalized(p["text"]).replace(" ", "") for p in selected
        )
        if domain in repeated:
            info["repeat"] = repeated[domain]
        peers = groups[key] - {domain}
        if peers:
            info["similar"] = sorted(peers)
        if any(len(digests[p["digest"]]) > 1 for p in selected):
            info["sharedPage"] = True
        if any(PARKED.search(p["text"][:800]) for p in selected):
            info["parked"] = True
        if POSSIBLE_EXCLUSION.search(row["name"]):
            info["category"] = True
        if row.get("reviewed") and row["state"] == "Opportunity" and domain not in questions:
            raise ValueError("Each dated idea needs a discovery question")
        if domain in questions:
            if row["state"] not in ("Opportunity", "Background") or not row["reviewed"] or not row["url"]:
                raise ValueError("A discovery question requires a reviewed and cited finding")
            row["question"] = questions[domain]
            encountered.add(domain)
        if domain in flags:
            apply_flag(row, info, selected, flags[domain])
        elif domain in screens:
            apply_screen(row, info, selected, screens[domain], today)
            screened.add(domain)
        elif row["state"] == "Source found" and not row["reviewed"]:
            for field in ("question", "service"):
                row.pop(field, None)
            if check_order(row, info) not in {"identity", "size", "hold", "excluded"}:
                prompt = find_prompt(selected)
                if prompt:
                    row.update(prompt)
        listing = references.get(row["id"])
        if listing and check_order(row, info) not in ("excluded", "hold"):
            link = listing["url"]
            compare_listing(row, info, listing, observations.get(link), links[link] > 1, name_key)
        if domain in secondary:
            note = secondary[domain]
            info["secondary"] = note
            if note["step"] == "hold" and row["state"] not in ("Hold", "Excluded"):
                if note.get("lane") == "community":
                    hold(
                        row,
                        "Keep off the paid list. Verify the organization and its eligibility for a separate community project.",
                    )
                else:
                    hold(row, "Check the linked source and resolve the restriction with the board.")
        if domain in staff:
            item = staff[domain]
            info["staffEvidence"] = {**item, "check": check_label(item["range"])}
        if domain in projects and check_order(row, info) not in ("hold", "excluded"):
            apply_project(row, info, projects[domain])
        if domain in publications and check_order(row, info) not in ("hold", "excluded"):
            # A replacement never clears an identity or size warning. A newly
            # discovered source for a missing page still requires an owner check.
            apply_publication(row, info, publications[domain])
        if domain in plans and check_order(row, info) not in ("hold", "excluded"):
            apply_plan(row, info, plans[domain])
        # A new scope hold does not invalidate a prior missing-source note.
        if domain in gaps and (
            check_order(row, info) not in ("hold", "excluded")
            or info.get("secondary", {}).get("step") == "hold"
            and info.get("listing", {}).get("observed")
        ):
            apply_gap(row, info, gaps[domain])
        info["next"] = check_order(row, info)
        if info["next"] not in ("excluded", "hold") and programs[row["id"]]:
            info["programs"] = programs[row["id"]]
        if info.get("restricted") and row["state"] not in ("Excluded", "Hold"):
            # A later restriction always overrides the source evaluation.
            hold(row, "Reconcile prior activity or restrictions with the board.")
        if row["id"] in reasons:
            if row["state"] not in ("Hold", "Excluded"):
                raise ValueError("An older exclusion or hold must be preserved")
            info["priorReasons"] = reasons[row["id"]]
        row["validation"] = info
    # Related rows must all have their final restrictions before they are linked.
    link_families(rows, families or {})
    apply_restrictions(rows, archived)
    if require_complete and not all(map(individual, rows)):
        raise ValueError("An individual check is missing from this edition")
    for row in rows:
        domain, info = row["domain"], row["validation"]
        info["next"] = check_order(row, info)
        if info["next"] == "idea" and domain in checks:
            info["comparison"] = compare_scope(row, checks[domain])
            info["next"] = check_order(row, info)
        if info["next"] == "idea" and domain in staffing:
            info["staffing"] = staffing[domain]
        validate_project_checks(row, today, require_complete)
        if domain in campus and info["next"] not in ("hold", "excluded"):
            info["campus"] = campus_context(row, campus[domain], pages[domain])
        if casebook and add_example(row, casebook):
            matched.add(domain)
        if info["next"] == "idea" and domain in angles:
            apply_angle(row, angles[domain])
        if require_complete and info["next"] == "idea" and not info.get("discussion"):
            raise ValueError("Missing project discussion note for a company ready for idea review")
        if domain in refresh:
            check_refresh(row, refresh[domain], today)
            info["refreshLead"] = refresh[domain]
        # A reviewer decision belongs only to this exact evidence and metadata.
        info["version"] = sha256(json.dumps(row, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    print(
        "Proposed updates outside the evidence counts",
        len(refresh),
        dict(Counter(item["basis"] for item in refresh.values())),
    )
    if screened != set(screens):
        raise ValueError("A screen refers to a missing company")
    if encountered != set(questions):
        raise ValueError("Discovery question refers to a missing company")
    unique_questions = [
        normalized(r["question"])
        for r in rows
        if r.get("question") and (r["reviewed"] or r.get("screened"))
    ]
    if len(set(unique_questions)) != len(unique_questions):
        raise ValueError("Reconcile duplicate research questions after reviewing additional sources")
    if casebook:
        # New restrictions invalidate older suggestions. Never display an example
        # for such a company or let the old match override the new evidence.
        hidden = set(casebook["matches"]) - matched
        allowed = {
            r["domain"]
            for r in rows
            if r["validation"]["next"] in ("hold", "excluded", "source", "identity", "size", "scope")
            and r["reviewed"]
        }
        if hidden - allowed:
            raise ValueError("Case match requires an active, reviewed company without unresolved flags")
        print("Prior example suggestions withheld", len(hidden))
    print(
        "Staff references",
        len(staff),
        "with a numeric value",
        sum(x["range"] != "Unknown" for x in staff.values()),
    )
    print(
        "Linked organization groups",
        len({x["label"] for x in (families or {}).values()}),
        "covering",
        len(families or {}),
    )
    print("Preserved earlier screening reasons", sum("priorReasons" in r["validation"] for r in rows))
    print(
        "Profile checks on missing pages",
        dict(Counter(r["validation"]["gap"]["focus"] for r in rows if "gap" in r["validation"])),
    )
    print(
        "Additional company comparisons",
        dict(
            Counter(
                r["validation"]["comparison"]["result"] for r in rows if "comparison" in r["validation"]
            )
        ),
    )
    print(
        "University context",
        dict(Counter(r["validation"]["campus"]["kind"] for r in rows if "campus" in r["validation"])),
    )
    print(
        "Priority staffing searches",
        dict(Counter(r["validation"]["staffing"]["scope"] for r in rows if "staffing" in r["validation"])),
    )
    print("Verified additional pages", sum("publication" in r["validation"] for r in rows))
    print("Suggested roles and discussion notes", sum("discussion" in r["validation"] for r in rows))
    print("Expanded project briefs", sum(bool(r["validation"].get("project")) for r in rows))
    print("Examples to confirm against the private packet", len(matched))
    data["auditDate"] = today.isoformat()
    print("Individual warning checks", len(flags), dict(Counter(s[3] for s in flags.values())))
    print("Rows with a prior directory reference", sum("listing" in r["validation"] for r in rows))
    print("Unique profiles observed", len(observations))
    print("Secondary checks", len(secondary), dict(Counter(item["step"] for item in secondary.values())))
    print("Acquisition or status holds", sum(bool(r["validation"].get("listingHold")) for r in rows))
    print("Additional individual screens", len(screened))
    print("Additional questions", sum(bool(r.get("question") and r.get("screened")) for r in rows))
    print("Companies by next check", dict(Counter(r["validation"]["next"] for r in rows)))
    print("Distinct individual questions", len(unique_questions))
    print("Repeated saved openings", len(repeated))
    print("Archive-only checks", sum("archive" in r["validation"] for r in rows))
    print("Rows with individual model notes", sum(map(individual, rows)), "of", len(rows))
    print("Visible shortlist questions", sum(bool(r.get("question")) and r["reviewed"] for r in rows))
    print(
        "Active companies with historical directory sources",
        sum("programs" in r["validation"] for r in rows),
    )
    print(
        "Suggested source repairs for the shortlist",
        dict(
            Counter(r["validation"]["repair"] for r in rows if r["short"] and "repair" in r["validation"])
        ),
    )
    print("Passages with topic-specific research prompts", sum(bool(r.get("topic")) for r in rows))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("engine", "snapshot", "out"):
        parser.add_argument(name, type=Path)
    parser.add_argument("--questions", type=Path, required=True)
    parser.add_argument("--prior-ledger", type=Path)
    parser.add_argument("--screens", type=Path)
    parser.add_argument("--flags", type=Path)
    parser.add_argument("--listings", type=Path, action="append", default=[])
    parser.add_argument("--casebook", type=Path)
    parser.add_argument("--secondary", type=Path)
    parser.add_argument("--staff", type=Path)
    parser.add_argument("--projects", type=Path)
    parser.add_argument("--publications", type=Path)
    parser.add_argument("--gaps", type=Path)
    parser.add_argument("--families", type=Path)
    parser.add_argument("--archived", type=Path)
    parser.add_argument("--plans", type=Path)
    parser.add_argument("--angles", type=Path)
    parser.add_argument("--campus", type=Path)
    parser.add_argument("--comparisons", type=Path)
    parser.add_argument("--staffing", type=Path)
    parser.add_argument("--refresh-leads", type=Path)
    parser.add_argument("--require-complete", action="store_true")
    args = parser.parse_args()
    if args.snapshot.resolve() == args.out.resolve():
        parser.error("Choose a new output path")
    source = json.loads(args.snapshot.read_text())
    observations = observed_listings(args.listings, datetime.now(timezone.utc).date())
    audit(
        args.engine,
        source,
        review_questions(args.questions),
        json.loads(args.casebook.read_text()) if args.casebook else None,
        prior_domains(args.prior_ledger),
        read_screens(args.screens),
        read_flags(args.flags),
        observations,
        read_secondary(args.secondary, datetime.now(timezone.utc).date()),
        read_evidence(args.staff, datetime.now(timezone.utc).date(), "staff"),
        read_evidence(args.projects, datetime.now(timezone.utc).date(), "projects"),
        read_publications(args.publications, datetime.now(timezone.utc).date()),
        gap_checks(args.gaps, observations),
        read_families(args.families, datetime.now(timezone.utc).date()),
        args.archived,
        args.require_complete,
        read_plans(args.plans),
        read_angles(args.angles),
        read_campus(args.campus, datetime.now(timezone.utc).date()),
        read_checks(args.comparisons, datetime.now(timezone.utc).date()),
        read_staffing(args.staffing, datetime.now(timezone.utc).date()),
        refresh_leads(args.refresh_leads),
    )
    args.out.write_text(json.dumps(source, ensure_ascii=False, separators=(",", ":")))
