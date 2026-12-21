"""Optional public, read-only organization check. Never look up people or write to a provider."""

import argparse
import json
import re
from datetime import datetime, timezone
from pathlib import Path
from time import sleep
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen

BASE = "https://www.wikidata.org/wiki/"
ENTITY = re.compile(r"Q[1-9][0-9]*")
HOST = re.compile(r"(?:[a-z0-9-]+\.)+[a-z]{2,63}")


def values(claims, key):
    for claim in claims.get(key, []):
        if claim.get("rank") == "deprecated":
            continue
        value = claim.get("mainsnak", {}).get("datavalue", {}).get("value")
        if value is None:
            continue
        qualifiers = claim.get("qualifiers", {})
        yield value, qualifiers


def year(point, as_of):
    if isinstance(point, dict) and point.get("precision", 0) >= 9:
        date = re.match(r"^\+(\d{4})-", point.get("time", ""))
        if date and 1000 <= int(date[1]) <= int(as_of[:4]):
            return int(date[1])


def summarize(entity, checked):
    qid = entity["id"]
    claims = entity.get("claims", {})
    if not ENTITY.fullmatch(qid) or "lastrevid" not in entity:
        raise ValueError("Missing organization or revision")
    item = dict(url=BASE + qid, checked=checked, revision=entity["lastrevid"], status="listed")
    hosts = set()
    for value, qualifiers in values(claims, "P856"):
        if "P582" in qualifiers or not isinstance(value, str):
            continue
        parsed = urlsplit(value)
        host = (parsed.hostname or "").removeprefix("www.")
        if parsed.scheme in ("http", "https") and HOST.fullmatch(host) and not parsed.username:
            hosts.add(host)
    if hosts:
        item["websites"] = sorted(hosts)
    ended = {year(v, checked) for v, _ in values(claims, "P576")} - {None}
    if ended:
        item["ended"] = max(ended)
    parents = {
        v.get("id")
        for v, q in values(claims, "P749")
        if isinstance(v, dict) and "P582" not in q and ENTITY.fullmatch(v.get("id", ""))
    }
    if parents:
        item["parentCount"] = len(parents)
    # A historical employee count is useful only with an explicit reference year.
    dated = {}
    for value, qualifiers in values(claims, "P1128"):
        if not isinstance(value, dict) or not re.fullmatch(r"\+?[1-9]\d{0,7}", value.get("amount", "")):
            continue
        for point in qualifiers.get("P585", []):
            stamp = year(point.get("datavalue", {}).get("value"), checked)
            if stamp:
                dated.setdefault(stamp, set()).add(int(value["amount"]))
    if dated and len(dated[max(dated)]) == 1:
        item.update(staff=next(iter(dated[max(dated)])), staffYear=max(dated))
    return item


def collect(rows):
    targets = set()
    for r in rows:
        info = r["validation"]
        link = info.get("listing", {})
        if info["next"] in ("hold", "excluded") or link.get("name") != "Wikidata":
            continue
        url = link["url"]
        if not url.startswith(BASE) or not ENTITY.fullmatch(url[len(BASE) :]):
            raise ValueError("Use the recorded public organization identifier")
        targets.add(url[len(BASE) :])
    results = []
    ids = sorted(targets)
    for start in range(0, len(ids), 25):
        if start:
            sleep(1)  # serialize requests to the official public data API
        chunk = ids[start : start + 25]
        params = urlencode(
            dict(
                action="wbgetentities",
                ids="|".join(chunk),
                props="info|claims",
                languages="en",
                format="json",
                maxlag=5,
            )
        )
        req = Request(
            "https://www.wikidata.org/w/api.php?" + params,
            headers={"User-Agent": "MECGResearchBot/0.1 (https://mecgmichigan.com)"},
        )
        with urlopen(req, timeout=45) as response:
            payload = json.load(response)
        if "entities" not in payload:
            raise ValueError("Wikidata unavailable. Leave these listings unverified.")
        for qid in chunk:
            entity = payload["entities"].get(qid)
            if entity and entity.get("id") == qid and "missing" not in entity:
                results.append(summarize(entity, datetime.now(timezone.utc).date().isoformat()))
    print(len(results), "of", len(ids), "organization records returned")
    return results


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("audited", type=Path)
    cli.add_argument("output", type=Path)
    args = cli.parse_args()
    if args.output.exists():
        cli.error("Use a new output path")
    observed = collect(json.loads(args.audited.read_text())["rows"])
    with args.output.open("x") as f:
        json.dump(observed, f, indent=2)
