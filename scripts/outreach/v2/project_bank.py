"""Read-only, company-only projection of the private November bank and December audit.

No contacts, messages, browser claims or outreach drafts are exported. Run into
a private directory outside the repository, then use triage.ts to group parents.
"""

import argparse
import datetime as dt
import hashlib
import json
import os
import re
import sqlite3
import subprocess
from pathlib import Path
from urllib.parse import urlparse


def link(raw):
    try:
        parsed = urlparse(raw or "")
        host = parsed.hostname or ""
        if (
            parsed.scheme in ("http", "https")
            and not parsed.username
            and re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}", host)
            and not re.search(
                r"(?:^|\.)(?:linkedin\.com|apollo\.io|local|internal|invalid|onion)$",
                host,
            )
            and len(raw) <= 1800
            and not re.search(r"[\s<>@]", raw)
        ):
            return raw
    except ValueError:
        return ""
    return ""


def safe(value, length=500):
    # Never propagate addresses or phone numbers embedded in passages.
    s = " ".join(str(value or "").split())
    if re.search(r"@|(?:\+?1[-. ]?)?\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}\b", s):
        return ""
    return s[:length]


def day(value):
    try:
        return dt.date.fromisoformat(value).isoformat()
    except (ValueError, TypeError):
        return ""


def source(url=None, quote=None, date=None):
    return {"url": link(url), "quote": safe(quote, 1600), "date": day(date)}


def files_in(folder, name):
    path = folder / name
    return json.loads(path.read_text()) if path.is_file() else []


def local_site(bank, domain):
    if not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}", domain):
        return {}
    pages = files_in(bank / "directory" / "pages", domain + ".json")
    archive = files_in(bank / "snapshots", domain + ".json")
    if isinstance(archive, dict):
        pages += archive.get("pages", [])
    candidates = []
    for page in pages:
        url = link(page.get("url"))
        text = page.get("text") or ""
        checked = day(str(page.get("checked", ""))[:10])
        if (
            not url
            or not checked
            or page.get("issue")
            or len(text) < 150
            or (urlparse(url).hostname or "").removeprefix("www.") != domain
            or hashlib.sha256(text.encode()).hexdigest() != page.get("digest")
        ):
            continue
        candidates.append({"url": url, "checked": checked, "digest": page["digest"]})
    return max(candidates, key=lambda p: p["checked"], default={})


def signature(item):
    # The prior audit stamps the row again after appending the repeat check.
    data = {k: v for k, v in item.items() if k != "receipt"}
    return hashlib.sha256(
        json.dumps(data, ensure_ascii=False, sort_keys=True).encode()
    ).hexdigest()


def verified_repeat(row, receipt):
    if not receipt or not row.get("validation", {}).get("repeatCheck"):
        return False
    current = dict(row["validation"])
    version = current.pop("version", None)
    if signature({**row, "validation": current}) != version:
        raise ValueError("The saved research changed after its last check")
    checks = current.pop("repeatCheck")
    if (
        checks != receipt.get("pages")
        or signature(receipt) != receipt.get("receipt")
        or signature({**row, "validation": current}) != receipt.get("version")
    ):
        raise ValueError("The quote and repeat-check receipt do not match")
    return True


def directory_count(row, listing_data):
    listing = row["validation"].get("listing") or {}
    obs = listing.get("observed") or {}
    record = listing_data.get(listing.get("url"), {})
    if (
        listing.get("name") == "YC"
        and obs.get("domainMatch") is True
        and obs.get("status") in ("Active", "Public")
        and record.get("status") == obs.get("status")
        and record.get("websites") == [row["domain"]]
        and record.get("checked") == obs.get("checked")
        and day(record.get("checked"))
        and record.get("staff")
        and safe(record.get("name"))
    ):
        return {
            "publisher": "YC",
            "url": link(record["url"]),
            "domain": row["domain"],
            "count": record["staff"],
            "listedName": safe(record["name"]),
            "status": record["status"],
            "checked": record["checked"],
            "cache": safe(record.get("cache")),
        }


