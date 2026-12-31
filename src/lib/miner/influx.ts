/**
 * Just enough of the InfluxDB v2 HTTP contract for a NerdAxe / NerdQAxe miner.
 *
 * The firmware (shufps/ESP-Miner-NerdQAxePlus, components/influx/influx.cpp) can
 * only push metrics to InfluxDB. By answering its five calls we receive the data
 * directly, with no InfluxDB server and no custom firmware.
 */

/** Firmware field → `miner_samples` column. Fields not listed are dropped. */
export const MINER_FIELD_COLUMNS = {
  hashing_speed: "hashrate_ghs",
  hashing_speed_1m: "hashrate_1m_ghs",
  temperature: "temp_c",
  temperature2: "vr_temp_c",
  pwr_pin: "power_w",
  pwr_vin: "input_v",
  pwr_iin: "input_a",
  pwr_vout: "core_v",
  fan0_rpm: "fan_rpm",
  fan0_pwm: "fan_pct",
  accepted: "accepted",
  not_accepted: "rejected",
  duplicate_hashes: "duplicates",
  pool_errors: "pool_errors",
  best_difficulty: "session_best_diff",
  total_best_difficulty: "best_diff",
  uptime: "uptime_s",
  total_uptime: "total_uptime_s",
  blocks_found: "blocks_found",
  total_blocks_found: "total_blocks_found",
  last_ping_rtt: "ping_ms",
  recent_ping_loss: "ping_loss",
} as const;

export type MinerField = keyof typeof MINER_FIELD_COLUMNS;
export type MinerColumn = (typeof MINER_FIELD_COLUMNS)[MinerField];
export type MinerSample = Partial<Record<MinerColumn, number>>;

const FIELD_RE = /(?:^|[\s,])([a-z0-9_]+)=(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)i?(?=[\s,]|$)/gi;

/**
 * Reads one line of line protocol as the firmware writes it: a prefix, then
 * `name=value` pairs, no tags and no timestamp. Pairs are matched by name, so a
 * prefix containing spaces (the firmware does not escape it) still works, and
 * `nan` / `inf` readings are skipped. Returns null when nothing is usable.
 */
export function parseMinerLine(body: string): MinerSample | null {
  const line = body.split("\n").find((l) => l.trim() && !l.startsWith("#"));
  if (!line) return null;
  const sample: MinerSample = {};
  for (const [, name, raw] of line.matchAll(FIELD_RE)) {
    if (!Object.hasOwn(MINER_FIELD_COLUMNS, name)) continue;
    const value = Number(raw);
    if (Number.isFinite(value)) sample[MINER_FIELD_COLUMNS[name as MinerField]] = value;
  }
  return Object.keys(sample).length > 0 ? sample : null;
}

/**
 * Reply to the "last values" query the firmware runs once at boot to resume its
 * lifetime counters. It skips the first line, then reads value and field by
 * position (6th and 7th non-empty cells). The header must be present even with
 * no data: the firmware treats an empty body as an error and never starts sending.
 */
export function lastValuesCsv(last: MinerSample | null, now: Date): string {
  const time = now.toISOString();
  const rows = ["total_uptime", "total_best_difficulty", "total_blocks_found"].flatMap((field) => {
    const value = last?.[MINER_FIELD_COLUMNS[field as MinerField]];
    return value === undefined ? [] : [`,_result,0,${time},${time},${time},${value},${field},miner`];
  });
  return [",result,table,_start,_stop,_time,_value,_field,_measurement", ...rows, ""].join("\r\n");
}
