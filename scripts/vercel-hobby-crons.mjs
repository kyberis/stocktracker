#!/usr/bin/env node
// For self-hosters on Vercel's free (Hobby) plan, which rejects cron jobs that
// run more than once a day ("Hobby accounts are limited to daily cron jobs").
// Rewrites every sub-daily schedule in vercel.json to run once a day, keeping
// fixed minutes/hours and day-of-month/week fields. Daily-or-slower jobs are
// left untouched. Run from the repo root: `node scripts/vercel-hobby-crons.mjs`.
// Pass --dry-run to print the changes without writing.
import { readFileSync, writeFileSync } from "node:fs";

const FILE = new URL("../vercel.json", import.meta.url);
const dryRun = process.argv.includes("--dry-run");
const config = JSON.parse(readFileSync(FILE, "utf8"));
const isPlainNumber = (field) => /^\d+$/.test(field);

let changed = 0;
(config.crons ?? []).forEach((cron, index) => {
  const [minute, hour, ...rest] = cron.schedule.trim().split(/\s+/);
  if (isPlainNumber(minute) && isPlainNumber(hour)) return; // already at most once a day
  // Spread rewritten jobs across the night so they don't all start together.
  const newMinute = isPlainNumber(minute) ? minute : String((index * 7) % 60);
  const newHour = isPlainNumber(hour) ? hour : String(2 + (index % 5));
  const schedule = [newMinute, newHour, ...rest].join(" ");
  console.log(`${cron.path}: "${cron.schedule}" → "${schedule}"`);
  cron.schedule = schedule;
  changed += 1;
});

if (!changed) {
  console.log("All crons already run at most once a day. Nothing to change.");
} else if (dryRun) {
  console.log(`\n${changed} cron(s) would change (dry run, vercel.json not written).`);
} else {
  writeFileSync(FILE, JSON.stringify(config, null, 2) + "\n");
  console.log(`\nUpdated ${changed} cron(s) in vercel.json. Commit and push to redeploy.`);
}
