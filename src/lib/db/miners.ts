import { createHash, randomBytes, randomUUID } from "crypto";
import type { MinerColumn, MinerSample } from "@/lib/miner/influx";
import { MINER_FIELD_COLUMNS } from "@/lib/miner/influx";
import type { MinerPoint } from "@/lib/miner/stats";
import { ensureInitialized } from "./client";
import { str, num } from "./helpers";

const COLUMNS = Object.values(MINER_FIELD_COLUMNS) as MinerColumn[];

/** Samples older than this are thinned to one per THIN_BUCKET_S. */
const FULL_RESOLUTION_DAYS = 30;
const THIN_BUCKET_S = 600;

export interface Miner {
  id: string;
  name: string;
  createdAt: string;
}

export interface MinerWithLatest extends Miner {
  latest: (MinerSample & { ts: number }) | null;
}

function hashMinerToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function rowToSample(row: Record<string, unknown>): MinerSample {
  const sample: MinerSample = {};
  for (const column of COLUMNS) {
    if (row[column] !== null && row[column] !== undefined) sample[column] = num(row[column]);
  }
  return sample;
}

/** The token is returned once; only its hash is stored. It can only write this miner's samples. */
export async function createMiner(userId: string, name: string): Promise<{ miner: Miner; token: string }> {
  const client = await ensureInitialized();
  const miner = { id: randomUUID(), name, createdAt: new Date().toISOString() };
  const token = `tfm_${randomBytes(24).toString("hex")}`;
  await client.execute({
    sql: "INSERT INTO miners (id, user_id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)",
    args: [miner.id, userId, name, hashMinerToken(token), miner.createdAt],
  });
  return { miner, token };
}

export async function deleteMiner(userId: string, minerId: string): Promise<boolean> {
  const client = await ensureInitialized();
  const [, result] = await client.batch(
    [
      {
        sql: "DELETE FROM miner_samples WHERE miner_id IN (SELECT id FROM miners WHERE id = ? AND user_id = ?)",
        args: [minerId, userId],
      },
      { sql: "DELETE FROM miners WHERE id = ? AND user_id = ?", args: [minerId, userId] },
    ],
    "write",
  );
  return (result.rowsAffected ?? 0) > 0;
}

export async function findMinerIdByToken(token: string): Promise<string | null> {
  if (!token.startsWith("tfm_")) return null;
  const client = await ensureInitialized();
  const result = await client.execute({
    sql: "SELECT id FROM miners WHERE token_hash = ?",
    args: [hashMinerToken(token)],
  });
  return result.rows.length > 0 ? str(result.rows[0].id) : null;
}

export async function userOwnsMiner(userId: string, minerId: string): Promise<boolean> {
  const client = await ensureInitialized();
  const result = await client.execute({
    sql: "SELECT 1 FROM miners WHERE id = ? AND user_id = ?",
    args: [minerId, userId],
  });
  return result.rows.length > 0;
}

export async function insertMinerSample(minerId: string, ts: number, sample: MinerSample): Promise<void> {
  const client = await ensureInitialized();
  await client.execute({
    sql: `INSERT OR REPLACE INTO miner_samples (miner_id, ts, ${COLUMNS.join(", ")})
          VALUES (?, ?, ${COLUMNS.map(() => "?").join(", ")})`,
    args: [minerId, ts, ...COLUMNS.map((c) => sample[c] ?? null)],
  });
}

export async function getLatestMinerSample(minerId: string): Promise<(MinerSample & { ts: number }) | null> {
  const client = await ensureInitialized();
  const result = await client.execute({
    sql: "SELECT * FROM miner_samples WHERE miner_id = ? ORDER BY ts DESC LIMIT 1",
    args: [minerId],
  });
  const row = result.rows[0];
  return row ? { ...rowToSample(row), ts: num(row.ts) } : null;
}

export async function listMiners(userId: string): Promise<MinerWithLatest[]> {
  const client = await ensureInitialized();
  const result = await client.execute({
    sql: "SELECT id, name, created_at FROM miners WHERE user_id = ? ORDER BY created_at",
    args: [userId],
  });
  return Promise.all(
    result.rows.map(async (row) => ({
      id: str(row.id),
      name: str(row.name),
      createdAt: str(row.created_at),
      latest: await getLatestMinerSample(str(row.id)),
    })),
  );
}

export async function getMinerSeries(minerId: string, since: number, bucketSeconds: number): Promise<MinerPoint[]> {
  const client = await ensureInitialized();
  const result = await client.execute({
    // The driver binds numbers as REAL; without the casts this would not be integer division.
    sql: `SELECT (ts / CAST(? AS INTEGER)) * CAST(? AS INTEGER) AS t,
                 AVG(hashrate_ghs) AS hashrate, AVG(power_w) AS power,
                 MAX(temp_c) AS temp, MAX(vr_temp_c) AS vr_temp
          FROM miner_samples
          WHERE miner_id = ? AND ts >= ?
          GROUP BY 1 ORDER BY 1`,
    args: [bucketSeconds, bucketSeconds, minerId, since],
  });
  const orNull = (v: unknown) => (v === null || v === undefined ? null : num(v));
  return result.rows.map((row) => ({
    t: num(row.t),
    hashrateGhs: orNull(row.hashrate),
    powerW: orNull(row.power),
    tempC: orNull(row.temp),
    vrTempC: orNull(row.vr_temp),
  }));
}

/** Keeps the last sample of each 10-minute bucket once samples pass the full-resolution window. */
export async function thinOldMinerSamples(nowSeconds: number): Promise<number> {
  const client = await ensureInitialized();
  const cutoff = Math.floor((nowSeconds - FULL_RESOLUTION_DAYS * 86_400) / THIN_BUCKET_S) * THIN_BUCKET_S;
  const result = await client.execute({
    sql: `DELETE FROM miner_samples
          WHERE ts < ? AND EXISTS (
            SELECT 1 FROM miner_samples newer
            WHERE newer.miner_id = miner_samples.miner_id
              AND newer.ts > miner_samples.ts
              AND newer.ts < (miner_samples.ts / ${THIN_BUCKET_S} + 1) * ${THIN_BUCKET_S}
          )`,
    args: [cutoff],
  });
  return result.rowsAffected ?? 0;
}
