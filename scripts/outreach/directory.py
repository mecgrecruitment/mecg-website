"""Build the private W27 website snapshot. Never export contacts, drafts or raw web pages."""
import argparse
import collections
import datetime as dt
import json
import re
import sqlite3
import sys
from pathlib import Path
from urllib.parse import urlsplit

BLOCKED = {"fraserlawfirm.com","clarkhill.com","atomicobject.com","huroncapital.com","rockventures.com","chasecreative.com"}


# These are review prompts selected by text patterns, never claims about demand.
QUESTIONS=[
    (r"warehouse|distribution center|inventory|fulfillment","Operations","Where do inventory counts change hands? Compare the recorded quantities at two handoffs for one product family."),
    (r"assembl(y|ing)|manufactur|production line|fabrication","Operations","Which step sets the pace for one product line? Build a capacity worksheet using anonymized processing times."),
    (r"consumer|retail|stores|locations|restaurants","Data","Which locations see different demand patterns? Prototype a weekly comparison using aggregate sales."),
    (r"analytics|business intelligence|dashboard|reporting","Data","Which decisions depend on a recurring report? Map one metric to its source and test how quickly it can be refreshed."),
    (r"integration|\bapi\b|developers|open.source|software development","Product","Where does a new developer first get stuck? Walk through one public integration and test a revised setup guide."),
    (r"machine learning|\bai\b|automation|automated|automate","Automation","Which routine task needs the most human review? Design a small evaluation with synthetic inputs and explicit acceptance criteria."),
    (r"logistics|shipping|delivery|freight|fleet","Operations","How are exceptions handed off? Map one delivery workflow and build a delay summary from sample timestamps."),
    (r"software|platform|subscription|onboarding","Product","Which setup steps require assistance? Map one first-use journey and test an improved sequence."),
    (r"electric|charging|energy|battery|solar","Strategy","Which customer use cases do competing products support? Compare public specifications for a single market."),
    (r"hospital|clinic|patients|healthcare|care provider","Operations","Which administrative requests are routed more than once? Map intake with synthetic requests only, excluding patient records."),
]


def safe(s, n=300):
    if not isinstance(s,str) or re.search(r'@|https?://|www\.|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b',s,re.I):
        return ""
    return " ".join(s.split())[:n]


def link(s):
    try:
        p=urlsplit(s)
        if p.scheme=="https" and p.hostname and not (p.username or p.password or p.query or p.fragment) and "@" not in s:
            return s
    except ValueError:
        pass
    return ""


def clip(s):
    return " ".join(safe(s,400).split()[:22])


