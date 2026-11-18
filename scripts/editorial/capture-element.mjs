import sharp from 'sharp';
/** Capture at document origin so sticky navigation cannot cover a lower-page element. */
export async function captureElement({page,locator,file}) {
 await page.evaluate(async()=>{window.scrollTo({top:0,left:0,behavior:'instant'});await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.loading!=='lazy').map(i=>i.decode()))});
 const b=await locator.evaluate(e=>{const r=e.getBoundingClientRect();return {left:r.left+scrollX,top:r.top+scrollY,right:r.right+scrollX,bottom:r.bottom+scrollY}});
 const buffer=await page.screenshot({fullPage:true,animations:'disabled'});
 const left=Math.floor(b.left),top=Math.floor(b.top);
 await sharp(buffer).extract({left,top,width:Math.ceil(b.right)-left,height:Math.ceil(b.bottom)-top}).toFile(file);
}
