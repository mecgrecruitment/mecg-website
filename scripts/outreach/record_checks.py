"""Company-level review links and prior screening reasons, local inputs only."""

import json
import re
from datetime import date
from urllib.parse import urlsplit

from evidence import excluded_source
from listings import clean_public_text
from wikidata_listings import HOST

ENTITY = {
    "identity_unclear": "identity",
    "acquired_or_parent": "parent",
    "out_of_scope": "scope",
    "duplicate_storefront": "storefront",
}


def historical_reasons(db):
    """Export reason codes only. Do not copy private notes or treat old conclusions as facts."""
    checks = {}
    for org, tier, entity, gates, no_route in db.execute("""
            SELECT org_id, tier, entity_status, gates, notes = 'research hold: no route found'
            FROM scores WHERE tier IN ('H','X')"""):
        gate = json.loads(gates or "{}")
        if not isinstance(gate, dict) or (gate.get("entity") and gate["entity"] != entity):
            raise ValueError("Reconcile inconsistent archived gate fields")
        notes = [ENTITY[entity]] if entity in ENTITY else []
        if no_route:
            notes.append("route")
        if gate.get("legit") is False:
            notes.append("evidence")
        if gate.get("projectable") is False:
            notes.append("project")
        checks[org] = notes or ["decision" if tier == "X" else "hold"]
    return checks


def read_families(path, today):
    """Manual comparisons, not an automatic merge or a claim of common ownership."""
    if path is None:
        return {}
    collection = json.loads(path.read_text())
    if not isinstance(collection, list):
        raise ValueError("Expected groups of records to compare")
    result = {}
    names = set()
    for i, family in enumerate(collection, 1):
        try:
            keys = family["domains"]
            if (
                family.keys() != {"label", "note", "domains", "sources"}
                or not isinstance(keys, list)
                or not 2 <= len(keys) <= 40
                or len(set(keys)) != len(keys)
                or set(keys) & result.keys()
                or not all(HOST.fullmatch(k) for k in keys)
                or not clean_public_text(family["label"], 86)
                or family["label"] in names
                or not clean_public_text(family["note"], 360)
                or not isinstance(family["sources"], list)
                or not 1 <= len(family["sources"]) <= 6
            ):
                raise ValueError
            for source in family["sources"]:
                parsed = urlsplit(source["url"])
                checked = date.fromisoformat(source["checked"])
                if (
                    source.keys() != {"title", "url", "checked"}
                    or not clean_public_text(source["title"], 80)
                    or checked > today
                    or checked.isoformat() != source["checked"]
                    or parsed.scheme != "https"
                    or not HOST.fullmatch(parsed.netloc)
                    or source["url"] != "https://" + parsed.netloc + parsed.path
                    or excluded_source(parsed)
                    or not re.fullmatch(r"/[A-Za-z0-9._~/-]{0,420}", parsed.path)
                    or {".", ".."}.intersection(parsed.path.split("/"))
                ):
                    raise ValueError
        except (AttributeError, KeyError, TypeError, ValueError):
            raise ValueError(f"Recheck evidence for group {i}") from None
        names.add(family["label"])
        result.update({domain: family for domain in keys})
    return result


def link_families(rows, families):
    by_domain = {r["domain"]: r for r in rows}
    if families.keys() - by_domain.keys():
        raise ValueError("A linked record is missing or has expired")
    for domain, family in families.items():
        members = [by_domain[d] for d in family["domains"]]
        checks = [
            {"id": r["id"], "domain": r["domain"], "restricted": r["state"] in ("Excluded", "Hold")}
            for r in members
        ]
        by_domain[domain]["validation"]["family"] = {
            "label": family["label"],
            "note": family["note"],
            "sources": family["sources"],
            "members": checks,
        }


def repeated_passages(rows):
    """Flag identical 7-word openings while preserving the original company IDs.

    An opening can be stock text used on unrelated sites. Use it to request
    an identity check only, never to merge two records or inherit eligibility.
    """
    from collections import defaultdict

    groups = defaultdict(list)
    boilerplate = (
        "yc batch ",
        "industry ",
        "founders ",
        "open roles on ",
        "description ",
        "oops ",
        "sorry ",
        "something went wrong",
        "sign up for our ",
        "for example a website ",
        "this domain ",
        "please enable ",
        "are you the owner ",
    )
    for row in rows:
        words = re.findall(r"[a-z0-9]+", (row.get("quote") or "").lower())
        prefix = " ".join(words[:7])
        if (
            len(words) >= 7
            and not prefix.startswith(boilerplate)
            and clean_public_text(prefix, 110)
            and len(set(words[:7])) >= 5
            and not re.search(r"\d{6,}", prefix)
        ):
            groups[prefix].append(row)
    return {
        r["domain"]: {
            "words": opening,
            "peers": sorted(s["domain"] for s in group if s["id"] != r["id"]),
        }
        for opening, group in groups.items()
        if 2 <= len(group) <= 6
        for r in group
    }
