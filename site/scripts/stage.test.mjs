import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const run = (src, out) => execFileSync(process.execPath, [join(import.meta.dirname, "stage.mjs"), src, out], { stdio: "pipe" });
function build(files) {
  const dir = mkdtempSync(join(tmpdir(), "site-"));
  for (const f of ["sitemap.xml", ...files]) {
    mkdirSync(join(dir, f, ".."), { recursive: true });
    writeFileSync(join(dir, f), f);
  }
  return dir;
}

test("stores every page as <path>/index.html and leaves 404.html alone", () => {
  const src = build(["index.html", "404.html", "about.html", "blog/es.html", "guide/index.html"]);
  const out = join(src, "../", `${src.split("/").pop()}-staged`);
  run(src, out);
  for (const f of ["index.html", "404.html", "about/index.html", "blog/es/index.html", "guide/index.html"]) assert.ok(existsSync(join(out, f)), f);
  assert.ok(!existsSync(join(out, "about.html")));
});

test("refuses two files for the same page", () => {
  const src = build(["about.html", "about/index.html"]);
  assert.throws(() => run(src, `${src}-staged`));
});
