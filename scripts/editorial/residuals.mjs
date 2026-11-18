import {captureElement} from './capture-element.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import {pathToFileURL} from 'node:url';import {chromium} from 'playwright';import {root} from '../design-language/tokens.mjs';
const out=path.join(root,'docs/design/editorial-2026-11-16'),results=[];const check=(name,pass,detail)=>results.push({name,pass,detail});const browser=await chromium.launch();
try{const page=await browser.newPage();
for(const width of [1440,1024,768,390,320]){
 await page.setViewportSize({width,height:1000});await page.goto('http://127.0.0.1:3157/home');await page.evaluate(()=>document.fonts.ready);
 check(`headline spacing ${width}`,(await page.locator('h1').innerText()).replace(/\s+/g,' ').trim()==='Pro bono consulting, from Michigan.');
 for(const name of ['Strategy','Operations & Management','Data Analytics','Product Development','Marketing']){
  await page.getByRole('button',{name,exact:true}).click();
  const bounds=await page.locator('.service-selectors>button').evaluateAll(es=>es.map(e=>{const b=e.getBoundingClientRect();return {name:e.textContent,top:b.top,bottom:b.bottom,text:[...e.querySelectorAll('.home-topic-title,.home-topic-question')].filter(t=>getComputedStyle(t).display!=='none').map(t=>{const r=document.createRange();r.selectNodeContents(t);return [...r.getClientRects()].map(v=>({top:v.top,bottom:v.bottom,left:v.left,right:v.right}))}).flat(),left:b.left,right:b.right}}));
  check(`contained selectors ${width} ${name}`,bounds.every(b=>b.text.every(t=>t.top>=b.top-1&&t.bottom<=b.bottom+1&&t.left>=b.left-1&&t.right<=b.right+1)),bounds);
 }
 if(width===320){await page.addStyleTag({content:'.service-selectors button{letter-spacing:.12em;word-spacing:.16em;line-height:1.5!important}'});const contained=await page.locator('.service-selectors>button').evaluateAll(es=>es.every(e=>e.scrollHeight<=e.clientHeight+1));check('320 text-spacing rows accommodate content',contained);}
 await page.goto('http://127.0.0.1:3157/work');await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.loading!=='lazy').map(i=>i.decode()))});
 const headings=await page.locator('.process-steps h3').evaluateAll(es=>es.map(e=>e.getBoundingClientRect().top));
 if(width>=1024)check(`four Work headings aligned ${width}`,Math.max(...headings)-Math.min(...headings)<2,headings);
 else if(width>=640)check(`paired Work headings aligned ${width}`,Math.abs(headings[0]-headings[1])<2&&Math.abs(headings[2]-headings[3])<2,headings);
 check(`Work handoff loaded ${width}`,await page.locator('.handoff-step-art').evaluate(i=>i.complete&&i.naturalWidth>0));
 await captureElement({page,locator:page.locator('.process-steps'),file:path.join(out,'screens',`work-steps-${width}.png`)});
}
await page.goto(pathToFileURL(path.join(root,'output/mecg-editorial-v3/project-question.html')).href);const sizes=await page.evaluate(()=>({body:getComputedStyle(document.querySelector('.campaign-description>p')).fontSize,disclosure:getComputedStyle(document.querySelector('.disclosure')).fontSize}));check('disclosure equals body size',sizes.body===sizes.disclosure,sizes);
}finally{await browser.close()}
const report={results,passed:results.filter(x=>x.pass).length,failed:results.filter(x=>!x.pass)};await fs.writeFile(path.join(out,'residual-checks.json'),JSON.stringify(report,null,2));console.log(report.passed+'/'+results.length);if(report.failed.length){console.log(report.failed);process.exitCode=1}
