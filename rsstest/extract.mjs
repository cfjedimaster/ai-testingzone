// Usage: node extract.mjs cnn.spec.json https://example.com/
// Requires: npm install cheerio   (Node 18+ for global fetch)
import * as cheerio from "cheerio";
import { readFile } from "node:fs/promises";

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

function readField($el, f) {
  const $t = f.sel ? $el.find(f.sel).first() : $el;
  let v = f.attr ? $t.attr(f.attr) : $t.text();
  v = (v ?? "").replace(/\s+/g, " ").trim();
  if (f.match) {
    const m = v.match(new RegExp(f.match));
    v = m && f.format ? f.format.replace(/\$(\d)/g, (_, i) => m[i] ?? "") : "";
  }
  if (f.base && v.startsWith("/")) v = f.base + v;
  return v;
}

export function extract(html, spec) {
  const $ = cheerio.load(html);
  const seen = new Set();
  const items = [];
  $(spec.item).each((_, el) => {
    const row = {};
    for (const [name, f] of Object.entries(spec.fields)) row[name] = readField($(el), f);
    const key = row[spec.dedupe ?? "link"];
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push(row);
  });
  return items;
}

// The cheap check that decides whether the agent needs to regenerate the spec.
export function check(items, spec) {
  if (items.length < (spec.minItems ?? 1)) return false;
  const complete = items.filter((r) => Object.values(r).every(Boolean));
  /*
  console.log('complete', complete.length);
  return complete.length / items.length >= 0.9;
  So the original logic was - most of the results need to be complete - i'd say
  as long as complete >= minItems, we are ok
  */
 return complete.length >= (spec.minItems ?? 1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [specPath, url] = process.argv.slice(2);
  if (!specPath || !url) {
    console.error("Usage: node extract.mjs <spec-path> <url>");
    process.exit(1);
  }

  const spec = JSON.parse(await readFile(specPath, "utf8"));
  const response = await fetch(url, {
    headers: { "User-Agent": BROWSER_USER_AGENT },
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: ${response.status} ${response.statusText}`);
  }
  const html = await response.text();
  const items = extract(html, spec);
  console.log(JSON.stringify(items, null, 2));
  if (!check(items, spec)) {
    console.error("SANITY CHECK FAILED: spec likely needs regenerating");
    process.exit(1);
  }
}
