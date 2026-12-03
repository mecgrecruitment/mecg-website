import {spawnSync} from 'node:child_process';import fs from 'node:fs/promises';import path from 'node:path';import {root} from './tokens.mjs';
const commands=[
 ['node',['scripts/design-language/tokens.mjs','--check']],
 ['node',['scripts/design-tokens.mjs']],
 ['node',['node_modules/eslint/bin/eslint.js','src/components/brand-artwork.tsx','src/components/public-arrow.tsx','src/components/home-project-explorer.tsx','src/components/page-handoff.tsx','src/components/marketing-section.tsx','src/components/page-intro.tsx','src/components/site-footer.tsx','src/components/logo-conveyor.tsx','src/app/(marketing)/layout.tsx','src/app/(marketing)/home/page.tsx','src/app/(marketing)/work/page.tsx','src/app/(marketing)/contact/page.tsx','src/app/(marketing)/contact/contact-form.tsx','scripts/design-language/*.mjs']],
 ['node',['--experimental-test-module-mocks','--import','./scripts/esm-loader.mjs','--test','src/app/member/resources/resources.test.ts']]
];
const receipts=commands.map(([command,args])=>{const r=spawnSync(command,args,{cwd:root,encoding:'utf8'});return {command:[command,...args],exitCode:r.status,stdout:r.stdout,stderr:r.stderr};});
const text=JSON.stringify({at:new Date().toISOString(),receipts},null,2)+'\n';await fs.writeFile(path.join(root,'docs/design/language-2026-11-16/lint.log'),text);console.log(receipts.map(r=>`${r.exitCode}: ${r.command.join(' ')}`).join('\n'));if(receipts.some(r=>r.exitCode!==0))process.exitCode=1;