def sector_proposal(quote, industry):
    # A proposed sector for case matching. This cannot pass the gate by itself.
    patterns = [
        (
            "medtech",
            r"medical device|medical technolog|patient monitor|clinical diagnos|surgical|healthcare device",
        ),
        ("robotics", r"\brobot(s|ics?|ic systems)\b|cobot"),
        ("energy", r"battery|batteries|solar|energy (storage|systems)|electric grid"),
        (
            "mobility",
            r"automotive|automaker|autonomous vehicle|electric vehicle|e-mobility",
        ),
        ("logistics", r"logistics|fulfillment|freight|warehouse|shipment"),
        ("industrial", r"manufactur|factory|industrial|machining|assembling"),
        (
            "hardware",
            r"semiconductor|microcontroller|embedded systems?|hardware|sensor",
        ),
        ("fintech", r"fintech|bill payment|banking|card issu|payment processing"),
        (
            "ai",
            r"\bai\b|artificial intelligence|machine learning|language model|agentic",
        ),
        (
            "b2b software",
            r"saas|enterprise (application|software)|software platform|developer platform",
        ),
    ]
    for label, pattern in patterns:
        match = re.search(pattern, quote, re.IGNORECASE)
        if match:
            return label, match.group()
    if industry == "Fintech":
        return "fintech", "YC industry classification"
    return "", ""


