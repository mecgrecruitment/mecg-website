"""Validate a complete export against the research database and per-domain snapshots."""

import argparse
import json
import sqlite3
import sys
from collections import Counter
from datetime import date
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit


def validate(engine, path, require_complete=False):
    if not __debug__:
        raise RuntimeError("Re-run validation with Python assertions enabled")
    root = engine / "data/w27-bank"
    sys.path.insert(0, str(engine / "engine"))
    from bank import date_near_passage, verify
    from ingest import norm

    db = sqlite3.connect((engine / "data/outreach.db").as_uri() + "?mode=ro", uri=True)
    data = json.loads(path.read_text())
    rows = data["rows"]
    expected = dict(
        db.execute(
            "select id,domain from organizations where nullif(retain_until,'') is null or date(retain_until)>=date('now')"
        )
    )
    assert len(expected) == len(rows) and {r["id"]: r["domain"] for r in rows} == expected
    assert len({r["domain"] for r in rows}) == len(rows)
    assert not any(
        set(r).intersection({"email", "recipient", "phone", "contact", "person", "draft", "body"})
        for r in rows
    )
    if require_complete and "auditDate" not in data:
        raise ValueError("A complete audit is required")
    if "auditDate" in data:
        first_deadline = db.execute(
            "select min(date(retain_until)) from organizations where date(retain_until) >= date('now')"
        ).fetchone()[0]
        assert data.get("retainThrough") == first_deadline, (
            "Retention cutoff differs from the source database"
        )
        from audit import check_order, usable_pages
        from campus import campus_context, validate_context
        from evidence import check_label, plan_anchor
        from publications import validate_applied
        from restrictions import FOCUS, anchor, individual
        from scope_checks import check_refresh, compare_scope, validate_check
        from staffing import validate_project_checks

        indexed = {r["id"]: r for r in rows}
        domains = {r["domain"]: r for r in rows}
        for r in rows:
            detail = r["validation"]
            assert detail["next"] == check_order(r, detail)
            validate_project_checks(r, date.fromisoformat(data["auditDate"]), require_complete)
            safe = {**r, "validation": {k: v for k, v in detail.items() if k != "version"}}
            assert (
                sha256(json.dumps(safe, ensure_ascii=False, sort_keys=True).encode()).hexdigest()
                == detail["version"]
            )
            if r["state"] == "Opportunity":
                assert r["question"] and r["team"] and r["sourceKind"] in ("Announcement", "Publication")
            if detail.get("publication"):
                validate_applied(r, date.fromisoformat(data["auditDate"]))
                assert detail["readable"] == len(usable_pages(root, r)) + 1
            if detail.get("staffEvidence"):
                staff = detail["staffEvidence"]
                assert staff["check"] == check_label(staff["range"])
                assert staff["checked"] <= data["auditDate"] and staff["url"].startswith("https://")
                if staff["check"]:
                    assert detail["next"] != "idea"
            if "refreshLead" in detail:
                check_refresh(r, detail["refreshLead"], date.fromisoformat(data["auditDate"]))
            if "comparison" in detail:
                item = detail["comparison"]
                validate_check({**item, "domain": r["domain"]}, date.fromisoformat(data["auditDate"]))
                assert compare_scope(r, item) == item
                if item["result"] == "overlap":
                    assert detail["next"] == "scope" and not (r.get("example") or detail.get("discussion"))
            if "campus" in detail:
                assert detail["next"] not in ("hold", "excluded")
                item = {**detail["campus"], "id": r["id"], "domain": r["domain"]}
                validate_context(item, date.fromisoformat(data["auditDate"]))
                assert campus_context(r, item, usable_pages(root, r)) == detail["campus"]
            if "discussion" in detail:
                discussion = detail["discussion"]
                assert plan_anchor(r) == discussion["anchor"] and discussion["role"] and discussion["angle"]
                assert detail["next"] == "idea" and detail["project"] and r["packet"]
            if require_complete and detail["next"] == "idea" and not detail.get("discussion"):
                raise ValueError("Missing a role and discussion note")
            if detail.get("project"):
                project = detail["project"]
                assert (
                    r["state"] == "Opportunity" and r["reviewed"] and project["measure"] and project["stop"]
                )
                assert r["date"] <= project["checked"] <= data["auditDate"] and project["url"].startswith(
                    "https://"
                )
                assert not project.get("warning") or detail["next"] != "idea"
                if project.get("basis") == "passage":
                    assert r["url"] == project["url"] and plan_anchor(r) == project["anchor"]
            if require_complete and r["state"] == "Opportunity" and not detail.get("project"):
                raise ValueError("Missing a project test")
            if require_complete and not individual(r):
                raise ValueError(f"Missing a review for record {r['id']}")
            if "archive" in detail:
                item = detail["archive"]
                assert item["focus"] in FOCUS and item["note"] and item["anchor"] == anchor(r)
                assert r["state"] in ("Hold", "Excluded") and not r.get("question")
                assert detail["next"] in ("hold", "excluded") and not r.get("example")
            if "repeat" in detail:
                repeat = detail["repeat"]
                assert (
                    detail["next"] in ("hold", "excluded", "identity") and len(repeat["words"].split()) == 7
                )
                for domain in repeat["peers"]:
                    other = domains[domain]["validation"]["repeat"]
                    assert r["domain"] in other["peers"] and other["words"] == repeat["words"]
            if detail.get("priorReasons"):
                assert r["state"] in ("Hold", "Excluded")
            if detail.get("gap"):
                assert not detail["readable"] and detail.get("listing", {}).get("observed")
                assert not r.get("question") and not r["url"]
                assert detail["next"] in ("identity", "size", "source", "hold")
                if detail["gap"]["focus"] == "hold":
                    assert r["state"] == "Hold"
            if detail.get("family"):
                assert detail["next"] in ("hold", "excluded", "identity")
                family = detail["family"]
                for other in family["members"]:
                    peer = indexed[other["id"]]
                    assert peer["domain"] == other["domain"] and peer["validation"]["family"] == family
                    assert other["restricted"] == (peer["state"] in ("Hold", "Excluded"))
            if detail.get("flag"):
                note = detail["flag"]
                assert not r["reviewed"] and not r.get("screened") and not r.get("question")
                assert (
                    not r["idea"]
                    and note["note"]
                    and any(
                        p["url"] == note["url"] and p["digest"] == note["digest"]
                        for p in usable_pages(root, r)
                    )
                )
                if note["kind"] in ("stop", "preserve"):
                    assert r["state"] in ("Hold", "Excluded")
            if detail.get("listingHold"):
                assert detail["listing"]["observed"]["status"] in ("Acquired", "Inactive") or detail[
                    "listing"
                ]["observed"].get("ended")
            external = detail.get("secondary", {})
            if external:
                assert external["url"].startswith("https://") and external["checked"] <= data["auditDate"]
                assert external["note"] and external["step"] in ("identity", "source", "hold")
                if external.get("lane"):
                    assert external["lane"] == "community" and external["step"] == "hold"
                    assert detail["next"] in ("hold", "excluded")
                if external["step"] == "identity":
                    assert detail["next"] in ("hold", "excluded", "identity")
            if detail.get("restricted") or detail.get("listingHold") or external.get("step") == "hold":
                assert (
                    r["state"] in ("Hold", "Excluded")
                    and "programs" not in detail
                    and not r.get("question")
                )
            if detail.get("programs"):
                assert r["state"] not in ("Hold", "Excluded")
                assert all(
                    p["url"].startswith("https://") and "@" not in p["url"] + p["label"]
                    for p in detail["programs"]
                )
            if r.get("example"):
                assert r["packet"] and detail["next"] == "idea" and r["state"] == "Opportunity"
            if r.get("screened"):
                assert not r["short"] and not r["reviewed"] and r["state"] in ("Source found", "Hold")
                assert bool(r.get("question")) == bool(r["url"])
                assert r["reason"] and (not r["url"] or r["idea"] and r["team"] and r["service"])
            if r.get("topic"):
                assert r["state"] == "Source found" and not r["reviewed"] and r["url"] and r["question"]
                assert len(r["quote"].split()) <= 25 and r["idea"] and r["team"]
            if r.get("question"):
                assert r["url"] and r["state"] in ("Opportunity", "Background", "Source found")
        print("Full audit", dict(Counter(r["validation"]["next"] for r in rows)))
        print(
            "Companies with page text and an individual model check",
            sum(
                bool(
                    r["validation"]["readable"]
                    and (r["reviewed"] or r.get("screened") or r["validation"].get("flag"))
                )
                for r in rows
            ),
        )
        active = [r for r in rows if r["validation"]["next"] not in ("hold", "excluded")]
        covered = [r for r in active if individual(r)]
        print("All individual checks", sum(map(individual, rows)), "of", len(rows))
        print("Open records with an individual model note", len(covered), "of", len(active))
    checked = 0
    for r in rows:
        d = r["domain"]
        assert "/" not in d and r["reason"] and r["name"]
        if r["state"] == "Opportunity":
            assert r["reviewed"] and r["date"] and r["idea"] and r["fact"] and r["quote"] and r["url"]
        old = r.get("validation", {}).get("publication", {}).get("previous", r)
        if not r["audit"]:
            assert not old["url"]
            continue
        original = root / "snapshots" / (d + ".json")
        pages = (
            json.loads(original.read_text())["pages"]
            if original.exists()
            else json.loads((root / "directory/pages" / (d + ".json")).read_text())
        )
        assert len(r["audit"]) == len(pages)
        for p, item in zip(pages, r["audit"]):
            if p.get("digest"):
                assert sha256(p["text"].encode()).hexdigest() == p["digest"]
                assert urlsplit(p["url"]).netloc.lower().removeprefix("www.") == d
                checked += int(bool(item["url"]))
        if old["url"]:
            assert old["quote"] and any(
                p["url"] == old["url"] and norm(old["quote"]) in norm(p.get("text", "")) for p in pages
            ), d
            if old.get("state") == "Opportunity":
                on = date.fromisoformat(data.get("auditDate") or data["date"])
                stamp = date.fromisoformat(old["date"])
                assert 0 <= (on - stamp).days <= 365 and any(
                    p.get("url") == old["url"]
                    and not verify(p, d, old["quote"], on)
                    and stamp <= date.fromisoformat(p["checked"][:10])
                    and date_near_passage(p["text"], old["quote"], stamp)
                    for p in pages
                ), "Missing evidence for a dated project"
    assert checked == data["stats"]["usable"]
    print("Unique companies", len(rows))
    print("Legacy A/B shortlist", sum(r["short"] for r in rows))
    print("Astra reviews", sum(r["reviewed"] for r in rows))
    print("URL checks", sum(len(r["audit"]) for r in rows))
    print("Snapshot digests verified", checked)
    print("Additional source receipts checked", sum("publication" in r.get("validation", {}) for r in rows))
    print("Rows with a cited passage", sum(bool(r["url"]) for r in rows))
    print(
        "Companies with an original saved page", sum(any(not p["issue"] for p in r["audit"]) for r in rows)
    )
    print(
        "Companies with automatic research prompts",
        sum("question" in r and not r["reviewed"] and not r.get("screened") for r in rows),
    )
    print("Individual excerpt questions", sum(bool(r.get("question") and r.get("screened")) for r in rows))
    print("Individual shortlist questions", sum("question" in r and r["reviewed"] for r in rows))
    print("Results", dict(Counter(r["state"] for r in rows)))
    print("URL limitations", dict(Counter(p["issue"] for r in rows for p in r["audit"] if p["issue"])))
    print("Legacy quote checks", data["stats"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("engine", type=Path)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--require-complete", action="store_true")
    args = parser.parse_args()
    validate(args.engine, args.snapshot, args.require_complete)
