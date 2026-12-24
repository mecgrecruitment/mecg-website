"""Tie a second, different company page to the proposed work it challenges."""

import json
import re
from datetime import date
from urllib.parse import urlsplit

from evidence import excluded_source, plan_anchor
from listings import clean_public_text
from wikidata_listings import HOST


def page_id(url):
    address = urlsplit(url)
    return address.netloc.removeprefix("www."), address.path.rstrip("/")


def validate_check(item, today):
    if (
        item.keys() != {"domain", "url", "checked", "anchor", "result", "note", "ask", "locate"}
        or not HOST.fullmatch(item["domain"])
        or item["result"] not in {"context", "narrow", "overlap"}
        or not re.fullmatch("[0-9a-f]{64}", item["anchor"])
        or not clean_public_text(item["locate"], 130)
        or not 2 <= len(item["locate"].split()) <= 15
        or len(item["locate"]) < 12
        or "|" in item["locate"]
        or not clean_public_text(item["note"], 290)
        or not clean_public_text(item["ask"], 290)
        or min(len(item["note"]), len(item["ask"])) < 20
        or "|" in item["note"] + item["ask"]
        or not item["ask"].endswith("?")
    ):
        raise ValueError("Supply an observed feature and a focused question")
    check_link(item, today)


def check_link(item, today):
    link = urlsplit(item["url"])
    checked = date.fromisoformat(item["checked"])
    if (
        checked.isoformat() != item["checked"]
        or checked > today
        or link.scheme != "https"
        or not HOST.fullmatch(link.netloc)
        or excluded_source(link)
        or not (link.netloc == item["domain"] or link.netloc.endswith("." + item["domain"]))
        or item["url"] != "https://" + link.netloc + link.path
        or not re.fullmatch(r"/[a-zA-Z0-9._~/-]{0,420}", link.path)
        or "//" in link.path
        or {".", ".."}.intersection(link.path.split("/"))
        or re.search(
            r"/(?:accounts?|contacts?|people|profiles?|admin|users?|login|signin|api)(?:/|$)",
            link.path,
            re.I,
        )
    ):
        raise ValueError("Supply a separate public page from the same company")


def read_checks(path, today):
    if not path:
        return {}
    items = json.loads(path.read_text())
    if not isinstance(items, list):
        raise ValueError("Expected a list of project scope checks")
    checks, questions = {}, set()
    for i, item in enumerate(items, 1):
        try:
            validate_check(item, today)
            if item["domain"] in checks or item["ask"].casefold() in questions:
                raise ValueError
        except (AttributeError, TypeError, ValueError, KeyError):
            raise ValueError(f"Check the source and question for project scope entry {i}") from None
        checks[item["domain"]] = {k: v for k, v in item.items() if k != "domain"}
        questions.add(item["ask"].casefold())
    return checks


def compare_scope(row, check):
    project = row["validation"].get("project")
    if (
        row["state"] != "Opportunity"
        or not project
        or not row["reviewed"]
        or row["validation"].get("restricted")
        or plan_anchor(row) != check["anchor"]
        or page_id(check["url"]) in (page_id(row["url"]), page_id(project["url"]))
        or check["ask"] == row["question"]
    ):
        raise ValueError("Reconcile this project with a different source and question")
    return check


def refresh_leads(path):
    """Unconfirmed leads are separate from the checked evidence and never supersede it."""
    if not path:
        return {}
    entries = json.loads(path.read_text())
    if not isinstance(entries, list):
        raise ValueError("Expected a list of possible updates")
    out, seen = {}, set()
    for i, item in enumerate(entries, 1):
        if (
            not isinstance(item, dict)
            or not isinstance(item.get("domain"), str)
            or not isinstance(item.get("ask"), str)
        ):
            raise ValueError(f"Check refresh source {i}")
        if item["domain"] in out or item["ask"].casefold() in seen:
            raise ValueError(f"Repeated refresh domain or question at {i}")
        seen.add(item["ask"].casefold())
        out[item["domain"]] = {k: v for k, v in item.items() if k != "domain"}
    return out


def check_refresh(row, item, today):
    info = row["validation"]
    if (
        not row["short"]
        or not row["reviewed"]
        or row["state"] not in {"Opportunity", "Background"}
        or info["next"] in {"hold", "excluded"}
        or info.get("restricted")
        or info.get("listingHold")
        or info.get("secondary", {}).get("step") == "hold"
    ):
        raise ValueError("A refresh suggestion cannot lift a restriction")
    try:
        if (
            item.keys() != {"date", "checked", "url", "locate", "basis", "kind", "fact", "ask", "anchor"}
            or any(not isinstance(value, str) for value in item.values())
            or item["basis"] not in {"published", "updated", "scheduled", "partial", "release"}
            or item["kind"] not in {"plan", "release", "integration", "milestone", "preview", "case"}
            or not HOST.fullmatch(row["domain"])
            or item["anchor"] != plan_anchor(row)
            or not clean_public_text(item["locate"], 130)
            or not 2 <= len(item["locate"].split()) <= 12
            or not item["ask"].endswith("?")
            or any(not clean_public_text(item[k], 290) or len(item[k]) < 20 for k in ("fact", "ask"))
            or any("|" in item[k] for k in ("fact", "ask", "locate"))
            or item["ask"] in {row["question"], info.get("comparison", {}).get("ask")}
            or page_id(item["url"])
            in {
                page_id(r["url"])
                for r in (row, info.get("project", {}), info.get("comparison", {}))
                if r.get("url")
            }
        ):
            raise ValueError
        check_link({**item, "domain": row["domain"]}, today)
        stamp = date.fromisoformat(item["date"])
        checked = date.fromisoformat(item["checked"])
        if (
            stamp.isoformat() != item["date"]
            or item["date"] <= row["date"]
            or not 0 <= (checked - stamp).days <= 90
            or (today - checked).days > 30
        ):
            raise ValueError
    except (ValueError, TypeError, KeyError, AttributeError):
        raise ValueError(f"Check proposed update and date on record {row['id']}") from None
