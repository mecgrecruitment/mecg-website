const sharp = require('sharp');
const fs = require('fs');
const path = require('path');
const directory = __dirname;
(async () => {
  const captures = JSON.parse(fs.readFileSync(path.join(directory,'captures.json')));
  for (const capture of captures) {
    const first = await sharp(capture.tiles[0].path).metadata();
    const scale = first.width / capture.width;
    const height = Math.round(capture.height * scale);
    const layers = [];
    for (let i = 0; i < capture.tiles.length; i++) {
      const tile = capture.tiles[i];
      const top = Math.round(tile.y * scale);
      const next = Math.round((capture.tiles[i + 1]?.y ?? capture.height) * scale);
      const metadata = await sharp(tile.path).metadata();
      const slice = Math.min(metadata.height, next - top, height - top);
      if (slice > 0) layers.push({input: await sharp(tile.path).extract({left:0,top:0,width:first.width,height:slice}).toBuffer(),left:0,top});
    }
    await sharp({create:{width:first.width,height,channels:3,background:'white'}}).composite(layers).png().toFile(path.join(directory,`${capture.page}-${capture.width}.png`));
  }
  for (const width of [1440,390]) {
    const layers = [];
    let height = 0;
    for (const [i, page] of ['home','work','team','join','contact'].entries()) {
      const {data,info} = await sharp(path.join(directory,`${page}-${width}.png`)).resize({width:288}).toBuffer({resolveWithObject:true});
      height = Math.max(height, info.height);
      layers.push({input:data,left:i*300,top:0});
    }
    await sharp({create:{width:1500,height,channels:3,background:'#ddd'}}).composite(layers).png().toFile(path.join(directory,`overview-${width}.png`));
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
