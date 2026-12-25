// Adds ?v=<fingerprint> to every link to our own css, js and font files, so a browser never combines a
// new page with an old stylesheet or script it still has stored. The deploy workflow runs it on the files
// it is about to publish. Don't run it on public/ in your working copy: those links stay plain in the repository.
//   node scripts/stamp.mjs <folder>
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const RULES = {
  // <link href="../css/app.css">, <script src="js/app.js"> and the imports inside inline scripts
  html: [/((?:href|src)="(?:\.\.?\/)*(?:css|js|fonts)\/[^"?#]+\.(?:css|js|woff2))(?=")/g, /(\bfrom "\.{1,2}\/[^"?]+\.js)(?=")/g],
  js: [/(\bfrom "\.{1,2}\/[^"?]+\.js)(?=")/g],
  css: [/(url\("\.\.\/fonts\/[^"?]+\.woff2)(?=")/g],
};

export function stampText(kind, text, version) {
  return RULES[kind].reduce((out, rule) => out.replace(rule, `$1?v=${version}`), text);
}

export function stamp(root) {
  const files = readdirSync(root, { recursive: true }).map((f) => f.replaceAll("\\", "/")).sort();
  const hash = createHash("sha256");
  for (const f of files.filter((f) => /^(css|js|fonts)\/.+\.(css|js|woff2)$/.test(f))) hash.update(f).update(readFileSync(join(root, f)));
  const version = hash.digest("hex").slice(0, 10);
  let changed = 0;
  for (const f of files) {
    const kind = f.match(/\.(html|js|css)$/)?.[1];
    if (!kind) continue;
    const before = readFileSync(join(root, f), "utf8"), after = stampText(kind, before, version);
    if (after !== before) { writeFileSync(join(root, f), after); changed++; }
  }
  return { version, changed };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = process.argv[2];
  if (!root) { console.error("Usage: node scripts/stamp.mjs <folder>"); process.exit(1); }
  const { version, changed } = stamp(root);
  console.log(`Version ${version} added to the links in ${changed} files.`);
}
