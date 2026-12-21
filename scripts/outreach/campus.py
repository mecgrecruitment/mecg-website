"""Public U-M context for company research. Never a contact, endorsement or scoring input."""

import json
import re
from datetime import date
from urllib.parse import urlsplit

from evidence import excluded_source
from listings import clean_public_text
from wikidata_listings import HOST

KINDS = {"project", "supplier", "program", "careers", "funding", "portfolio", "history", "team", "mention"}
FIELDS = {"id", "domain", "url", "checked", "kind", "note", "ask"}
PORTFOLIO = "innovationpartnerships.umich.edu"


def validate_context(item, today):
    link = urlsplit(item["url"])
    checked = date.fromisoformat(item["checked"])
    domain, kind = item["domain"], item["kind"]
    if (
        not HOST.fullmatch(domain)
        or type(item["id"]) is not int
        or item["id"] < 1
        or kind not in KINDS
        or checked > today
        or checked.isoformat() != item["checked"]
        or link.scheme != "https"
        or not HOST.fullmatch(link.netloc)
        or excluded_source(link)
        or item["url"] != "https://" + link.netloc + link.path
        or not re.fullmatch(r"/[A-Za-z0-9._~/-]{0,420}", link.path)
        or {".", ".."}.intersection(link.path.split("/"))
        or re.search(
            r"/(?:login|admin|accounts?|profiles?|people|directory|users?|api)(?:/|$)", link.path, re.I
        )
    ):
        raise ValueError("Use a public university or company reference")
    for key in ("note", "ask"):
        value = item[key]
        if not clean_public_text(value, 330) or len(value) < 18 or "|" in value:
            raise ValueError("Use a short company-level description and question")
    if not item["ask"].endswith("?"):
        raise ValueError("Provide a board question")
    if kind == "portfolio":
        if (
            item.keys() != FIELDS | {"launch"}
            or type(item["launch"]) is not int
            or not 1900 <= item["launch"] <= checked.year
            or link.netloc != PORTFOLIO
            or not re.fullmatch(r"/company/[a-z0-9-]+/", link.path)
        ):
            raise ValueError("Verify the portfolio entry, website and listed launch year")
    elif link.netloc.endswith(".umich.edu"):
        if link.netloc == PORTFOLIO or item.keys() - FIELDS - {"related"}:
            raise ValueError("Check the university reference fields")
        if "related" in item:
            links = item["related"]
            if (
                kind != "project"
                or link.netloc != "michiganross.umich.edu"
                or not isinstance(links, list)
                or not 1 <= len(links) <= 5
            ):
                raise ValueError("Check the list of related student projects")
            seen = {item["url"]}
            for other in links:
                if (
                    other.keys() != {"title", "url"}
                    or not clean_public_text(other["title"], 76)
                    or not re.fullmatch(
                        r"https://michiganross\.umich\.edu/map-projects/[a-z0-9-]+", other["url"]
                    )
                    or other["url"] in seen
                ):
                    raise ValueError("Verify each related Michigan Ross project")
                seen.add(other["url"])
    elif (
        link.netloc.removeprefix("www.") != domain
        or item.keys() != FIELDS | {"digest"}
        or not re.fullmatch(r"[a-f0-9]{64}", item["digest"])
    ):
        raise ValueError("A company reference requires its own checked page")


def read_campus(path, today):
    if path is None:
        return {}
    items = json.loads(path.read_text())
    if not isinstance(items, list):
        raise ValueError("Expected a list of campus references")
    result, ids, questions = {}, set(), set()
    for i, item in enumerate(items, 1):
        try:
            validate_context(item, today)
            if item["id"] in ids or item["domain"] in result or item["ask"].casefold() in questions:
                raise ValueError
        except (ValueError, TypeError, AttributeError, KeyError):
            raise ValueError(f"Check campus reference {i}") from None
        result[item["domain"]] = item
        ids.add(item["id"])
        questions.add(item["ask"].casefold())
    return result


def campus_context(row, item, pages):
    if item["domain"] != row["domain"] or item["id"] != row["id"]:
        raise ValueError("The campus reference identifies a different company")
    if "digest" in item and not any(
        p["url"] == item["url"] and p["digest"] == item["digest"] and p["checked"][:10] == item["checked"]
        for p in pages
    ):
        raise ValueError("Recheck the company source for this campus reference")
    return {k: v for k, v in item.items() if k not in ("id", "domain")}