def project(org, row, suppress, pending, bank, directory, checks):
    if row["domain"] != org["domain"]:
        raise ValueError("Directory mismatch. Refresh the joined audit first.")
    val = row["validation"]
    board = val["board"]
    aux = board.get("evidence") or {}
    staff = aux.get("staff") or {}
    activity = aux.get("activity") or {}
    funding = aux.get("funding") or {}
    brief = aux.get("test") or {}
    state, domain = row["state"], row["domain"]
    inactive = state in ("Hold", "Excluded")
    community = (
        org["track"] == "pro bono"
        or row.get("segment") == "nonprofit"
        or board["queue"] == "Community only"
    )
    company = org["display_name"] or org["name"]
    service = {
        "Product": "product",
        "Operations": "operations",
        "Data": "data",
        "Strategy": "diligence",
        "Automation": "automation",
    }.get(row.get("service"))
    kind = "nonprofit" if community else "unknown"
    match = re.search(
        r"(?<!\w)(?:we are |is |as )(?:an? |the )?(?:[a-z-]+ ){0,3}(consultancy|consulting firm|law firm|investment firm|venture capital firm|private equity firm|marketing agency|design agency|digital agency|staffing agency)\b",
        safe(org["description"]),
        re.IGNORECASE,
    )
    category_review = match.group(1) if match else ""
    # Ranges are separate from point estimates. Never turn a lower bound into
    # an exact headcount, nor an article date into a verified hiring event.
    staff_label = safe(staff.get("label"))
    observation = directory_count(row, directory)
    secondary_staff = val.get("staffEvidence") or {}
    staff_source = source(staff.get("url"), None, staff.get("date"))
    receipt = checks.get(str(row["id"]), {})
    original = (val.get("repeatCheck") or {}).get("primary") or {}
    primary = original.get("result")
    evidence = source(row.get("url"), row.get("quote"), row.get("date"))
    matched = (
        primary == "matched"
        and receipt.get("pages", {}).get("primary") == original
        and verified_repeat(row, receipt)
        and bool(re.fullmatch(r"[0-9a-f]{64}", original.get("digest", "")))
        and bool(day(receipt.get("checked")))
        and (urlparse(evidence["url"]).hostname or "").removeprefix("www.") == domain
    )
    site = local_site(bank, domain)
    if matched and day(receipt.get("checked")) > site.get("checked", ""):
        site = {
            "checked": day(receipt["checked"]),
            "url": evidence["url"],
            "digest": original["digest"],
        }
    # If a newer link differs, keep the matched dated headline with its own
    # source. Never attribute the index headline to the uninspected article.
    if (
        matched
        and row.get("sourceKind") in ("Publication", "Announcement")
        and evidence["date"]
    ):
        dated = evidence
    else:
        same = (
            link(activity.get("url")) == evidence["url"]
            and day(activity.get("date")) == evidence["date"]
        )
        dated = source(
            activity.get("url"), evidence["quote"] if same else "", activity.get("date")
        )
    comparison = val.get("comparison") or {}
    discussion = val.get("discussion") or {}
    proposed = bool(
        board["next"] == "idea"
        and matched
        and service
        and all(safe(brief.get(field)) for field in ("measure", "idea", "stop"))
    )
    sector, term = (
        sector_proposal(evidence["quote"], val.get("industry")) if matched else ("", "")
    )
    restrictions = []
    if inactive:
        restrictions.append(board["queue"] + " · " + safe(row["reason"], 230))
    if category_review:
        restrictions.append("Check organization type · " + category_review)
    if org["id"] in pending:
        restrictions.append("Review existing outreach claim")
    if domain in suppress or org["parent_domain"] in suppress:
        restrictions.append("Permanent suppression")
    cut = ""
    if board["queue"] == "Below minimum":
        cut = "Earlier size check found fewer than 10 employees"
    elif state == "Excluded" or row["tier"] == "X":
        cut = "Earlier exclusion · " + safe(row["reason"], 295)
    source_hold = safe(" · ".join(restrictions))
    research = {
        "kind": kind,
        "sector": sector,
        "service": service,
        "website": link(org["website"]) or site.get("url", ""),
        "evidence": evidence,
        "activity": dated,
        "liveOn": site.get("checked", "") if val.get("nameMatch") else "",
        "directoryStaff": observation,
        "staffSource": staff_source,
        "weeks": 8 if proposed else None,
        "funding": source(funding.get("url"), None, funding.get("date")),
        "michigan": bool(org["michigan"]),
        "trigger": safe(row.get("fact")),
        "conflict": safe(org["campaign_conflict"]),
        "projectIdea": safe(brief.get("idea")),
        "measure": safe(brief.get("measure")),
        "stop": safe(brief.get("stop")),
        "client": domain in {"gm.com", "acelfil.com"}
        or org["parent_domain"] in {"gm.com", "acelfil.com"},
        "priorHold": source_hold,
        "excluded": cut,
        "pausedPool": bool(
            row["tier"] == "C" and val["origin"] == "YC" and org["michigan"] != 1
        ),
        "reason": safe(row["reason"]) if not inactive else "",
    }
    return {
        "id": "w27-" + str(org["id"]),
        "parent": org["parent_domain"] or domain,
        "domain": domain,
        "aliases": [],
        "name": safe(row.get("name") or company, 160),
        "origin": "engine",
        "retainUntil": day(org["retain_until"]),
        "suppressed": domain in suppress or org["parent_domain"] in suppress,
        "research": research,
        "contact": None,
        "choices": {},
        "provenance": {
            "previousTier": row["tier"],
            "previousState": state,
            "source": safe(val["origin"]),
            "queue": board["queue"],
            "next": board["next"],
            "priorMatch": primary,
            "staffLabel": staff_label,
            "staffScope": safe(staff.get("scope")),
            "activityBasis": safe(activity.get("basis")),
            "activityStatus": safe(activity.get("access")),
            "quoteCount": row["matched"],
            "sourcesChecked": row["total"],
            "sectorHint": safe(val.get("industry") or row.get("segment")),
            "sectorTerm": term,
            "fundingBasis": safe(funding.get("basis")),
            "scopeAssumption": "Working limit of 8 weeks for one pilot. Confirm the proposed scope."
            if proposed
            else "",
            "siteChecked": site.get("checked", ""),
            "siteSource": site.get("url", ""),
            "siteDigest": site.get("digest", ""),
            "titleMatchChecked": bool(val.get("nameMatch")),
            "passageChecked": day(receipt.get("checked")) if matched else "",
            "passageDigest": original.get("digest") if matched else "",
            "sourceKind": safe(row.get("sourceKind")),
            "otherActivity": link(activity.get("url")),
            "otherActivityDate": day(activity.get("date")),
            "comparisonVerification": "Repeat capture"
            if matched
            and (val["repeatCheck"].get("comparison") or {}).get("result") == "matched"
            else "",
            "comparisonSource": link(comparison.get("url")),
            "comparisonResult": safe(comparison.get("result")),
            "comparisonQuote": safe(comparison.get("locate")),
            "comparisonChecked": day(comparison.get("checked")),
            "comparisonNote": safe(comparison.get("note")),
            "scopeQuestion": safe(comparison.get("ask")),
            "conversationIdea": safe(discussion.get("angle")),
            "functionalRole": safe(discussion.get("role")),
            "otherStaffSource": link(secondary_staff.get("url")),
            "otherStaffLabel": safe(secondary_staff.get("range")),
            "otherStaffLimit": safe(secondary_staff.get("scope")),
            "otherStaffChecked": day(secondary_staff.get("checked")),
            "legacySizeHint": safe(org["team_size"]),
            "question": safe(brief.get("question")),
            "issues": [safe(x) for x in row["issues"]][:8],
            "roleSource": bool(aux.get("roleSource")),
            "categoryReview": category_review,
        },
    }