def generate(engine,bank,review,related,assessments=None):
    sys.path.insert(0,str(engine/"engine"))
    from ingest import blocks, norm
    db=sqlite3.connect((engine/"data/outreach.db").as_uri()+"?mode=ro",uri=True)
    db.row_factory=sqlite3.Row
    archived={}
    for path in sorted((engine/"data/batches_v2").glob("*.md")):
        archived.update(blocks(path.read_text()))
    sources=collections.defaultdict(list)
    for oid,u in db.execute("select org_id,url from pages order by kind"):
        if link(u):sources[oid].append(u)
    from bank import review as check
    extra_notes={}
    for line in (bank/"directory/reviews.psv").read_text().splitlines():
        host,*fields=line.split("|")
        extra_notes[host]=fields
    reviews={r["domain"]:r for r in json.loads(review.read_text())}
    more=json.loads(related.read_text())
    aliases=dict(zip(["ambiqmicro.com","censys.io","groundedrvs.com","wheel.me"],["ambiq.com","censys.com","groundedevs.com","item24.com"]))
    add={r["domain"]:r for r in more}
    counts=collections.Counter()
    rows=[]
    today=dt.datetime.now(dt.timezone.utc).date()
    for o in db.execute("""select o.id,o.domain,o.name,o.display_name,o.track,o.campaign_conflict,o.parent_domain,o.excluded_reason,o.retain_until,
        s.tier,s.segment,s.evidence,s.trigger,s.project_idea,s.trigger_date from organizations o left join scores s on o.id=s.org_id order by o.id"""):
        if o["retain_until"] and o["retain_until"]<today.isoformat():continue
        domain=o["domain"]
        old=o["tier"] or "—"
        short=old in ("A","B") and o["track"]=="paid" and not o["campaign_conflict"]
        r=reviews.get(domain,{})
        other=add.get(aliases.get(domain))
        pagefile=bank/"directory/pages"/(domain+".json")
        if r:
            pages=json.loads((bank/"snapshots"/(domain+".json")).read_text())["pages"]
        elif "/" not in domain and pagefile.exists():
            pages=json.loads(pagefile.read_text())
        else: pages=[]
        audit=[dict(url=link(p["url"]),issue=p.get("issue","" if link(p["url"]) else "Final URL withheld. Check canonical link."),checked=p.get("checked","")[:10]) for p in pages]
        text=[(norm(p["text"]),link(p["url"])) for p in pages if p.get("text") and link(p["url"])]
        counts['pages']+=len(pages)
        counts['usable']+=len(text)
        quotes=[q for q in json.loads(o["evidence"] or "[]") if isinstance(q,str) and len(norm(q))>=15]
        if domain in extra_notes:
            r=check(dict(domain=domain,company=o["name"],legacy=quotes,pages=pages),extra_notes[domain],today)
            if not r.get("quote"):raise ValueError(domain)
        history=[q for q in quotes if norm(q) in archived.get(o["id"],"")]
        matches=[(q,u) for q in quotes for t,u in text if norm(q) in t]
        counts['legacy']+=len(quotes)
        counts['historical_matches']+=len(history)
        counts['web_matches']+=len(set(q for q,u in matches))
        passage,url=next(((clip(q),u) for q,u in matches if clip(q)),("",""))
        if not passage:
            for p in pages:
                found=next((s for s in re.split(r'(?<=[.!?])\s+',p.get("text","")) if 55<len(s)<260 and safe(s) and re.search(r'\b(manufactur\w+|operations|supply chain|software|automati\w+|platform|data|engineering|products|customers)\b',s,re.I) and not re.search('cookies|privacy|copyright|terms of|please enable|browser|sign in',s,re.I)),None)
                if found and link(p["url"]):
                    passage,url=clip(found),link(p["url"])
                    break
        state="Source found" if text else "Unavailable" if pages else "Archive only" if history else "No evidence"
        why="Check the quote in context and confirm publication date, ownership and current fit."
        if state=="Unavailable":why="Review failed links and confirm the current domain."
        if state=="Archive only":why="Only the old company profile supports this text. Find a current original source."
        if state=="No evidence":why="No usable source passage. Establish identity and activity first."
        if r:
            state=r["status"]
            why=r["caution"]
            passage,url=r.get("quote",""),r.get("url","")
        if o["campaign_conflict"]:state,why="Hold","Resolve the existing campaign conflict before further action."
        if o["parent_domain"] and o["parent_domain"]!=domain:state,why="Hold","Check the parent organization and deduplicate across subsidiaries."
        if old=="H":state,why="Hold","Legacy research hold. Resolve identity, eligibility and evidence."
        if old=="X" or domain in BLOCKED or o["excluded_reason"]:
            state,why="Excluded",safe(o["excluded_reason"]) or "Excluded under the existing targeting rules. Do not contact."
        if domain in {"acelfil.com","gm.com"}:
            state,why="Excluded","Named MECG case in the W27 brief. Exclude past clients from prospecting."
        elif re.search(r"\b(law firm|consulting|venture capital|private equity)\b",o["name"],re.I):
            state,why="Excluded","Company name matches an excluded business category. Check legal identity before any change."
        elif o["track"]=="pro bono" and state!="Excluded":
            state,why="Hold","Separate legacy nonprofit or community list. Check status outside this campaign."
        elif domain=="independentbank.com":
            state,why="Hold","Legacy name Independent Financial conflicts with the announcement naming Independent Bank. Resolve the legal entity."
        elif domain=="censys.com":
            state,why="Hold","Reconcile censys.io and censys.com before further research."
        if not passage and not r and history:
            passage=next((clip(q) for q in history if clip(q)),"")
        row=dict(id=o["id"],name=safe(o["name"]) if safe(o["name"]) and not re.fullmatch("Q[0-9]+",o["name"]) else safe(o["display_name"]) or domain,domain=domain,tier=old,segment=o["segment"] or "Unknown",
            state=state,short=short,reason=why,matched=len(history),total=len(quotes),live=len(set(q for q,u in matches)),audit=audit,
            links=sources[o["id"]][:5] if not pages else [],quote=passage,url=url,fact=r.get("fact",""),date=r.get("published",""),
            idea=r.get("project",""),team=r.get("function",""),issues=list(dict.fromkeys(r.get("issues",[]))),reviewed=bool(r),
            trigger=safe(o['trigger']),oldIdea=safe(o["project_idea"]),track=o["track"] or "Unknown")
        if domain=="adriansteel.com":row["name"]="Adrian Steel"
        if state=="Source found" and url:
            for pattern,service,prompt in QUESTIONS:
                if re.search(pattern,passage,re.I):
                    row["question"]=prompt
                    row["service"]=service
                    break
        if other:row["related"]={k:other.get(k,"") for k in ("domain","fact","caution","url","project")}
        rows.append(row)
    data=dict(date=today.isoformat(),stats=dict(counts),rows=rows)
    if assessments:
        from assessments import apply_assessments
        apply_assessments(data,bank,assessments)
    order=["Opportunity","Background","Source found","Archive only","No evidence","Unavailable","Hold","Excluded"]
    rows.sort(key=lambda r:(order.index(r["state"]),not r["short"],-r["live"],r["name"].casefold()))
    assert len(set(r["id"] for r in rows))==len(rows)
    return data


if __name__=="__main__":
    cli=argparse.ArgumentParser(description=__doc__)
    for arg in ("root", "review", "related", "out"):
        cli.add_argument(arg,type=Path)
    cli.add_argument("--assessments",type=Path,help="Private company review file. See REVIEW.md.")
    args=cli.parse_args()
    data=generate(args.root,args.root/'data/w27-bank',args.review,args.related,args.assessments)
    args.out.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':')))
    print(len(data['rows']),data['stats'],collections.Counter(r['state'] for r in data['rows']))
