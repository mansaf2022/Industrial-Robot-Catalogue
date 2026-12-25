// CSV (data/) -> validated JSON in public/data/.
// Run:  node scripts/build.mjs
// Fails (exit 1, writes nothing) on schema errors, duplicate ids or missing source_url.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { ROOT, COLUMNS, loadData, coverage, report, withController } from "./validate.mjs";
import { writePages } from "./pages.mjs";
import { formUrl } from "../public/js/ui/feedback.js";

const data = loadData();
console.log(coverage(data.brands, data.robots) + "\n");
report(data);
if (data.errors.length) {
  console.error("\nBuild FAILED: fix the errors above. Nothing was written.");
  process.exit(1);
}

const out = join(ROOT, "public", "data");
mkdirSync(out, { recursive: true });

const robots = data.robots.map((r) => withController(r, data.controllers)).sort((a, b) => a.brand.localeCompare(b.brand) || a.family.localeCompare(b.family) || a.model.localeCompare(b.model, undefined, { numeric: true }));
const builtAt = new Date().toISOString();
const meta = {
  built: builtAt,
  count: robots.length,
  brands: data.brands.length,
  byCategory: Object.fromEntries([...new Set(robots.map((c) => c.category))].map((k) => [k, robots.filter((c) => c.category === k).length])),
  cobots: robots.filter((c) => c.cobot).length,
  verifyCount: robots.filter((c) => c.verify).length,
  columns: COLUMNS,
};

const json = (v) => JSON.stringify(v, null, 1) + "\n";
writeFileSync(join(out, "robots.json"), json(robots));
writeFileSync(join(out, "brands.json"), json(data.brands));
writeFileSync(join(out, "controllers.json"), json(data.controllers));
writeFileSync(join(out, "outside-controllers.json"), json(data.outside));
writeFileSync(join(out, "control-links.json"), json(data.links));
writeFileSync(join(out, "meta.json"), json(meta));

// Site settings for the browser.
const settings = JSON.parse(readFileSync(join(ROOT, "settings.json"), "utf8"));
writeFileSync(join(out, "settings.json"), json(settings));
if (settings.site?.feedback_form && !formUrl(settings.site.feedback_form, { a: {}, requirement: [], robots: [], total: 0 }))
  console.warn("WARN  settings.json feedback_form is ignored: it must be a full docs.google.com/forms pre-filled link with TEST as the answer to fill in.");

// Static robot pages, list page, sitemap, robots, SEO tags.
const pages = writePages({ root: ROOT, robots, brands: data.brands, controllers: data.controllers, outside: data.outside, links: data.links, meta, settings });
pages.warnings.forEach((w) => console.warn("WARN  " + w));
console.log(`Wrote ${pages.pages} static pages (robot/*.html, robots.html, controllers.html)${settings.site?.url ? " + sitemap.xml" : ""}`);

console.log(`\nBuilt ${robots.length} robots from ${data.brands.length} brands -> public/data/ (${builtAt})`);
