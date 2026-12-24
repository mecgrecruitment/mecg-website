"""Compare public passages to another set of local captures. No network or send operations."""

import argparse
import json
import re
from collections import Counter
from datetime import date
from hashlib import sha256
from pathlib import Path

from bank import date_near_passage, norm
from publications import signature
from scope_checks import check_link, page_id

RESULTS = {"matched", "different", "date", "restricted", "unavailable", "article"}


def targets(row):
    info = row["validation"]
    if info["next"] in {"hold", "excluded"} or row["state"] in {"Hold", "Excluded"}:
        return
    if info.get("project"):
        yield "primary", row["url"], row["quote"], row["date"]
        if c := info.get("comparison"):
            yield "comparison", c["url"], c["locate"], None
    if x := info.get("refreshLead"):
        # A suggested date can refer to a release, edit or preview. Only test the phrase.
        yield "suggestion", x["url"], x["locate"], None


def inspect(page, url, phrase, stamp, checked):
    if page["url"] != url or page["checked"][:10] != checked:
        raise ValueError("Check the capture date and final address")
    if error := page.get("issue"):
        result = "restricted" if error.endswith(("(999)", "(403)", "(401)")) else "unavailable"
        return {"result": result}
    text = page["text"]
    if sha256(text.encode()).hexdigest() != page["digest"] or not norm(phrase):
        raise ValueError("Capture or text mismatch")
    if norm(phrase) not in norm(text):
        result = "different"
    elif stamp and not date_near_passage(text, phrase, date.fromisoformat(stamp)):
        result = "date"
    else:
        result = "matched"
    return dict(result=result, digest=page["digest"])


def read_page(folder, row, kind, url, quote, stamp, checked):
    file = folder / (str(row["id"]) + kind + ".json")
    check = inspect(json.loads(file.read_text()), url, quote, stamp, checked)
    # If a headline has rolled off the homepage the original dated article may still
    # carry the same passage. Keep the old address and require a direct match to both.
    alternate = folder / (str(row["id"]) + "article.json")
    if kind == "primary" and check["result"] == "different" and alternate.exists():
        page = json.loads(alternate.read_text())
        replacement = inspect(page, page["url"], quote, stamp, checked)
        if replacement["result"] != "matched":
            raise ValueError("Article does not reproduce the dated passage")
        check.update(result="article", article=page["url"], articleDigest=replacement["digest"])
    validate_check(row, kind, check, url, checked)
    return check


def validate_check(row, kind, check, url, checked):
    result = check["result"]
    expected = {"result"}
    if result not in RESULTS or (kind != "primary" and result in {"date", "article"}):
        raise ValueError("Unknown repeat check result")
    if result not in {"unavailable", "restricted"}:
        expected.add("digest")
    if result == "article":
        expected.update(("article", "articleDigest"))
        link = check["article"]
        check_link(dict(url=link, domain=row["domain"], checked=checked), date.fromisoformat(checked))
        if page_id(link) == page_id(url):
            raise ValueError("Use a different article")
    if set(check) != expected or any(
        not re.fullmatch("[0-9a-f]{64}", check[key]) for key in expected & {"digest", "articleDigest"}
    ):
        raise ValueError("Invalid repeat check or digest")


def from_captures(data, folder):
    checked = data["auditDate"]
    receipts = {}
    for row in data["rows"]:
        pages = {
            kind: read_page(folder, row, kind, url, quote, stamp, checked)
            for kind, url, quote, stamp in targets(row)
        }
        if pages:
            item = dict(checked=checked, version=row["validation"]["version"], pages=pages)
            item["receipt"] = signature(item)
            receipts[str(row["id"])] = item
    return receipts


def attach(data, receipts):
    """Never update a source date, override a restriction or turn a suggestion into evidence."""
    pending = {}
    for row in data["rows"]:
        links = {k: url for k, url, *_ in targets(row)}
        if not links:
            continue
        key = str(row["id"])
        info = row["validation"]
        item = receipts.get(key, {})
        if (
            set(item) != {"checked", "pages", "version", "receipt"}
            or item["checked"] != data["auditDate"]
            or set(item["pages"]) != set(links)
            or item["version"] != info["version"]
            or item["receipt"] != signature(item)
            or "repeatCheck" in info
        ):
            raise ValueError(f"Missing or stale repeat check for company {key}")
        for kind, url in links.items():
            validate_check(row, kind, item["pages"][kind], url, data["auditDate"])
        pending[key] = row
    if not pending or pending.keys() != receipts.keys():
        raise ValueError("Repeat checks must cover only current projects and suggested updates")
    for key, row in pending.items():
        info = row["validation"]
        info["repeatCheck"] = receipts[key]["pages"]
        info.pop("version")
        info["version"] = signature(row)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("audit", type=Path)
    cli.add_argument("captures", type=Path)
    cli.add_argument("receipts", type=Path)
    args = cli.parse_args()
    audit = json.loads(args.audit.read_text())
    records = from_captures(audit, args.captures)
    attach(audit, records)
    if args.receipts.resolve().is_relative_to(Path.cwd().resolve()):
        raise ValueError("Write private receipts outside the website checkout")
    with args.receipts.open("x") as f:
        args.receipts.chmod(0o600)
        json.dump(records, f, indent=2)
    for category in ("primary", "comparison", "suggestion"):
        print(
            category,
            dict(
                Counter(v["pages"][category]["result"] for v in records.values() if category in v["pages"])
            ),
        )