def apply_public_receipts(items, path):
    """Validate the selected company-only excerpts. Never accept a gate or contact."""
    if not path:
        return
    if path.is_symlink() or not path.is_file() or path.stat().st_mode & 0o077:
        raise ValueError("Use a private company-only file with mode 0600.")
    batch = json.loads(path.read_text())
    index = {entry["domain"]: entry for entry in items}
    for domain, receipt in batch.items():
        if domain not in index or set(receipt) - {
            "size",
            "funding",
            "comparison",
            "classification",
            "nameChange",
        }:
            raise ValueError("Unrecognized domain or receipt field")
        row = index[domain]
        r, p = row["research"], row["provenance"]
        change = receipt.get("nameChange")
        if change:
            # Only an explicit old-to-new statement on the company site can
            # update the suggested display name. A VP's saved name is separate.
            url = link(change.get("url"))
            host = (urlparse(url).hostname or "").removeprefix("www.")
            excerpt = safe(change.get("excerpt"))
            current = safe(change.get("current"), 160)
            if (
                not current
                or current == row["name"]
                or change.get("old") != row["name"]
                or row["name"] not in excerpt
                or current not in excerpt
                or host != domain.removeprefix("www.")
                or not day(change.get("checked"))
            ):
                raise ValueError("Verify the new name at the company domain")
            p.update(
                priorCompanyName=row["name"],
                companyNameSource=url,
                companyNameQuote=excerpt,
                companyNameChecked=change["checked"],
                currentCompanyName=current,
            )
            row["name"] = current
        size = receipt.get("size")
        if size:
            if (
                domain != size["domain"]
                or not link(size["url"])
                or not day(size["checked"])
                or not safe(size["excerpt"])
            ):
                raise ValueError("Incomplete size receipt")
            other = size.get("comparison")
            if other and (
                not link(other.get("url"))
                or other["url"] == size["url"]
                or not day(other.get("checked"))
                or not safe(other.get("excerpt"))
            ):
                raise ValueError("Check the second employer-size source")
            r["sizeSignal"] = size
        funding = receipt.get("funding")
        if funding:
            claim = source(funding["url"], funding["quote"], funding["date"])
            if not all(claim.values()) or not re.search(
                r"(?i)rais|fund|series [a-z]\b|round|financing", claim["quote"]
            ):
                raise ValueError("Check funding source, passage and announcement date")
            if not safe(funding.get("basis")):
                raise ValueError("Specify how the funding date was chosen")
            r["funding"] = claim
            p["fundingBasis"] = safe(funding["basis"])
        repeat = receipt.get("comparison")
        if repeat:
            if not (
                repeat.get("url") == p["comparisonSource"]
                and repeat.get("excerpt") == p["comparisonQuote"]
                and day(repeat.get("checked"))
                and repeat["method"] == "Public page inspection"
            ):
                raise ValueError("Reopen the support page and verify this passage")
            p.update(
                comparisonVerification="Public page inspection",
                comparisonChecked=repeat["checked"],
            )
        note = receipt.get("classification")
        if note:
            # A directional sector and project review can never fill the gate,
            # confidential ledger, contact or human sign-off fields.
            if (
                not p["passageDigest"]
                or p["passageDigest"] != note["passageDigest"]
                or not p["comparisonQuote"]
                or p["comparisonVerification"]
                not in ("Repeat capture", "Public page inspection")
            ):
                raise ValueError("The classification needs both original sources")
            for key in ("sector", "basis", "scope", "test", "owner", "stop"):
                if not safe(note.get(key)) or safe(note[key]) != note[key]:
                    raise ValueError("Incomplete or unsafe classification detail")
            r["sector"] = note["sector"]
            p.update(
                sectorTerm=note["basis"],
                projectReview=note["scope"],
                acceptanceCheck=note["test"],
                decisionOwner=note["owner"],
                previousIdea=r["projectIdea"],
                previousMeasure=r["measure"],
                previousStop=r["stop"],
            )
            # Preserve the complete proposal for internal scoping. Only the first
            # sentence is an editable idea in the draft, with no test results.
            r["projectIdea"] = re.split(r"(?<=[.?!])\s+", note["scope"], maxsplit=1)[0]
            r["measure"] = note["test"]
            r["stop"] = note["stop"]


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--receipts",
        type=Path,
        help="Optional dated public excerpts and proposed classifications by domain",
    )
    parser.add_argument(
        "--bank",
        type=Path,
        help="Original W27 bank directory containing public page captures",
    )
    for k in ("database", "audit", "out"):
        parser.add_argument("--" + k, required=True, type=Path)
    args = parser.parse_args()
    if not args.out.is_absolute() or args.out.resolve().is_relative_to(
        Path(__file__).resolve().parents[3]
    ):
        raise SystemExit("Use an absolute path outside the website.")
    args.out.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    if args.out.parent.stat().st_mode & 0o077:
        raise SystemExit("Use a private output directory with mode 0700.")
    if (
        subprocess.run(
            [
                "git",
                "-C",
                str(args.out.parent.resolve()),
                "rev-parse",
                "--show-toplevel",
            ],
            capture_output=True,
            check=False,
        ).returncode
        == 0
    ):
        root = subprocess.check_output(
            [
                "git",
                "-C",
                str(args.out.parent.resolve()),
                "rev-parse",
                "--show-toplevel",
            ],
            text=True,
        ).strip()
        if subprocess.run(
            ["git", "-C", root, "check-ignore", "-q", str(args.out.resolve())],
            check=False,
        ).returncode:
            raise SystemExit("Keep private data out of git.")
    db = sqlite3.connect(args.database.resolve().as_uri() + "?mode=ro", uri=True)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA query_only=ON")
    db.execute("BEGIN")
    rows = json.loads(args.audit.read_text())["rows"]
    # Read domain suppressions only. Address-level suppression is checked at
    # enrollment inside the private application, never exported with the bank.
    suppress = {
        r[0].lower()
        for r in db.execute(
            "select value from do_not_contact where value not like '%@%'"
        )
    }
    pending = {r[0] for r in db.execute("select org_id from claims")}
    orgs = {
        r["id"]: r
        for r in db.execute(
            "select id, domain, name, display_name, parent_domain, website, description, track, team_size, michigan, campaign_conflict, retain_until from organizations"
        )
    }
    if set(orgs) != {r["id"] for r in rows} or len(orgs) != len(rows):
        raise ValueError("Every organization must appear exactly once in the audit")
    inputs = args.audit.resolve().parent / "inputs"
    directory = {item["url"]: item for item in files_in(inputs, "yc-full.json")}
    checks = files_in(inputs, "rechecks.json") or {}
    items = [
        project(
            orgs[r["id"]],
            r,
            suppress,
            pending,
            (args.bank or args.audit.resolve().parent.parent.parent),
            directory,
            checks,
        )
        for r in rows
    ]
    apply_public_receipts(items, args.receipts)
    payload = {
        "version": "w27-v2",
        "auditDigest": hashlib.sha256(args.audit.read_bytes()).hexdigest(),
        "rows": items,
    }
    with args.out.open("x", encoding="utf-8") as output:
        json.dump(payload, output, ensure_ascii=False)
    db.close()
    print("Projected", len(items), "organizations. No mail or contact rows read.")


if __name__ == "__main__":
    main()
