import fs from 'node:fs/promises';import path from 'node:path';import {chromium} from 'playwright';import {root} from './tokens.mjs';
const proof=path.join(root,'docs/design/language-2026-11-16');await fs.mkdir(path.join(proof,'focus'),{recursive:true});const results=[];
function rgb(value){return (value.match(/[\d.]+/g)||[]).slice(0,3).map(Number)}
function luminance(value){const c=rgb(value).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 async function measure(locator,name,capture){
  await locator.focus();const detail=await locator.evaluate(el=>{
   let parent=el.parentElement,surface='rgb(255, 255, 255)';
   while(parent){const color=getComputedStyle(parent).backgroundColor;if(color!=='rgba(0, 0, 0, 0)'&&color!=='transparent'){surface=color;break;}parent=parent.parentElement;}
   const s=getComputedStyle(el);return {outline:s.outlineColor,width:parseFloat(s.outlineWidth),style:s.outlineStyle,surface,focusVisible:el.matches(':focus-visible'),role:el.closest('[data-mecg-surface]')?.getAttribute('data-mecg-surface')||'reading',tag:el.tagName,label:el.getAttribute('aria-label')||el.getAttribute('name')||el.textContent?.trim().slice(0,80)};
  });
  detail.contrast=contrast(detail.outline,detail.surface);results.push({name,pass:detail.focusVisible&&detail.width>=2&&detail.style!=='none'&&detail.contrast>=3,detail});
  if(capture){await locator.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await page.screenshot({path:path.join(proof,'focus',capture+'.png')});}
 }
 for(const width of [1440,390]){
  await page.setViewportSize({width,height:1000});
  for(const route of ['home','work','team','join','contact']){
   await page.goto('http://127.0.0.1:3157/'+route,{waitUntil:'load'});await page.evaluate(()=>document.fonts.ready);await page.keyboard.press('Tab');
   const candidates=await page.locator('[data-marketing] a[href],[data-marketing] button,[data-marketing] input,[data-marketing] select,[data-marketing] textarea,[data-marketing] summary').all();
   let i=0;
   for(const element of candidates){
    const relevant=await element.evaluate(el=>{const r=el.getBoundingClientRect(),surface=el.closest('[data-mecg-surface]')?.getAttribute('data-mecg-surface');return r.width>=8&&r.height>=8&&!el.matches(':disabled')&&!el.closest('[aria-hidden=true]')&&['brand','deep','navy'].includes(surface)});
    if(relevant)await measure(element,`${route}/${width} colored focus ${++i}`);
   }
   if(route==='work')await measure(page.locator('section[aria-labelledby=closing-title] .button-primary'),`work/${width} closing CTA focus`,`work-closing-${width}`);
   if(route==='join')await measure(page.locator('.identity-intro .button-primary'),`join/${width} hero CTA focus`,`join-hero-${width}`);
   if(route==='home'){
    await measure(page.locator('.home-question .button-light'),`home/${width} paper-panel focus`,`home-paper-${width}`);
    await measure(page.locator('.conveyor-toolbar button').first(),`home/${width} navy conveyor focus`,`home-conveyor-${width}`);
    await measure(page.locator('footer a').first(),`home/${width} blue footer focus`,`footer-${width}`);
   }
   if(route==='contact')await measure(page.getByLabel('Email',{exact:true}),`contact/${width} light input focus`,`contact-input-${width}`);
  }
  await page.goto('http://127.0.0.1:3159/join',{waitUntil:'load',timeout:60000});await page.evaluate(()=>document.fonts.ready);await page.keyboard.press('Tab');
  const interest=page.locator('#recruitment-updates');await interest.waitFor({state:'visible'});
  const controls=await interest.locator('input,select,button').all();let n=0;
  for(const control of controls)if(await control.isVisible()&&!await control.isDisabled())await measure(control,`join fixture/${width} deep interest control ${++n}`,n===1?`join-interest-${width}`:undefined);
  results.push({name:`join fixture/${width} real conditional form rendered`,pass:n>=5,detail:{controls:n,fixture:'Synthetic DRAFT public_recruitment payload; no writes, no live dates'}});
 }
}finally{await browser.close()}
const report={at:new Date().toISOString(),checks:results.length,passed:results.filter(x=>x.pass).length,failed:results.filter(x=>!x.pass),results};await fs.writeFile(path.join(proof,'focus-checks.json'),JSON.stringify(report,null,2)+'\n');console.log(`${report.passed}/${report.checks} surface focus checks passed`);for(const row of report.failed)console.error(row.name,JSON.stringify(row.detail));if(report.failed.length)process.exitCode=1;
