// Usage: node scripts/stage.mjs <dist> <out>. Copies the build, storing "about.html" as "about/index.html" so one rule serves every page.
import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync } from "node:fs"; import { join } from "node:path";
const [src, out] = process.argv.slice(2);
if (!existsSync(join(src, "sitemap.xml"))) throw new Error(`${src} is not a site build`);
if (existsSync(out)) { if (!existsSync(join(out, "sitemap.xml"))) throw new Error(`${out} is not a staged site`); rmSync(out, { recursive: true }); }
cpSync(src, out, { recursive: true });
for (const e of readdirSync(out, { recursive: true, withFileTypes: true })) {
  if (!e.isFile() || !e.name.endsWith(".html") || ["index.html", "404.html"].includes(e.name)) continue;
  const dir = join(e.parentPath, e.name.slice(0, -5)), to = join(dir, "index.html");
  if (existsSync(to)) throw new Error(`Two pages for ${dir}`);
  mkdirSync(dir, { recursive: true }); renameSync(join(e.parentPath, e.name), to);
}
console.log("staged", out);
