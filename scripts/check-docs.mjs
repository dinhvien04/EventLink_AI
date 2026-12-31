// Offline. Use the index for exact spelling even on case-insensitive filesystems.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { posix as path } from "node:path";

const names = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  {encoding:"utf8"}).split("\0").filter(Boolean);
const files = new Set(names.filter(file => existsSync(file)));
const paths = new Set([".", ...files]);
for (const name of files) {
  for (let dir = path.dirname(name); dir !== "."; dir = path.dirname(dir)) paths.add(dir);
}
const canonical = new Map([...paths].map(p => [p.toLowerCase(), p]));
const problems = new Set();
const markdown = new Map(), json = new Map();
let links = 0;
const fail = (file, reason) => problems.add(file + " — " + reason);
const read = file => readFileSync(file, "utf8");
const slug = title => title.toLowerCase().trim().replace(/[^\p{L}\p{M}\p{N}_ -]/gu, "").replaceAll(" ", "-");
for (const file of files) {
  if (/\.md$/i.test(file)) {
    const raw = read(file);
    if (!raw.trim()) fail(file, "empty Markdown");
    const body = raw.replace(/^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)\s*$/gm, "")
      .replace(/<!--[\s\S]*?-->/g,"");
    const anchors = new Set();
    for (const [,title] of body.matchAll(/^#{1,6}\s+(.+)$/gm)) {
      const base = slug(title);
      let id = base;
      for (let i=1; anchors.has(id); i++) id = base+"-"+i;
      anchors.add(id);
    }
    for (const [,id] of body.matchAll(/\b(?:id|name)=["']([^"']+)["']/g)) anchors.add(id);
    markdown.set(file,{body,anchors});
  } else if (file.endsWith(".json")) {
    try { json.set(file,JSON.parse(read(file))); }
    catch { fail(file,"invalid JSON"); }
  }
}

function check(file, raw, root=false, image=false) {
  if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(raw)) return;
  links++;
  let name, fragment;
  try {
    const [target,hash] = raw.split("#");
    name = decodeURIComponent(target.split("?")[0]);
    fragment = decodeURIComponent(hash ?? "");
  } catch { return fail(file,"malformed URL "+raw); }
  const dest = name ? path.join(root || name.startsWith("/") ? "." : path.dirname(file),
    name.replace(/^\//,"")).replace(/\/$/,"") : file;
  if (!paths.has(dest) || (image && !files.has(dest))) {
    const match = canonical.get(dest.toLowerCase());
    fail(file,match && match!==dest ? "wrong case "+raw+" → "+match : "missing "+raw);
  } else if (fragment && markdown.has(dest) && !markdown.get(dest).anchors.has(fragment)) {
    fail(file,"missing anchor "+raw);
  }
}
for (const [file,{body}] of markdown) {
  // Match closing brackets so nested linked images check both destinations.
  const prose = body.replace(/`([^`\n]*)`/g, "$1");
  for (const [,url] of prose.matchAll(/(?:\]\(\s*|^\s{0,3}\[[^\]]+\]:\s*)<?([^\s)>]+)/gm)) check(file,url);
  for (const [,url] of prose.matchAll(/!\[[^\]]*\]\(<?([^\s)>]+)/g)) check(file,url,false,true);
  for (const [,attr,urls] of prose.matchAll(/\b(href|src|srcset)=["']([^"']+)["']/gi)) {
    for (const url of urls.split(",")) check(file,url.trim().split(/\s/)[0],false,attr!=="href");
  }
  for (const [,ref] of read(file).matchAll(/(?:^|[\s`"'])(docs\/[\w./-]+\.(?:md|json|csv|jpg|svg|png))(?=$|[\s`"',)])/gm)) check(file,ref,true);
}
function refs(file, value) {
  if (typeof value==="string" && /^docs\//.test(value)) check(file,value,true);
  else if (typeof value==="string" && /^(?:\.\.?\/)?[\w./-]+\.(?:json|csv|md)$/i.test(value)) check(file,value);
  else if (value && typeof value==="object") for (const child of Object.values(value)) refs(file,child);
}
for (const [file,data] of json) {
  if (!file.startsWith("docs/")) continue;
  refs(file,data);
  if (!/\/catalog-batch-\d+\.json$/.test(file)) continue;
  const sources=json.get(path.join(path.dirname(file),"sources.json"));
  if (!sources || !Array.isArray(data?.items)) fail(file,"missing sources.json or items");
  else for (const item of data.items) {
    if (!item?.sourceId || !Object.hasOwn(sources,item.sourceId)) fail(file,"unregistered sourceId");
  }
}
for (const file of files) {
  if (!/^(?:scripts|tests|src|\.github)\/.*\.(?:[cm]?[jt]sx?|ya?ml)$/.test(file)) continue;
  for (const [,ref] of read(file).matchAll(/(?:^|["'`\s])(?:\.\.\/)*(docs\/[\w./*-]+\.(?:json|md|csv|png|jpg|svg))(?=["'`\s]|$)/gm)) {
    if (!ref.includes("*")) check(file,ref,true);
    else {
      if (![...files].some(n => path.matchesGlob(n,ref))) fail(file,"unmatched glob "+ref);
    }
  }
}
// Sprint 7 consumers construct batch paths at runtime. A partial glob can still
// match after a deletion, so verify every dependency of the fixed replay.
const research = "docs/data/research/";
for (const [round, ids] of [["nationwide-research-2026-12-29", [1,2,3]], ["nationwide-research-round2", [4,5,6,7]]]) {
  for (const id of ids) check("scripts/dry-run-catalog.ts",research+round+"/release/catalog-batch-0"+id+".json",true);
}
for (const problem of problems) console.error(problem);
console.log(markdown.size+" Markdown, "+json.size+" JSON, "+links+" references, "+problems.size+" errors");
if (problems.size) process.exitCode=1;
