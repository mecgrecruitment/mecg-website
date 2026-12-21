// Optional private copy. Build from the directory component, without Next,
// provider credentials, a network connection or a public asset directory.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, realpathSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { gzipSync } from "node:zlib";

const [input, output] = process.argv.slice(2);
if (!input || !output || !output.endsWith(".html"))
  throw Error("Specify the private research JSON and a new private HTML file.");
const site = realpathSync(".");
const destination = realpathSync(dirname(resolve(output)));
if (destination === site || destination.startsWith(site + sep))
  throw Error("Save the private report outside the website checkout.");
const contents = readFileSync(input);
const data = JSON.parse(contents);
if (!data.rows?.length || !data.stats || !data.date)
  throw Error("Expected the validated research snapshot.");
const payload = gzipSync(contents).toString("base64");
const js = execFileSync(
  "esbuild",
  [
    "--bundle",
    "--minify",
    "--jsx=automatic",
    "--loader=tsx",
    "--platform=browser",
    '--define:process.env.NODE_ENV="production"',
  ],
  {
    encoding: "utf8",
    input: `
import {createRoot} from "react-dom/client";
import Directory from "./src/app/admin/consulting/research/directory";
const root = document.getElementById("report");
const encoded = root.dataset.snapshot;
root.removeAttribute("data-snapshot");
const match = /^#company-([1-9][0-9]{0,9})$/.exec(location.hash);
createRoot(root).render(<Directory encoded={encoded} start="Goals" initialCompany={match ? Number(match[1]) : undefined}/>);
`,
  },
).replace(/<\/script/gi, "<\\/script");
const hash = createHash("sha256").update(js).digest("base64");
const css = readFileSync(
  "src/app/admin/consulting/research/research.css",
  "utf8",
);
const theme = ["globals", "workspace"]
  .map((file) => readFileSync("src/app/" + file + ".css", "utf8"))
  .join("\n");
const tokens = [
  "--foreground",
  "--background",
  "--paper",
  "--color-mecg-navy",
  "--color-mecg-blue",
  "--color-mecg-orange",
  "--color-mecg-orange-ink",
  "--color-muted",
  "--color-line",
  "--color-line-strong",
  "--workspace-control-border",
  "--workspace-data-text",
  "--text-sm",
  "--text-base",
].map((name) => {
  const line = theme.split("\n").find((s) => s.trim().startsWith(name + ":"));
  if (!line) throw Error("Missing design token " + name);
  return line.trim();
});
const fonts = ["public-sans", "schibsted-grotesk"]
  .map(
    (name) =>
      `@font-face{font-family:${name};font-weight:100 900;src:url(data:font/woff2;base64,${readFileSync("src/app/fonts/" + name + "-latin-variable.woff2").toString("base64")}) format("woff2")}`,
  )
  .join("\n");
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; form-action 'none'; connect-src 'none'">
<title>Company research · MECG private copy</title>
<style>
${fonts}
:root{${tokens.join("\n")} --font-ui:public-sans,Arial,sans-serif;--font-display:schibsted-grotesk,Arial,sans-serif}
*{box-sizing:border-box;margin:0}
body{font:1rem/1.5 var(--font-ui);color:var(--foreground)}
main{max-width:69rem;padding:32px;margin:auto}
header{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:24px}
header p{color:var(--color-muted)}
h1{font:800 2.25rem/1.15 var(--font-display);letter-spacing:-0.03em}
@media(max-width:44rem){main{padding:20px 16px}h1{font-size:2rem}}
${css}
</style></head><body><main><header><h1>Company research</h1><p>MECG board · Winter 2027 · Private copy</p></header>
<div id="report" data-snapshot="${payload}">Opening research…</div></main><script>${js}</script></body></html>`;
writeFileSync(output, html, { flag: "wx", mode: 0o600 });
console.log("Private offline copy created for", data.rows.length, "companies.");
