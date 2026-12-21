"""Local T3 review bank. Never calls a model, a contact API or a sending endpoint."""
import argparse
import datetime as dt
import hashlib
import json
from pathlib import Path
import re
from urllib.parse import urlsplit


def norm(text):
    return " ".join(text.split())


def age(checked, today):
    return (today - dt.date.fromisoformat(checked[:10])).days


def verify(page, domain, quote, today):
    if page.get("issue"):
        return page["issue"]
    parsed = urlsplit(page["url"])
    if parsed.scheme != "https" or parsed.netloc.lower().removeprefix("www.") != domain or parsed.query:
        return "Confirm source ownership"
    if not 0 <= age(page["checked"], today) <= 30:
        return "Refresh source snapshot"
    text = page["text"]
    if hashlib.sha256(text.encode()).hexdigest() != page["digest"]:
        return "Snapshot changed"
    if len(norm(quote)) < 20 or len(quote.split()) > 25 or "@" in quote:
        return "Select a short public passage without contact details"
    if norm(quote) not in norm(text):
        return "Passage missing from this page"
    return ""


def review(record, note, today):
    pages = record["pages"]
    audit = []
    for p in pages:
        item = {k:p[k] for k in ("url","checked","digest","issue") if k in p}
        item["matches"] = sum(bool(norm(q)) and norm(q) in norm(p.get("text","")) for q in record["legacy"])
        audit.append(item)
    issues = [p["issue"] for p in audit if p.get("issue")]
    matched = sum(bool(norm(q)) and any(norm(q) in norm(p.get("text","")) for p in pages) for q in record["legacy"])
    if matched < len(record["legacy"]):
        issues.append("One or more legacy quotes could not be reproduced. Do not reuse them.")
    result = dict(domain=record["domain"],company=record["company"],pages=audit,matched=matched,
                  total=len(record["legacy"]),issues=issues,status="Hold",checked=pages[0]["checked"])
    if not note:
        issues.append("No T3 interpretation yet. Review identity and source availability.")
        return result
    index, quote, published, fact, caveat, project, function = note
    result["reviewer"]="Astra in T3 · model judgment"
    result["caution"]=caveat
    if index == "-":
        return result
    page = pages[int(index)]
    problem = verify(page,record["domain"],quote,today)
    if problem:
        issues.append(problem)
        return result
    result.update(quote=quote, url=page["url"], checked=page["checked"], digest=page["digest"], fact=fact)
    if published:
        stamp=dt.date.fromisoformat(published)
        text=norm(page["text"])
        nearby=" ".join(text[max(0,m.start()-180):m.end()+180] for m in re.finditer(re.escape(norm(quote)),text)).casefold()
        if not any(stamp.strftime(fmt).casefold() in nearby for fmt in ("%B %-d, %Y","%b %-d, %Y","%Y-%m-%d","%-m.%-d.%y")):
            issues.append("Date missing near passage. Check original article.")
            return result
        result["published"]=published
        if not 0 <= age(published,today) <= 365:
            issues.append("Outside the activity window. Find a current source.")
            return result
    else:
        issues.append("No confirmed publication date. Do not describe this as recent.")
    if project:
        result.update(project=project,function=function,status="Opportunity" if published else "Background")
    return result


def build(folder, notes, today):
    decisions={}
    for line in notes.read_text().splitlines():
        if not line or line.startswith("#"):
            continue
        domain,*note=line.split("|")
        if domain in decisions or len(note)!=7:
            raise ValueError(domain)
        decisions[domain]=note
    records=[json.loads(p.read_text()) for p in sorted(folder.glob("*.json"))]
    if set(decisions)-{r["domain"] for r in records}:
        raise ValueError("Unknown company")
    return [review(r,decisions.get(r["domain"]),today) for r in records]


