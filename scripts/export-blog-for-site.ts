/**
 * Export the blog articles (src/lib/blog-posts*.ts) to site/data/blog.json so the
 * static trefolio.com site keeps serving them at their original URLs.
 *
 *   npx tsx scripts/export-blog-for-site.ts
 *
 * The site is built on Vercel from site/ only, so it reads the committed JSON,
 * never the TypeScript sources. Re-run after editing an article.
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { getAllPosts, getPostsByLang } from "../src/lib/blog";
import "../src/lib/blog-posts";
import "../src/lib/blog-posts-es";
import "../src/lib/blog-posts-fr";
import "../src/lib/blog-posts-de";
import "../src/lib/blog-posts-it";
import "../src/lib/blog-posts-pt";
import "../src/lib/blog-posts-nl";
import "../src/lib/blog-posts-pl";
import "../src/lib/blog-posts-sv";
import "../src/lib/blog-posts-da";
import "../src/lib/blog-posts-fi";

const LANGS = ["es", "fr", "de", "it", "pt", "nl", "pl", "sv", "da", "fi"];

// The hosted app (sign-up, screenshots under /screenshots) is gone; point to what exists now.
function rewrite(html: string): string {
  return html
    .replace(/https:\/\/trefolio\.com\/signup/g, "/guide/")
    .replace(/(["'])\/(signup|login|demo)\1/g, '$1/guide/$1')
    .replace(/\/screenshots\/(dashboard-overview|device-t4s3)\.png/g, "/assets/blog/$1.png");
}

const posts = [...getAllPosts().map((p) => ({ ...p, lang: "en" })), ...LANGS.flatMap((l) => getPostsByLang(l))].map((p) => ({
  slug: p.slug,
  lang: p.lang ?? "en",
  title: p.title,
  description: p.description,
  date: p.date,
  readingTime: p.readingTime,
  keywords: p.keywords,
  image: p.image ? rewrite(p.image) : undefined,
  alternates: p.alternates,
  content: rewrite(p.content),
}));

const out = join(process.cwd(), "site", "data", "blog.json");
writeFileSync(out, JSON.stringify({ posts }, null, 1) + "\n");
console.log(`Wrote ${posts.length} posts to ${out}`);
