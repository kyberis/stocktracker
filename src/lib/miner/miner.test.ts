import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { createClient, type Client } from "@libsql/client";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runMigrations } from "@/lib/db/migrations";
import * as db from "@/lib/db/miners";
import { lastValuesCsv, parseMinerLine } from "./influx";
import { fillMinerGaps, formatDifficulty, summarizeMinerPoints } from "./stats";

const state = vi.hoisted(() => ({ client: null as unknown }));
vi.mock("@/lib/db/client", () => ({ ensureInitialized: async () => state.client }));

// Same format string as the firmware's Influx::write.
const LINE =
  "nerdaxe temperature=58.250000,temperature2=61.000000,hashing_speed=1203.500000,hashing_speed_1m=1190.000000," +
  "invalid_shares=0,valid_shares=0,uptime=3600,best_difficulty=1234567.000000,total_best_difficulty=3457000000.000000," +
  "pool_errors=0,accepted=42,not_accepted=1,total_uptime=7200,blocks_found=0,pwr_vin=5.100000,pwr_iin=3.500000," +
  "pwr_pin=17.900000,pwr_vout=1.150000,pwr_iout=0.000000,pwr_pout=0.000000,total_blocks_found=0,duplicate_hashes=2," +
  "last_ping_rtt=23.40,recent_ping_loss=0.00,fan0_pwm=45.000000,fan0_rpm=4200.000000,fan1_pwm=0.000000,fan1_rpm=0.000000";

describe("parseMinerLine", () => {
  it("maps firmware fields to columns", () => {
    expect(parseMinerLine(LINE)).toMatchObject({
      temp_c: 58.25, hashrate_ghs: 1203.5, power_w: 17.9, accepted: 42, rejected: 1,
      best_diff: 3457000000, total_uptime_s: 7200, fan_pct: 45, duplicates: 2,
    });
  });

  it("skips nan readings and tolerates spaces in the prefix", () => {
    expect(parseMinerLine("my miner temperature=nan,pwr_pin=18.0,hashing_speed=inf")).toEqual({ power_w: 18 });
  });

  it("rejects bodies with no known field", () => {
    expect(parseMinerLine("")).toBeNull();
    expect(parseMinerLine("cpu load=1,constructor=2")).toBeNull();
  });
});

describe("lastValuesCsv", () => {
  /** What the firmware does: skip line one, strtok on commas, value 6th and field 7th. */
  const firmwareRead = (csv: string) =>
    csv.split(/[\r\n]+/).filter(Boolean).slice(1).map((l) => l.split(",").filter(Boolean)).map((c) => [c[6], Number(c[5])]);

  it("is readable by the firmware", () => {
    const csv = lastValuesCsv({ total_uptime_s: 7200, best_diff: 3457000000, total_blocks_found: 0 }, new Date());
    expect(firmwareRead(csv)).toEqual([["total_uptime", 7200], ["total_best_difficulty", 3457000000], ["total_blocks_found", 0]]);
  });

  it("is never empty, or the firmware would not start sending", () => {
    const csv = lastValuesCsv(null, new Date());
    expect(csv.length).toBeGreaterThan(0);
    expect(firmwareRead(csv)).toEqual([]);
  });
});

describe("stats", () => {
  const point = (t: number, hashrateGhs: number, powerW: number) => ({ t, hashrateGhs, powerW, tempC: 60, vrTempC: null });

  it("computes efficiency and energy from buckets with data", () => {
    const s = summarizeMinerPoints([point(0, 1000, 18), point(3600, 1000, 18)], 3600);
    expect(s.efficiencyJTh).toBeCloseTo(18);
    expect(s.energyKwh).toBeCloseTo(0.036);
  });

  it("breaks the line where samples are missing", () => {
    expect(fillMinerGaps([point(0, 1, 1), point(60, 1, 1), point(300, 1, 1)], 60).map((p) => [p.t, p.hashrateGhs])).toEqual([
      [0, 1], [60, 1], [120, null], [300, 1],
    ]);
  });

  it("formats difficulty", () => {
    expect(formatDifficulty(3457000000)).toBe("3.46G");
    expect(formatDifficulty(512)).toBe("512");
    expect(formatDifficulty(undefined)).toBe("—");
  });
});

describe("storage", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "miners-"));
  let client: Client;

  beforeAll(async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    client = createClient({ url: `file:${path.join(dir, "t.db")}` });
    state.client = client;
    await runMigrations(client);
    for (const id of ["u1", "u2"]) {
      await client.execute({ sql: "INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, 'x', 'user')", args: [id, id] });
    }
  }, 60_000);

  afterAll(() => {
    client.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("authenticates by token and never stores it", async () => {
    const { miner, token } = await db.createMiner("u1", "Gamma");
    expect(await db.findMinerIdByToken(token)).toBe(miner.id);
    expect(await db.findMinerIdByToken("tfm_wrong")).toBeNull();
    expect(JSON.stringify((await client.execute("SELECT * FROM miners")).rows)).not.toContain(token);
  });

  it("only lets the owner see or delete a miner", async () => {
    const { miner } = await db.createMiner("u1", "Mine");
    await db.insertMinerSample(miner.id, 100, { power_w: 18 });
    expect(await db.userOwnsMiner("u2", miner.id)).toBe(false);
    expect(await db.deleteMiner("u2", miner.id)).toBe(false);
    expect(await db.getLatestMinerSample(miner.id)).toEqual({ ts: 100, power_w: 18 });
    expect(await db.deleteMiner("u1", miner.id)).toBe(true);
    expect(await db.getLatestMinerSample(miner.id)).toBeNull();
  });

  it("averages samples into buckets", async () => {
    const { miner } = await db.createMiner("u1", "Series");
    for (const [ts, h] of [[600, 1000], [615, 1200], [660, 900]]) {
      await db.insertMinerSample(miner.id, ts, { hashrate_ghs: h, temp_c: h / 20 });
    }
    expect(await db.getMinerSeries(miner.id, 600, 60)).toEqual([
      { t: 600, hashrateGhs: 1100, powerW: null, tempC: 60, vrTempC: null },
      { t: 660, hashrateGhs: 900, powerW: null, tempC: 45, vrTempC: null },
    ]);
  });

  it("thins only samples older than 30 days, keeping the last of each 10 minutes", async () => {
    const { miner } = await db.createMiner("u1", "Old");
    const now = 100 * 86_400;
    const old = now - 40 * 86_400;
    const kept = [old + 45, old + 600, now - 30, now - 15];
    for (const ts of [old, old + 15, ...kept]) await db.insertMinerSample(miner.id, ts, { power_w: 18 });
    await db.thinOldMinerSamples(now);
    const rows = await client.execute({ sql: "SELECT ts FROM miner_samples WHERE miner_id = ? ORDER BY ts", args: [miner.id] });
    expect(rows.rows.map((r) => Number(r.ts))).toEqual(kept);
  });
});