def report(rows, today, followups=False):
    lines=["# W27 research bank · "+str(today),"",
           "Private research only. All contacts, headcounts, client conflicts and sending eligibility remain unconfirmed. No outbound actions. Opportunities are Astra judgments, not statements of need.",
           "", "## Coverage", ""]
    for key in ("Opportunity","Background","Hold"):
        lines.append(f"- {key} · {sum(r['status']==key for r in rows)} of {len(rows)}")
    sources=[p for r in rows for p in r["pages"]]
    lines += [f"- Usable public snapshots · {sum('digest' in p for p in sources)} of {len(sources)} attempted URLs",
              f"- Legacy passages reproduced · {sum(r['matched'] for r in rows)} of {sum(r['total'] for r in rows)}",
              "", "## Limitations shared by the pilot", "",
              "Selection favors old Tier A companies with news URLs. It cannot estimate coverage of the full pool. Old local cache files were missing. Page matches prove wording only. Confirm the legal entity, date and current situation before using any context. A failed URL does not establish that a business closed.",
              "", "Firecrawl and Apollo were not exercised. No verified recipient, Michigan connection, funding score or reply outcome is inferred. Research and critique were separate steps in one T3 session, not independent human review."]
    for key in ("Opportunity","Background","Hold"):
        lines+=["","## "+key]
        for r in rows:
            if r["status"]!=key:
                continue
            lines+=["","### "+r["company"]+" · "+r["domain"],""]
            if r.get("quote"):
                lines += [r["fact"],"",f'> {r["quote"]}',"",f'[Company source]({r["url"]}) · {r.get("published","date unknown")} · checked {r["checked"][:10]}',""]
            if r.get("project"):
                lines += ["Suggested function · "+r["function"],"","Project hypothesis · "+r["project"],""]
            lines += [r.get("caution",""),""]+["- "+i for i in dict.fromkeys(r["issues"])]
            lines+=["",f'Legacy quote matches · {r["matched"]}/{r["total"]}',""]
            for p in r["pages"]:
                lines.append("- "+p["url"]+" — "+p.get("issue","snapshot captured")+" · "+p["checked"][:10])
    if followups:
        lines[0]="# Related leads · outside pilot · "+str(today)
        lines=[s.replace("Selection favors old Tier A companies with news URLs.","Related domains require reconciliation.").replace("Limitations shared by the pilot","Limitations") for s in lines]
    else:
        lines[2:2]=["[Related domains and new leads](followups/BANK.md) · check aliases before enrichment.",""]
    return "\n".join(lines)+"\n"


def stage(rows, db):
    # Only update existing W27 leads, with an optimistic revision lock.
    for r in rows:
        current=db("leads",{"domain":"eq."+r["domain"],"select":"id,revision,stage,request,research"})
        if not current or current[0]["stage"] not in ("Research","Review") or current[0]["request"]:
            continue
        lead=current[0]
        if lead["research"].get("bank")==r:
            continue
        research={**lead["research"],"bank":r}
        research.pop("decision",None)
        changed=db("leads",{"id":"eq."+lead["id"],"revision":"eq."+str(lead["revision"])},
                   {"research":research,"actor":"worker","stage":"Review"},"PATCH")
        if not changed:
            raise RuntimeError("Newer edit. Review before retrying.")


if __name__=="__main__":
    args=argparse.ArgumentParser()
    for arg in ("snapshots","notes","output"):
        args.add_argument(arg,type=Path)
    args.add_argument("--stage-reviewed",action="store_true")
    args.add_argument("--followups",action="store_true")
    a=args.parse_args()
    today=dt.datetime.now(dt.timezone.utc).date()
    rows=build(a.snapshots,a.notes,today)
    a.output.mkdir(mode=0o700,parents=True,exist_ok=True)
    version=hashlib.sha256(json.dumps(rows,sort_keys=True).encode()).hexdigest()[:12]
    (a.output/(version+".json")).write_text(json.dumps(rows,indent=2))
    (a.output/"BANK.md").write_text(report(rows,today,a.followups))
    print(version, len(rows))
    if a.stage_reviewed and a.followups:
        raise ValueError("Resolve aliases before staging")
    if a.stage_reviewed:
        from worker import db
        stage(rows,db)
