"""Verify a new same-domain publication against a local capture. Keep only a short quotation."""

import argparse
import json
import re
from datetime import date, datetime, timezone
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit

from assessments import CONTACT, SERVICES, TYPES
from bank import date_near_passage, norm, verify
from evidence import excluded_source
from wikidata_listings import HOST

FIELDS = (
    "domain",
    "url",
    "date",
    "quote",
    "kind",
    "fact",
    "caution",
    "service",
    "team",
    "idea",
    "question",
    "measure",
    "stop",
)
HASH = re.compile("[0-9a-f]{64}")


def signature(item):
    payload = {k: v for k, v in item.items() if k != "receipt"}
    return sha256(json.dumps(payload, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def validate_item(item, today):
    if item.keys() != set(FIELDS) | {"digest", "checked", "receipt"}:
        raise ValueError("Missing or unexpected fields")
    for field in FIELDS:
        value = item[field]
        if (
            not isinstance(value, str)
            or len(value) > 500
            or value != norm(value)
            or (field not in {"measure", "stop", "date"} and not value)
            or re.search(r"[\x00-\x1f<>|]", value)
            or (field != "url" and CONTACT.search(value))
        ):
            raise ValueError("Check the publication text and omit personal information")
    domain, url = item["domain"], urlsplit(item["url"])
    if (
        not HOST.fullmatch(domain)
        or url.scheme != "https"
        or url.netloc.removeprefix("www.") != domain
        or item["url"] != "https://" + url.netloc + url.path
        or not re.fullmatch(r"/[a-zA-Z0-9._~/-]*", url.path)
        or excluded_source(url)
        or {"..", "."}.intersection(url.path.split("/"))
        or re.search(r"/(?:account|contact|login|admin|people|profile|user|api)(?:[/-]|$)", url.path, re.I)
    ):
        raise ValueError("Use an approved same-domain public source")
    if (
        item["kind"] not in TYPES
        or item["service"] not in SERVICES
        or not item["question"].endswith("?")
        or len(item["quote"]) < 20
        or len(item["quote"].split()) > 25
        or not HASH.fullmatch(item["digest"])
        or item["receipt"] != signature(item)
    ):
        raise ValueError("Recheck this publication against the saved snapshot")
    checked = date.fromisoformat(item["checked"])
    if item["checked"] != checked.isoformat() or not 0 <= (today - checked).days <= 30:
        raise ValueError("Refresh the publication source")
    if item["kind"] == "Background":
        if item["date"] or item["measure"] or item["stop"]:
            raise ValueError("Background notes cannot assert a dated project")
    else:
        stamp = date.fromisoformat(item["date"])
        if (
            item["date"] != stamp.isoformat()
            or stamp > checked
            or (today - stamp).days > 365
            or not item["measure"]
            or not item["stop"]
        ):
            raise ValueError("Check date, measurement and reasons to pass")


def capture(page, fields, today):
    item = dict(zip(FIELDS, fields, strict=True))
    if (
        page["url"] != item["url"]
        or verify(page, item["domain"], item["quote"], today)
        or (
            item["date"]
            and not date_near_passage(page["text"], item["quote"], date.fromisoformat(item["date"]))
        )
    ):
        raise ValueError("URL, date, digest or passage mismatch")
    item.update(checked=page["checked"][:10], digest=page["digest"])
    item["receipt"] = signature(item)
    validate_item(item, today)
    return item


def read_publications(path, today):
    updates = {}
    if path:
        for i, item in enumerate(json.loads(path.read_text()), 1):
            try:
                validate_item(item, today)
                if item["domain"] in updates:
                    raise ValueError("Duplicate domain")
            except (KeyError, TypeError, AttributeError, ValueError) as exc:
                raise ValueError(f"Recheck publication {i}: {exc}") from None
            updates[item["domain"]] = item
    return updates


def apply_publication(row, info, item):
    """Keep the original evidence and restrictions intact when a new article arrives."""
    if (
        item["domain"] != row["domain"]
        or not row["short"]
        or row["state"] not in ("Background", "Unavailable", "Archive only", "No evidence")
        or info.get("restricted")
        or info.get("listingHold")
        or (row["state"] == "Background" and item["kind"] == "Background")
        or info.get("repair") == "restricted"
    ):
        raise ValueError("New publication conflicts with the original record or an existing restriction")
    previous = {k: row[k] for k in ("state", "quote", "url", "fact", "date", "reason", "issues")}
    if "repair" in info:
        previous["repair"] = info.pop("repair")
    info["publication"] = dict(
        previous=previous,
        url=item["url"],
        checked=item["checked"],
        digest=item["digest"],
        receipt=item["receipt"],
    )
    info["readable"] += 1
    if item["date"]:
        info["project"] = dict(
            kind="company",
            checked=item["checked"],
            url=item["url"],
            measure=item["measure"],
            stop=item["stop"],
        )
    row.update(
        {k: item[k] for k in ("quote", "url", "date", "service", "team", "idea", "question", "fact")}
    )
    row.update(
        reason=item["caution"], reviewed=True, sourceKind=item["kind"], state=TYPES[item["kind"]], issues=[]
    )


def validate_applied(row, today):
    info = row["validation"]
    source = info["publication"]
    project = info.get("project", {})
    item = {
        k: row[k] for k in ("domain", "quote", "date", "url", "service", "team", "idea", "question", "fact")
    }
    item.update({k: source[k] for k in ("receipt", "digest", "checked")})
    item.update(
        kind=row["sourceKind"],
        caution=row["reason"],
        measure=project.get("measure", ""),
        stop=project.get("stop", ""),
    )
    validate_item(item, today)
    if source["url"] != item["url"] or row["state"] != TYPES[item["kind"]]:
        raise ValueError("The exported publication is inconsistent")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    for key in ("snapshots", "notes", "output"):
        cli.add_argument(key, type=Path)
    args = cli.parse_args()
    today = datetime.now(timezone.utc).date()
    results = []
    seen = set()
    for n, line in enumerate(args.notes.read_text().splitlines(), 1):
        fields = line.split("|")
        domain = fields[0]
        if not HOST.fullmatch(domain) or domain in seen:
            cli.error(f"Check domain at line {n}")
        seen.add(domain)
        page = json.loads((args.snapshots / (domain + ".json")).read_text())
        results.append(capture(page, fields, today))
    with args.output.open("x") as stream:
        json.dump(results, stream, ensure_ascii=False, indent=2)
    print(len(results), "verified source receipts")
