import {captureElement} from './capture-element.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import {chromium} from 'playwright';import {root} from '../design-language/tokens.mjs';
const out=path.join(root,'docs/design/editorial-2026-11-16');const results=[];const check=(name,pass,detail)=>results.push({name,pass,detail});const browser=await chromium.launch();
try{
const page=await browser.newPage({viewport:{width:1440,height:1000}});await page.goto('http://127.0.0.1:3157/home');await page.evaluate(()=>document.fonts.ready);
const scene=page.locator('.question-composition');
check('no duplicate hero sheet remains',await page.locator('.hero-working-sheet').count()===0);
const idle=await scene.locator('img').evaluateAll(es=>es.map(e=>({opacity:getComputedStyle(e).opacity,animation:getComputedStyle(e).animationName})));check('idle is a single static rest pose',idle[0].opacity==='1'&&idle.slice(1).every(e=>e.opacity==='0')&&idle.every(e=>e.animation==='none'),idle);
await scene.hover();const animation=await scene.locator('img').evaluateAll(es=>es.map(e=>({name:getComputedStyle(e).animationName,duration:getComputedStyle(e).animationDuration,count:getComputedStyle(e).animationIterationCount})));check('hover triggers finite half-second four-frame sequence',animation.every(e=>e.name!=='none'&&e.duration==='0.5s'&&e.count==='1'),animation);
await page.evaluate(()=>document.getAnimations().filter(a=>a.animationName?.startsWith('material-')).forEach(a=>{a.pause();a.currentTime=187.5}));
await scene.screenshot({path:path.join(out,'motion-mid-play.png')});
check('mid-play visibly selects material frame one',await scene.locator('.material-frame-1').evaluate(e=>getComputedStyle(e).opacity==='1'));
await page.evaluate(()=>document.getAnimations().filter(a=>a.animationName?.startsWith('material-')).forEach(a=>a.finish()));
await page.waitForTimeout(50);check('hover settles to rest without looping',await scene.locator('img').evaluateAll(es=>getComputedStyle(es[0]).opacity==='1'&&es.slice(1).every(e=>getComputedStyle(e).opacity==='0')));
await page.mouse.move(0,0);await scene.focus();check('keyboard focus triggers same sequence',await scene.locator('img').first().evaluate(e=>getComputedStyle(e).animationName==='material-rest'));
for(const name of ['Strategy','Operations & Management','Data Analytics','Product Development','Marketing']){
 const button=page.getByRole('button',{name:new RegExp(name.replace('&','\\&'))});await button.focus();await page.keyboard.press('Enter');
 const region=page.getByRole('region',{name:'Project approach'});check(name+' keyboard selects one region',await button.getAttribute('aria-pressed')==='true'&&await region.count()===1);
 const link=region.getByRole('link',{name:'Discuss this question'});const question=await region.locator('h3').textContent();check(name+' link name includes action and question',await region.getByRole('link',{name:'Discuss this question '+question,exact:true}).count()===1);check(name+' whole sheet has specific contact destination',(await link.getAttribute('href')).includes(encodeURIComponent(name+' project inquiry')));
}
for(const width of [1440,390,320]){
 await page.setViewportSize({width,height:1000});await page.goto('http://127.0.0.1:3157/home');
 const geometry=await page.evaluate(()=>({title:parseFloat(getComputedStyle(document.querySelector('h1')).fontSize),rows:[...document.querySelectorAll('.service-selectors>button')].map(e=>e.getBoundingClientRect().height),proof:document.querySelector('.home-facts').getBoundingClientRect().top,explorer:document.querySelector('.home-questions').getBoundingClientRect().top,overflow:document.documentElement.scrollWidth>innerWidth}));
 check('layout '+width+' title and independent rows',geometry.title<=64&&!geometry.overflow,geometry);
 check('layout '+width+' proof before explorer',geometry.proof<geometry.explorer,geometry);
 for(const name of ['Strategy','Operations & Management','Data Analytics','Product Development','Marketing']){await page.getByRole('button',{name,exact:true}).click();if(width!==1440){await page.waitForTimeout(250);await page.evaluate(async()=>{await Promise.all([...document.querySelectorAll('.home-explorer img')].map(i=>i.decode()))});await captureElement({page,locator:page.locator('.home-explorer'),file:path.join(out,'screens',`service-${name.split(' ')[0]}-${width}.png`)});}}
}
await page.setViewportSize({width:1440,height:1000});await page.goto('http://127.0.0.1:3157/home');
await page.emulateMedia({reducedMotion:'reduce'});await scene.hover();check('reduced motion is static',await scene.locator('img').evaluateAll(es=>es.every(e=>getComputedStyle(e).animationName==='none')));
const touch=await browser.newContext({hasTouch:true,isMobile:true,viewport:{width:390,height:844}});const phone=await touch.newPage();await phone.goto('http://127.0.0.1:3157/home');await phone.locator('.question-composition').focus();check('touch layout is static even when focused',await phone.locator('.question-composition img').evaluateAll(es=>es.every(e=>getComputedStyle(e).animationName==='none')));await touch.close();
}finally{await browser.close()}
await fs.writeFile(path.join(out,'interaction-checks.json'),JSON.stringify({results,passed:results.filter(x=>x.pass).length,failed:results.filter(x=>!x.pass)},null,2));console.log(results);if(results.some(x=>!x.pass))process.exitCode=1;
