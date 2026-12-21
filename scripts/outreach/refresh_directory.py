"""Refresh first-party public pages for the legacy A/B shortlist, with per-host serialization."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json, re, sqlite3, sys
from pilot import snapshot

def main(engine, destination, remaining=False):
    sys.path.insert(0,str(engine/"engine"))
    from common import fetch
    db=sqlite3.connect((engine/"data/outreach.db").as_uri()+"?mode=ro",uri=True)
    targets={}
    for domain, link,kind,tier in db.execute("""select o.domain,p.url,p.kind,tier from organizations o join pages p on p.org_id=o.id
    left join scores s on s.org_id=o.id where (tier in ('A','B','C') or tier is null) and track='paid' and coalesce(campaign_conflict,'')=''
    and coalesce(excluded_reason,'')='' and coalesce(parent_domain,'') in ('',domain)
    and not exists(select 1 from claims where org_id=o.id)
    and not exists(select 1 from do_not_contact where value=domain or value like '%@'||domain)
    and (nullif(retain_until,'') is null or date(retain_until)>=date('now'))
    and domain not in ('fraserlawfirm.com','clarkhill.com','atomicobject.com','huroncapital.com','rockventures.com','chasecreative.com')
    and kind in ('news','home','about','news2','careers','yc') order by case when tier in ('A','B') then 0 else 1 end,o.id,case when kind='home' then 0 else 1 end,kind"""):
        if not re.fullmatch(r'(?:[a-z0-9-]+\.)+[a-z]{2,63}',domain):continue
        if remaining != (kind=="yc" or tier not in ("A","B")): continue
        if kind=="yc":
            if domain in {"linkedin.com","facebook.com","instagram.com","x.com","twitter.com","youtube.com","github.com","ycombinator.com","apollo.io"}:continue
            link="https://"+domain+"/"
        if '/' not in domain and not (destination.parent.parent/'snapshots'/(domain+'.json')).exists():
            targets.setdefault(domain,[]).append(link)
    def process(entry):
        domain, links=entry
        path=destination/(domain+'.json')
        if path.exists():return
        pages=[]
        for link in (links[:1] if remaining else links):
            try:
                pages.append(snapshot(link,domain,lambda u:fetch(u,timeout=6)))
            except Exception as exc:
                pages.append(dict(url=link,issue=type(exc).__name__))
        tmp=path.with_suffix(".partial")
        tmp.write_text(json.dumps(pages))
        tmp.replace(path)
    with ThreadPoolExecutor(40 if remaining else 12) as pool:
        list(pool.map(process,targets.items()))
    print(len(targets))

if __name__=='__main__':
    main(Path(sys.argv[1]).resolve(),Path(sys.argv[2]).resolve(), "--remaining" in sys.argv)
