"""Apply private, individually written research notes. A note can never release a hold."""

import datetime as dt
import json
import re

from bank import review

SERVICES = {"Product", "Data", "Automation", "Operations", "Strategy"}
TYPES = {"Announcement": "Opportunity", "Publication": "Opportunity", "Background": "Background"}
CONTACT = re.compile(r"@|https?://|www\.|(?:\(\d{3}\)|\b\d{3})[-. ]*\d{3}[-. ]\d{4}\b", re.I)


def apply_assessments(data, bank, path):
    today = dt.date.fromisoformat(data["date"])
    by_host = {row["domain"]: row for row in data["rows"]}
    seen = set()
    for number, line in enumerate(path.read_text().splitlines(), 1):
        if not line or line.startswith("#"):
            continue
        fields = line.split("|")
        if len(fields) != 10 or CONTACT.search(line):
            raise ValueError(f"Review {number}: expected ten fields without contact details")
        domain, page, quote, date, fact, caution, idea, team, service, kind = fields
        row = by_host.get(domain)
        if domain in seen or not row or not row["short"] or not caution.strip():
            raise ValueError(f"Review {number}: duplicate, unknown, off shortlist or missing caution")
        seen.add(domain)
        existing = row["reviewed"]
        if row["state"] not in ({"Opportunity", "Background"} if existing else {"Source found"}):
            raise ValueError(f"Review {number}: resolve the existing restriction separately")
        if kind == "Hold":
            if existing or page != "-" or any((quote, date, fact, idea, team, service)):
                raise ValueError(f"Review {number}: a hold needs only a reason")
            row.update(state="Hold", reason=caution, reviewed=True, quote="", url="")
            row.pop("question", None)
            row.pop("service", None)
            continue
        if (
            kind not in TYPES
            or service not in SERVICES
            or not page.isdecimal()
            or not all(x.strip() for x in (fact, idea, team, quote))
        ):
            raise ValueError(f"Review {number}: missing source, service or project detail")
        original = bank / "snapshots" / (domain + ".json")
        pages = (
            json.loads(original.read_text())["pages"]
            if original.exists()
            else json.loads((bank / "directory/pages" / (domain + ".json")).read_text())
        )
        if int(page) >= len(pages) or int(page) >= len(row["audit"]):
            raise ValueError(f"Review {number}: source index out of range")
        audit = row["audit"][int(page)]
        result = review(
            dict(domain=domain, company=row["name"], legacy=[], pages=pages), fields[1:8], today
        )
        if (
            result["status"] != TYPES[kind]
            or audit["issue"]
            or not audit["url"]
            or result["url"] != audit["url"]
            or result["checked"][:10] != audit["checked"]
        ):
            raise ValueError(f"Review {number}: check the page, quote, publication date or source age")
        note = dict(
            quote=quote,
            url=result["url"],
            date=date,
            fact=fact,
            reason=caution,
            idea=idea,
            team=team,
            state=result["status"],
        )
        if existing and any(row[k] != v for k, v in note.items()):
            raise ValueError(f"Review {number}: original review changed, reconcile before reclassifying")
        if not existing:
            row.update(note, reviewed=True)
            row["issues"] = list(dict.fromkeys(result["issues"]))
            if row["live"] < row["total"]:
                row["issues"].append("Some historical quotes did not reproduce. Use the cited passage.")
            row.pop("question", None)
        row.update(service=service, sourceKind=kind)
    if not seen:
        raise ValueError("Empty review file")
