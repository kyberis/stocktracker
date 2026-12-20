import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { diffPages, INDEXNOW_KEY, pageFile } from "./indexnow.mjs";

const site = "https://trefolio.com";
const page = (body, footer = "a") => `<header class="nav wrap">n</header><main>${body}</main><footer class="footer wrap">${footer}</footer>`;

function dist(pages) {
  const dir = mkdtempSync(join(tmpdir(), "indexnow-"));
  for (const [path, html] of Object.entries(pages)) {
    const file = pageFile(dir, site + path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  }
  writeFileSync(join(dir, "sitemap.xml"), Object.keys(pages).map((p) => `<loc>${site}${p}</loc>`).join("\n"));
  return dir;
}

test("finds added, changed and removed pages", () => {
  const before = dist({ "/": page("home"), "/guide/": page("v1"), "/old": page("x") });
  const after = dist({ "/": page("home"), "/guide/": page("v2"), "/es/press": page("new") });
  assert.deepEqual(diffPages(before, after), { live: [`${site}/guide/`, `${site}/es/press`], removed: [`${site}/old`] });
});

test("ignores a change that is only in the shared footer", () => {
  assert.deepEqual(diffPages(dist({ "/": page("home", "a") }), dist({ "/": page("home", "b") })), { live: [], removed: [] });
});

test("the key has the format IndexNow requires", () => {
  assert.match(INDEXNOW_KEY, /^[a-f0-9]{32}$/);
});
