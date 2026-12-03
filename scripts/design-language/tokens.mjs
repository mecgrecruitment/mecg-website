import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
export const tokens=JSON.parse(await fs.readFile(path.join(root,'src/design/mecg-language.json'),'utf8'));
if(tokens.owner!=='MECG')throw new Error('MECG owns this language');
for(const [name,color] of Object.entries(tokens.colors))if(!/^#[0-9a-f]{6}$/.test(color))throw new Error(`Invalid color ${name}`);
for(const value of Object.values(tokens.space))if(!Number.isInteger(value)||value<=0||value%4)throw new Error('Spacing must use positive 4px steps');
const globals=await fs.readFile(path.join(root,'src/app/globals.css'),'utf8');
for(const role of ['ink','blue','orange','orange-ink','paper','muted'])if(!globals.includes(tokens.colors[role]))throw new Error(`Existing brand ${role} drifted`);
const declarations=[];
for(const [name,value] of Object.entries(tokens.colors))declarations.push(`  --mecg-color-${name}: ${value};`);
for(const group of ['space','radius','type','marketing'])for(const [name,value] of Object.entries(tokens[group]))declarations.push(`  --mecg-${group}-${name}: ${value}px;`);
for(const [name,value] of Object.entries(tokens.motion))declarations.push(`  --mecg-motion-${name}: ${value}ms;`);
declarations.push(`  --mecg-content: ${tokens.width.content}px;`,`  --mecg-reading: ${tokens.width.reading};`,`  --mecg-form: ${tokens.width.form};`);
declarations.push('  --mecg-gutter: var(--mecg-space-12);','  --mecg-section: clamp(64px, 6.7vw, 96px);','  --mecg-section-compact: var(--mecg-space-12);','  --mecg-heading: clamp(30px, 3.1vw, 40px);','  --mecg-title: clamp(40px, 4.8vw, 64px);','  --mecg-ease: cubic-bezier(.16, 1, .3, 1);');
for(const [surface,role] of Object.entries(tokens.focus)){
 if(!tokens.colors[role])throw new Error(`Unknown focus color ${role}`);
 declarations.push(`  --mecg-focus-${surface}: var(--mecg-color-${role});`);
}
declarations.push('  --mecg-focus: var(--mecg-focus-reading);');
const surfaces=Object.entries(tokens.surface).map(([name,roles])=>{
 const body=Object.entries(roles).map(([role,color])=>{
  if(!tokens.colors[color])throw new Error(`Unknown surface color ${color}`);
  return `  --mecg-surface-${role}: var(--mecg-color-${color});`;
 }).join('\n');
 return `[data-marketing] [data-mecg-surface="${name}"], .mecg-language [data-mecg-surface="${name}"] {\n${body}\n  --mecg-focus: var(--mecg-focus-${name});\n}`;
}).join('\n');
const css=`/* Generated from src/design/mecg-language.json. Run node scripts/design-language/tokens.mjs.\n * design-owner: MECG; website and marketing share these roles. */\n[data-marketing], .mecg-language {\n${declarations.join('\n')}\n}\n${surfaces}\n@media (max-width: 767px) {\n  [data-marketing], .mecg-language {\n    --mecg-gutter: var(--mecg-space-6);\n    --mecg-section: var(--mecg-space-12);\n    --mecg-section-compact: var(--mecg-space-8);\n  }\n}\n`;
const target=path.join(root,'src/app/language-tokens.css');
if(process.argv.includes('--check')){
 if(await fs.readFile(target,'utf8')!==css)throw new Error('Generated language tokens differ from canonical JSON');
 console.log('Language CSS matches canonical JSON and existing MECG brand.');
}else{await fs.writeFile(target,css);console.log('Generated shared website/marketing tokens.');}
