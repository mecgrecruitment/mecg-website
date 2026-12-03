"""Rebuild the three local editorial campaign originals; no publication."""
from pathlib import Path
import json,re
root=Path(__file__).resolve().parents[2]
out=root/'output/mecg-editorial-v3'
seo=(root/'src/lib/seo.ts').read_text()
host=re.search(r'SITE_URL = "https://([^"]+)"',seo).group(1)
arrow='<svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>'
specs=[dict(id='recruitment',width=1080,height=1080,title='Bring your<br>perspective.',copy='Open to University of Michigan students in every major. No previous consulting experience required.',action='See how to join',path='join'),dict(id='project-question',width=1080,height=1350,title='Where should<br>we grow next?',copy='Explore customers, competitors and positioning to compare possible directions for the business.',action='Discuss a project',path='contact'),dict(id='engagement',width=1200,height=630,title='Pro bono<br>consulting.',copy='One academic semester.',action='Explore client services',path='work')]
for s in specs:
    white=s['id']=='engagement'
    head='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MECG '+s['id']+'</title><link rel="stylesheet" href="language-tokens.css"><link rel="stylesheet" href="language.css"><link rel="stylesheet" href="campaign.css"></head><body class="mecg-language">'
    logo='<img class="brand-logo" src="logos/mecg-'+('white' if white else 'color')+'.svg" width="250" height="76" alt="MECG Consulting">'
    body='<div class="campaign-body"><div class="campaign-description"><p>'+s['copy']+'</p>'
    if s['id']=='project-question':body+='<p class="disclosure">Example question, not a past client result.</p>'
    body+='</div>'
    if s['id']=='recruitment':body+='<img class="campaign-photo" src="photography/chapter-chicago.jpeg" alt="MECG members together by the Chicago River"><img class="marketing-object" src="art/join-crop.svg" width="800" height="680" alt="">'
    if s['id']=='project-question':body+='<img class="marketing-object" src="art/strategy-crop.svg" width="800" height="680" alt="">'
    body+='</div>'
    if white:body+='<div class="campaign-document"><p class="document-label">Illustrative handoff</p><p class="document-title">A recommendation<br>you can act on.</p><p class="document-support">Decision brief. Supporting files. Implementation plan.</p></div>'
    footer='<footer><div><strong>'+s['action']+'</strong><span>'+host+'/'+s['path']+'</span></div>'+arrow+'</footer>'
    html=head+f'<main class="marketing-artboard {s["id"]}" style="--art-width:{s["width"]}px;--art-height:{s["height"]}px" aria-label="MECG {s["id"]} composition">'+logo+'<div class="marketing-copy"><h1>'+s['title']+'</h1></div>'+body+footer+'</main></body></html>'
    (out/(s['id']+'.html')).write_text(html)
    s.update(destinationSource='src/lib/seo.ts:SITE_URL',url=host+'/'+s['path'],copySource='Existing Join eligibility, Strategy approach and Work offer/deliverables')
(out/'compositions.json').write_text(json.dumps(specs,indent=2)+'\n')
