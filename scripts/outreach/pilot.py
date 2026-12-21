"""Read-only evidence collection from selected public URLs in the legacy engine."""
import argparse
import datetime as dt
import hashlib
import json
import re
import sqlite3
import urllib.parse as url
from concurrent.futures import ThreadPoolExecutor
from html.parser import HTMLParser
from pathlib import Path
import sys


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.depth = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style", "svg", "noscript", "nav", "footer"):
            self.depth += 1

    def handle_endtag(self, tag):
        if tag in ("script", "style", "svg", "noscript", "nav", "footer"):
            self.depth = max(0, self.depth - 1)

    def handle_data(self, data):
        if not self.depth:
            self.parts.append(data)


def snapshot(u, domain, fetch):
    parsed = url.urlsplit(u)
    host = parsed.netloc.lower().removeprefix("www.")
    source = dict(url=u, checked=dt.datetime.now(dt.timezone.utc).isoformat())
    if parsed.scheme != "https" or host != domain or parsed.query or "@" in u:
        return dict(source, issue="Different host or unsafe URL. Resolve company identity.")
    status, final, body = fetch(u)
    if status != 200 or not body:
        return dict(source, issue=f"Public page unavailable ({status})")
    target = url.urlsplit(final)
    if target.scheme != "https" or target.netloc.lower().removeprefix("www.") != domain:
        return dict(source, issue="Redirect outside company domain")
    parser = Text()
    parser.feed(body)
    text = " ".join(" ".join(parser.parts).split())
    if len(text)<150 or re.search("verify you are human|checking your browser|captcha challenge", text, re.I):
        return dict(source, issue="No usable public text")
    return dict(source, url=final, text=text, digest=hashlib.sha256(text.encode()).hexdigest())


def collect(engine, output):
    sys.path.insert(0,str(engine/"engine"))
    from common import fetch
    con = sqlite3.connect((engine/"data/outreach.db").as_uri()+"?mode=ro",uri=True)
    records=[]
    for i,name,domain,evidence,trigger in con.execute("""
        select o.id, o.name, o.domain, s.evidence, s.trigger from organizations o join scores s on s.org_id=o.id
        where s.tier='A' and track='paid' and coalesce(campaign_conflict,'')=''
        and coalesce(excluded_reason,'')='' and coalesce(parent_domain,'') in ('',domain)
        and not exists(select 1 from claims where org_id=o.id)
        and not exists(select 1 from do_not_contact where value=domain or value like '%@'||domain)
        and (nullif(retain_until,'') is null or date(retain_until)>=date('now'))
        and exists(select 1 from pages where org_id=o.id and kind='news')
        and o.domain not in ('fraserlawfirm.com','clarkhill.com','atomicobject.com','huroncapital.com','rockventures.com','chasecreative.com')
        order by s.trigger_date desc, o.id limit 50"""):
        urls=[r[0] for r in con.execute("select url from pages where org_id=? and kind in ('news','home','news2','about') order by kind",(i,))]
        records.append(dict(domain=domain,company=name,legacy=json.loads(evidence or "[]"),trigger=trigger,urls=urls))
    def read(r):
        r["pages"]=[snapshot(u,r["domain"],fetch) for u in r.pop("urls")]
        (output/(r["domain"]+".json")).write_text(json.dumps(r))
    output.mkdir(mode=0o700,parents=True,exist_ok=True)
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(read,records))


if __name__ == "__main__":
    args=argparse.ArgumentParser()
    args.add_argument("engine",type=Path)
    args.add_argument("output",type=Path)
    a=args.parse_args()
    collect(a.engine.resolve(),a.output)
