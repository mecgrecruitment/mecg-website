import fs from 'node:fs/promises';import path from 'node:path';import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';import sharp from 'sharp';
import {root} from '../design-language/tokens.mjs';
const out=path.join(root,'output/mecg-composition-v2');const proof=path.join(root,'docs/design/composition-2026-11-16');
await fs.mkdir(path.join(proof,'marketing'),{recursive:true});
const specs=JSON.parse(await fs.readFile(path.join(out,'compositions.json')));const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage();
 for(const spec of specs){await page.setViewportSize({width:spec.width,height:spec.height});await page.goto(pathToFileURL(path.join(out,spec.id+'.html')).href);await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))});await page.locator('.marketing-artboard').screenshot({path:path.join(out,'png',spec.id+'.png')});console.log('Rendered',spec.id,spec.width,spec.height);}
 for(const width of [1440,390]){await page.setViewportSize({width,height:1000});await page.goto(pathToFileURL(path.join(out,'index.html')).href);await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:path.join(proof,'marketing',`specimen-${width}.png`),fullPage:true});}
 const tiles=[];for(const s of specs)tiles.push(await sharp(path.join(out,'png',s.id+'.png')).resize({width:390}).png().toBuffer());
 for(let i=0;i<specs.length;i++)await sharp(tiles[i]).toFile(path.join(out,'png',specs[i].id+'-feed.png'));
 const gap=24;const widths=tiles.length*390+(tiles.length-1)*gap;await sharp({create:{width:widths,height:488,channels:4,background:'#ffffff'}}).composite(tiles.map((input,i)=>({input,left:i*(390+gap),top:0}))).png().toFile(path.join(out,'marketing-overview.png'));
 console.log('Rendered specimen at desktop/390 and feed-width marketing comparison.');
}finally{await browser.close();}
