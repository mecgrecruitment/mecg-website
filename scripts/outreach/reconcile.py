"""Take the stricter of two private research screens, exporting organization-level fields only."""

import argparse
import json
import re
from collections import Counter
from copy import deepcopy
from datetime import date, datetime, timezone
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit

from evidence import excluded_source
from listings import clean_public_text
from wikidata_listings import HOST

REVIEW = "Evidence review"
PAUSE = {
    "Board hold": "Preserve the earlier board restriction.",
    "Category hold": "Check for a possible business category conflict with the board.",
    "Contact hold": "Resolve prior activity or suppression with the board. Do not look for another contact.",
    "Identity hold": "Confirm the operating company, website and parent with the board.",
    "Campaign hold": "Confirm who owns the existing campaign or relationship.",
    "Community only": "Keep in the separate community or pro bono review.",
    "Source hold": "Keep the source restriction in place.",
    "Below minimum": "The other research file indicates fewer than 10 staff. Confirm the entity and a current count before reconsidering it.",
    "Excluded": "Preserve the existing exclusion.",
}
GAPS = {
    "Title band needed": "size",
    "Size and date needed": "size",
    "Size needed": "size",
    "Homepage needed": "source",
    "Website needed": "source",
    "Activity needed": "source",
}
TITLES = {
    "10–99": "Founder, CEO, COO or CTO",
    "100–1,000": "VP or director of engineering, operations, product or strategy",
    "1,001+": "Director of strategy or innovation",
}
EXTRA_HOSTS = {
    "www.sec.gov",
    "jobs.annarborusa.org",
    "jobs.detroit.vc",
    "wellfound.com",
    "builtin.com",
    "app.dealroom.co",
    "www.prnewswire.com",
    "api.ashbyhq.com",
    "boards-api.greenhouse.io",
    "api.lever.co",
}
# Do not expose personal profiles, contact routes, tracking parameters or attachments with credentials.
SKIP = re.compile(
    r"(?:/|[-_])(?:people|persons?|team|leadership|contacts?|profile|ceo|founder|staff|accounts?|welcome|officer|appointment|joins|named|careers?|signup|apply|login|email|meet|speaker|author|users?|investors?-relations-team)(?:[./_-]|$)",
    re.I,
)


def digest(row):
    return sha256(json.dumps(row, ensure_ascii=False, sort_keys=True).encode()).hexdigest()


def text(value, limit=180):
    if not clean_public_text(value, limit) or "|" in value:
        raise ValueError("Check the public text and remove personal data")
    return value


def when(raw, as_of, month=False):
    if month and re.fullmatch(r"\d{4}-\d\d", raw):
        when(raw + "-01", as_of)
    else:
        d = date.fromisoformat(raw)
        if d.isoformat() != raw or d > as_of:
            raise ValueError("Check the source date")
    return raw


def public_url(raw, domain):
    if not isinstance(raw, str):
        return None
    url = urlsplit(raw)
    if (
        not HOST.fullmatch(url.netloc)
        or url.scheme != "https"
        or excluded_source(url)
        or not (url.netloc in EXTRA_HOSTS or url.netloc == domain or url.netloc.endswith("." + domain))
        or raw != "https://" + url.netloc + url.path
        or not re.fullmatch(r"/[A-Za-z0-9._~/-]{0,420}", url.path)
        or {"..", "."}.intersection(url.path.split("/"))
        or "//" in url.path
        or SKIP.search(url.path)
        or re.search(r"\b\d{3}[-.]\d{3}[-.]\d{4}\b", url.path)
    ):
        return None
    return raw


def signal(obj, domain, as_of):
    return dict(
        date=when(obj["date"], as_of, True),
        url=public_url(obj.get("source"), domain),
        basis=text(obj["basis"], 90),
    )


def project_evidence(item, as_of):
    # Select each field deliberately. Never copy the input record or a nested
    # object carrying professional names, profile URLs or published channels.
    domain = item["domain"]
    workforce = item["workforce"]
    band = workforce["band"]
    source = workforce["primary"]
    article = item["activity"]["primary"]
    project = item["project"]
    test = project["scope_test"]
    if (
        workforce["minimum"] != "10+ indicated"
        or band not in TITLES
        or item["role_to_check"] != TITLES[band]
        or source["retrieval"] != "Opened"
        or not re.fullmatch(r"[~\d,+–.-]{1,35}", source["label"])
        or source["observed"] != as_of.isoformat()
        or article["observed"] != as_of.isoformat()
        or item["site"]["state"] != "Home read"
        or article["retrieval"] not in {"Opened", "Public board opened", "W27 saved capture"}
        or not project["question"].endswith("?")
    ):
        raise ValueError("Incomplete evidence for the second review")
    role = item["professional"]
    evidence = dict(
        band=band,
        role=TITLES[band],
        roleSource=bool(role),
        channelSource=bool(item["channel"]),
        roleDate=when(role["date"], as_of, True) if role.get("date") else None,
        staff=dict(
            label=source["label"],
            scope=text(source["scope"], 80),
            publisher=text(source["publisher"], 90),
            date=when(source["date"], as_of) if source["date"] else None,
            url=public_url(source.get("source"), domain),
        ),
        activity={
            **signal(article, domain, as_of),
            "kind": text(article["kind"], 70),
            "access": article["retrieval"],
        },
        test=dict(
            team=text(project["team"], 65),
            question=text(project["question"]),
            idea=text(project["idea"]),
            measure=text(test["measure"]),
            stop=text(test["stop"]),
        ),
    )
    jobs = item.get("vacancies")
    if jobs:
        if (
            type(jobs["count"]) is not int
            or not 0 < jobs["count"] <= 1000000
            or jobs["checked"] != as_of.isoformat()
        ):
            raise ValueError("Recheck the job board")
        evidence["jobs"] = {**signal(jobs, domain, as_of), "count": jobs["count"]}
    funding = [
        entry
        for entry in item.get("funding", [])
        if entry["kind"] == "Financing announcement" and entry["retrieval"] == "Opened"
    ]
    if funding:
        evidence["funding"] = signal(max(funding, key=lambda x: x["date"]), domain, as_of)
    # An article that doubles as the recorded contact route stays in the
    # private source file. Keep its provenance by company ID instead.
    destinations = {item["channel"].get("source"), role.get("mail_source")}
    for key in ("staff", "activity", "jobs", "funding"):
        if key in evidence and evidence[key]["url"] in destinations:
            evidence[key]["url"] = None
    for private in (role.get("name"), role.get("mail"), item["channel"].get("address")):
        if private and len(private) > 5 and private in json.dumps(evidence, ensure_ascii=False):
            raise ValueError("Remove direct contact details")
    return evidence


