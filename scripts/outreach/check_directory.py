"""Validate a complete export against the research database and per-domain snapshots."""
import json
import sqlite3
import sys
from pathlib import Path
from collections import Counter
from urllib.parse import urlsplit
from hashlib import sha256


def validate(engine, path):
    root=engine/'data/w27-bank'
    sys.path.insert(0,str(engine/'engine'))
    from ingest import norm
    db=sqlite3.connect((engine/'data/outreach.db').as_uri()+'?mode=ro',uri=True)
    data=json.loads(path.read_text())
    rows=data['rows']
    expected=dict(db.execute("select id,domain from organizations where nullif(retain_until,'') is null or date(retain_until)>=date('now')"))
    assert len(expected)==len(rows) and {r['id']:r['domain'] for r in rows}==expected
    assert len({r["domain"] for r in rows})==len(rows)
    assert not any(set(r).intersection({'email','recipient','phone','contact','person','draft','body'}) for r in rows)
    checked=0
    for r in rows:
        d=r['domain']
        assert "/" not in d and r['reason'] and r["name"]
        if r['state']=="Opportunity":
            assert r["reviewed"] and r["date"] and r["idea"] and r["fact"] and r["quote"] and r["url"]
        if not r['audit']:
            assert not r['url']
            continue
        original=root/'snapshots'/(d+'.json')
        pages=json.loads(original.read_text())["pages"] if original.exists() else json.loads((root/'directory/pages'/(d+'.json')).read_text())
        assert len(r['audit'])==len(pages)
        for p,item in zip(pages,r['audit']):
            if p.get('digest'):
                assert sha256(p["text"].encode()).hexdigest()==p['digest']
                assert urlsplit(p['url']).netloc.lower().removeprefix("www.")==d
                checked+=int(bool(item['url']))
        if r['url']:
            assert r['quote'] and any(p['url']==r['url'] and norm(r['quote']) in norm(p.get('text','')) for p in pages), d
    assert checked==data['stats']['usable']
    print("Unique companies",len(rows))
    print("Legacy A/B shortlist",sum(r["short"] for r in rows))
    print("Astra reviews",sum(r["reviewed"] for r in rows))
    print("URL checks",sum(len(r["audit"]) for r in rows))
    print("Snapshot digests verified",checked)
    print("Inline source quotes checked",sum(bool(r["url"]) for r in rows))
    print("Companies with readable page",sum(any(not p['issue'] for p in r['audit']) for r in rows))
    print("Companies with automatic research prompts",sum('question' in r for r in rows))
    print("Results",dict(Counter(r["state"] for r in rows)))
    print("URL limitations",dict(Counter(p["issue"] for r in rows for p in r["audit"] if p["issue"])))
    print("Legacy quote checks",data['stats'])

if __name__=='__main__':
    validate(Path(sys.argv[1]),Path(sys.argv[2]))
