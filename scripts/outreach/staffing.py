"""Record the scope and date of company staffing references, including unsuccessful checks."""

import json
import re
from datetime import date
from urllib.parse import urlsplit

from evidence import check_label, excluded_source, plan_anchor
from listings import clean_public_text
from wikidata_listings import HOST


def validate_staffing(item, today):
    base = {"domain", "checked", "scope", "note", "anchor"}
    if (
        not HOST.fullmatch(item["domain"])
        or not re.fullmatch("[0-9a-f]{64}", item["anchor"])
        or not clean_public_text(item["note"], 280)
        or len(item["note"]) < 20
        or "|" in item["note"]
    ):
        raise ValueError("Check the company and the staffing note")
    checked = date.fromisoformat(item["checked"])
    if checked.isoformat() != item["checked"] or checked > today:
        raise ValueError("Invalid staffing search date")
    if item["scope"] == "gap":
        if item.keys() != base:
            raise ValueError("A missing staffing figure cannot carry a count or link")
        return
    if item["scope"] not in {"company", "group", "site", "unit", "uncertain"}:
        raise ValueError("Specify what the staffing figure covers")
    required = base | {"url", "range"}
    if not required <= item.keys() <= required | {"published"}:
        raise ValueError("Supply one company source and the reported figure")
    if "published" in item:
        published = date.fromisoformat(item["published"])
        if published.isoformat() != item["published"] or published > checked:
            raise ValueError("The article must precede the search")
    url = urlsplit(item["url"])
    if (
        url.scheme != "https"
        or excluded_source(url)
        or not HOST.fullmatch(url.netloc)
        or not (url.netloc == item["domain"] or url.netloc.endswith("." + item["domain"]))
        or item["url"] != "https://" + url.netloc + url.path
        or len(item["url"]) > 360
        or not re.fullmatch(r"/[a-zA-Z0-9._~/-]*", url.path)
        or {".", ".."}.intersection(url.path.split("/"))
        or "//" in url.path
        or re.search(
            r"/(?:contacts?|profiles?|people|users?|login|admin|accounts?|api)(?:/|$)", url.path, re.I
        )
    ):
        raise ValueError("Use a public company page with no contact information")
    # A current conflict needs a size check in the main audit before this
    # record can re-enter the project list. Do not confuse a small unit with
    # a small company.
    if item["range"] == "Unknown":
        raise ValueError("Record an unresolved search instead of an unknown count")
    if item["scope"] == "unit" and item["range"] == "Under 10":
        return
    if check_label(item["range"]) and item["scope"] in {"company", "uncertain"}:
        raise ValueError("Reconcile the headcount in the main staffing review first")


def read_staffing(path, today):
    if not path:
        return {}
    items = json.loads(path.read_text())
    if not isinstance(items, list):
        raise ValueError("Expected a list of staffing checks")
    result, notes = {}, set()
    for i, item in enumerate(items, 1):
        try:
            validate_staffing(item, today)
            if item["domain"] in result or item["note"].casefold() in notes:
                raise ValueError
        except (ValueError, KeyError, AttributeError, TypeError):
            raise ValueError(f"Review staffing source and scope at row {i}") from None
        result[item["domain"]] = {k: v for k, v in item.items() if k != "domain"}
        notes.add(item["note"].casefold())
    return result


def validate_project_checks(row, today, require_complete=True):
    """Every shortlisted idea needs a scope comparison. Recent launches also need a staffing search."""
    info = row["validation"]
    if require_complete and info["next"] in {"idea", "scope"} and not info.get("comparison"):
        raise ValueError(f"Missing a second company source on record {row['id']}")
    if info.get("staffing"):
        item = info["staffing"]
        validate_staffing({**item, "domain": row["domain"]}, today)
        if info["next"] != "idea" or not row["reviewed"] or item["anchor"] != plan_anchor(row):
            raise ValueError("Recheck staffing for the company and project")
    if (
        require_complete
        and info["next"] == "idea"
        and row["sourceKind"] == "Announcement"
        and 0 <= (today - date.fromisoformat(row["date"])).days <= 90
    ):
        if not info.get("staffing") or (today - date.fromisoformat(info["staffing"]["checked"])).days > 30:
            raise ValueError(f"Missing a current staffing search for record {row['id']}")