def match(row, item, as_of, cutoff):
    queue = item["queue"]
    if (
        item["id"] != row["id"]
        or item["domain"] != row["domain"]
        or item["as_of"] != as_of.isoformat()
        or item["retain_until"] != cutoff
        or (queue not in PAUSE and queue not in GAPS and queue != REVIEW)
    ):
        raise ValueError("Check identity, review date, retention or queue")
    info = row["validation"]
    if info["next"] in {"hold", "excluded"}:
        return dict(queue=queue, previous=info["next"], next=info["next"])
    if row["state"] in {"Hold", "Excluded"} or info.get("restricted"):
        raise ValueError("Original restrictions must match the audit")
    step = info["next"]
    if queue in PAUSE:
        step = "hold"
    elif step == "idea" and queue in GAPS:
        step = GAPS[queue]
    result = dict(queue=queue, previous=info["next"], next=step)
    if queue == REVIEW:
        if item.get("restrictions"):
            raise ValueError("Check unmet restrictions")
        result["evidence"] = project_evidence(item, as_of)
    return result


def reconcile(original, source):
    data = deepcopy(original)
    by_id = {r["id"]: r for r in data["rows"]}
    as_of = date.fromisoformat(data["auditDate"])
    cutoff = data["retainThrough"]
    if len(by_id) != len(data["rows"]) or not as_of <= datetime.now(
        timezone.utc
    ).date() <= date.fromisoformat(cutoff):
        raise ValueError("Choose a current audit with unique records")
    seen = set()
    with source.open() as stream:
        for line, note in enumerate(stream, 1):
            try:
                item = json.loads(note)
                number = item["id"]
                if type(number) is not int or number in seen:
                    raise ValueError("Duplicate company")
                row = by_id[number]
                info = row["validation"]
                if "board" in info or info.pop("version") != digest(row):
                    raise ValueError("Use the unmodified first-pass audit")
                screen = match(row, item, as_of, cutoff)
            except (KeyError, TypeError, AttributeError, ValueError):
                raise ValueError(f"Recheck the private research source at line {line}") from None
            seen.add(number)
            info["board"] = screen
            info["next"] = screen["next"]
            if screen["next"] == "hold" and screen["previous"] not in {"hold", "excluded"}:
                info["restricted"] = True
                row.update(state="Hold", reason=PAUSE[screen["queue"]])
                for key in ("example", "question", "related", "topic", "packet", "service"):
                    row.pop(key, None)
                for key in (
                    "discussion",
                    "comparison",
                    "project",
                    "staffing",
                    "refreshLead",
                    "programs",
                    "campus",
                ):
                    info.pop(key, None)
                row.update(idea="", team="")
            elif screen["next"] != "idea":
                row.pop("example", None)
                info.pop("discussion", None)
            info["version"] = digest(row)
    if seen != by_id.keys():
        raise ValueError("The second screen must cover the entire audited directory")
    # Family references also carry a restriction marker for each related entity.
    for row in by_id.values():
        info = row["validation"]
        if "family" in info:
            for member in info["family"]["members"]:
                if by_id[member["id"]]["validation"]["next"] in {"hold", "excluded"}:
                    member["restricted"] = True
            info.pop("version")
            info["version"] = digest(row)
    data["screenDate"] = as_of.isoformat()
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("audit", type=Path)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--rechecks", type=Path, help="Optional offline passage receipts from recheck.py")
    args = parser.parse_args()
    result = reconcile(json.loads(args.audit.read_text()), args.source)
    if args.rechecks:
        from recheck import attach

        attach(result, json.loads(args.rechecks.read_text()))
    if args.check:
        if result != json.loads(args.output.read_text()):
            raise ValueError("Reconciled file differs from the two sources")
    else:
        dest = args.output.resolve()
        if dest.is_relative_to(Path.cwd().resolve()):
            raise ValueError("Write private data outside the website checkout")
        with dest.open("x") as out:
            json.dump(result, out, ensure_ascii=False, separators=(",", ":"))
    screens = [r["validation"]["board"] for r in result["rows"]]
    print("Matched IDs and domains", len(screens))
    print("Second screen", dict(Counter(r["queue"] for r in screens)))
    print(
        "Changes of next step",
        dict(Counter((r["previous"], r["next"]) for r in screens if r["previous"] != r["next"])),
    )
    print("Result", dict(Counter(r["next"] for r in screens)))
    print(
        "Dated role source and company option",
        sum(
            bool(r.get("evidence", {}).get("roleDate") and r["evidence"]["channelSource"]) for r in screens
        ),
    )
