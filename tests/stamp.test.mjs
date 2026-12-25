import test from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stamp } from "../scripts/stamp.mjs";

test("publishing puts one version on every link to our own css, js and font files", () => {
  const dir = mkdtempSync(join(tmpdir(), "stamp-"));
  try {
    cpSync("public", dir, { recursive: true, filter: (p) => !/[\\/]data([\\/]|$)/.test(p) });
    const { version } = stamp(dir);
    const plain = [];
    for (const f of readdirSync(dir, { recursive: true }).filter((f) => /\.(html|js|css)$/.test(f))) {
      const text = readFileSync(join(dir, f), "utf8").replace(/<!--[\s\S]*?-->/g, "");
      // Any quoted relative path to one of these files, however it is written, must carry the version.
      for (const [, path, query] of text.matchAll(/["'(]((?:\.{0,2}\/)*(?:[\w-]+\/)*[\w-]+\.(?:css|js|woff2))(\?[^"')]*)?["')]/g)) {
        if (query !== `?v=${version}`) plain.push(`${f}: ${path}${query ?? ""}`);
      }
    }
    assert.deepEqual(plain, []);
    assert.match(readFileSync(join(dir, "index.html"), "utf8"), new RegExp(`css/app\\.css\\?v=${version}"`));
    assert.equal(stamp(dir).changed, 0, "a second run changes nothing");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
