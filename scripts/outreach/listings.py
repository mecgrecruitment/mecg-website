"""Compare an earlier organization record to a public listing. No person-level data."""

import json
import re
from datetime import date
from hashlib import sha256

from assessments import CONTACT
from evidence import check_label
from wikidata_listings import BASE, ENTITY, HOST

YC = "https://www.ycombinator.com/companies/"
CACHE = re.compile(
    r"(?:today|yesterday|(?:an?|last|\d+(?:\.\d+)?) (?:second|minute|hour|day|week|month|year)s?(?: ago)?)"
)


def positive(value, high=100_000_000):
    return type(value) is int and 0 < value < high


def clean_public_text(text, limit=110):
    return (
        isinstance(text, str)
        and 0 < len(text) <= limit
        and text.strip() == text
        and not CONTACT.search(text)
        and not re.search(r"[\x00-\x1f<>]", text)
    )


def valid_observation(row, today):
    url = row["url"]
    checked = date.fromisoformat(row["checked"])
    if checked > today or checked.isoformat() != row["checked"]:
        return False
    if "staff" in row and not positive(row["staff"]):
        return False
    if "blurb" in row and (not clean_public_text(row["blurb"], 175) or len(row["blurb"].split()) > 25):
        return False
    if "name" in row and not clean_public_text(row["name"]):
        return False
    sites = row.get("websites", [])
    if (
        not isinstance(sites, list)
        or len(set(sites)) != len(sites)
        or not all(HOST.fullmatch(host) for host in sites)
    ):
        return False
    common = {"url", "checked", "status", "staff", "websites", "name", "blurb"}
    if url.startswith(YC):
        return (
            re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,149}", url[len(YC) :])
            and len(sites) <= 1
            and not row.keys() - common - {"location", "batch", "cache", "redirect"}
            and (
                "redirect" not in row
                or (
                    row["redirect"].startswith(YC)
                    and re.fullmatch(r"[a-z0-9][a-z0-9_-]{0,149}", row["redirect"][len(YC) :])
                )
            )
            and row["status"] in {"Active", "Acquired", "Inactive", "Public"}
            and re.fullmatch(r"(Winter|Spring|Summer|Fall) [12]\d\d\d", row["batch"])
            and ("cache" not in row or CACHE.fullmatch(row["cache"]))
            and ("location" not in row or clean_public_text(row["location"]))
        )
    fields = {"parents", "hq", "industry"}
    for key in fields.intersection(row):
        labels = row[key]
        if (
            not isinstance(labels, list)
            or not 1 <= len(labels) <= 4
            or not all(clean_public_text(label, 100) for label in labels)
        ):
            return False
    return (
        url.startswith(BASE)
        and ENTITY.fullmatch(url[len(BASE) :])
        and not row.keys() - common - fields - {"revision", "parentCount", "staffYear", "ended"}
        and row["status"] == "listed"
        and positive(row["revision"], 10**12)
        and (("staff" in row) == ("staffYear" in row))
        and all(positive(row[k], checked.year + 1) for k in ("staffYear", "ended") if k in row)
        and ("parentCount" not in row or positive(row["parentCount"], 1000))
        and len(row.get("parents", [])) <= row.get("parentCount", 0)
    )


def observed_listings(paths, today):
    observations = {}
    for path in paths:
        for i, item in enumerate(json.loads(path.read_text()), 1):
            try:
                if not valid_observation(item, today) or item["url"] in observations:
                    raise ValueError
            except (KeyError, ValueError, TypeError, AttributeError):
                raise ValueError(f"Check organization listing format and uniqueness at row {i}") from None
            observations[item["url"]] = item
    return observations


def hold(row, reason):
    row.update(state="Hold", reason=reason, idea="", team="")
    for field in ("question", "service", "topic", "sourceKind", "example", "packet"):
        row.pop(field, None)
    if row.get("screened"):
        row.update(quote="", url="")


def compare_listing(row, info, listing, item, shared, name_key):
    """A disagreement is a task for a person. Agreement never clears a restriction."""
    if not item:
        info["listing"] = listing
        return
    if listing["url"] != item["url"]:
        raise ValueError("Listing URL differs from the archived organization profile")
    check = {k: v for k, v in item.items() if k not in ("url", "websites")}
    if item.get("websites"):
        check["domainCount"] = len(item["websites"])
        check["domainMatch"] = row["domain"] in item["websites"]
        if not check["domainMatch"]:
            check["alternatives"] = item["websites"][:4]
    if item.get("name") and name_key(row["name"]) != name_key(item["name"]):
        check["nameChange"] = True
    if shared:
        check["shared"] = True
    if info.get("staff") and item.get("staff") and info["staff"] != item["staff"]:
        check["sizeDiffers"] = True
    info["listing"] = {**listing, "observed": check}
    if item["status"] in ("Acquired", "Inactive") or item.get("ended"):
        info["listingHold"] = True
        hold(
            row,
            "The public listing indicates an acquisition or an end to operations. Confirm the legal entity and current status.",
        )


FOCUS = {"identity", "scope", "staff", "activity", "hold"}


def observation_id(observation):
    return sha256(json.dumps(observation, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def gap_checks(path, observations):
    """A directory observation is a prompt for a missing page, never a replacement."""
    if not path:
        return {}
    records = json.loads(path.read_text())
    if not isinstance(records, list):
        raise ValueError("Expected a list of profile checks")
    gaps = {}
    notes = set()
    for i, item in enumerate(records, 1):
        try:
            if (
                item.keys() != {"url", "domain", "anchor", "note", "focus"}
                or not HOST.fullmatch(item["domain"])
                or item["domain"] in gaps
                or item["focus"] not in FOCUS
                or not clean_public_text(item["note"], 260)
                or item["note"] in notes
                or len(item["note"]) < 20
                or observation_id(observations[item["url"]]) != item["anchor"]
            ):
                raise ValueError
        except (TypeError, KeyError, AttributeError, ValueError):
            raise ValueError(f"Profile, check or anchor differs on line {i}") from None
        gaps[item["domain"]] = item
        notes.add(item["note"])
    return gaps


def apply_gap(row, info, item):
    listing = info.get("listing", {})
    if (
        info["readable"]
        or listing.get("url") != item["url"]
        or not listing.get("observed")
        or row["domain"] != item["domain"]
        or row.get("url")
        or row.get("question")
    ):
        raise ValueError("Recheck the missing source against the current organization and listing")
    info["gap"] = {k: item[k] for k in ("note", "focus", "anchor")}
    if item["focus"] == "hold":
        hold(row, "Keep on hold until the board checks this organization and the stated concern.")


def identity_check(info):
    found = info.get("listing", {}).get("observed", {})
    return bool(
        info.get("gap", {}).get("focus") == "identity"
        or info.get("secondary", {}).get("step") == "identity"
        or found.get("nameChange")
        or found.get("redirect")
        or found.get("shared")
        or found.get("parentCount")
        or found.get("domainMatch") is False
    )


def small_team(info):
    found = info.get("listing", {}).get("observed", {})
    if "staffEvidence" in info and check_label(info["staffEvidence"]["range"]):
        return True
    return any(0 < x < 10 for x in (info.get("staff", 0), found.get("staff", 0)))
