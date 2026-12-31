export const MINER_RANGES = {
  "1h": { seconds: 3600, bucket: 60 },
  "24h": { seconds: 86_400, bucket: 300 },
  "7d": { seconds: 7 * 86_400, bucket: 1800 },
  "30d": { seconds: 30 * 86_400, bucket: 7200 },
  "1y": { seconds: 365 * 86_400, bucket: 86_400 },
} as const;

export type MinerRange = keyof typeof MINER_RANGES;

/** The miner reports every 15 s; after this long without data it counts as offline. */
export const MINER_OFFLINE_AFTER_S = 90;

export interface MinerPoint {
  /** Bucket start, epoch seconds. */
  t: number;
  hashrateGhs: number | null;
  powerW: number | null;
  tempC: number | null;
  vrTempC: number | null;
}

export interface MinerSummary {
  avgHashrateGhs: number | null;
  avgPowerW: number | null;
  maxTempC: number | null;
  /** Joules per terahash: watts / (TH/s). Lower is better. */
  efficiencyJTh: number | null;
  /** Estimated from buckets that have data, so time offline is not counted. */
  energyKwh: number;
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
}

export function efficiencyJTh(powerW: number | null | undefined, hashrateGhs: number | null | undefined): number | null {
  return powerW && hashrateGhs ? powerW / (hashrateGhs / 1000) : null;
}

export function summarizeMinerPoints(points: MinerPoint[], bucketSeconds: number): MinerSummary {
  const pick = (key: "hashrateGhs" | "powerW" | "tempC") =>
    points.map((p) => p[key]).filter((v): v is number => v !== null);
  const power = pick("powerW");
  const temps = pick("tempC");
  const avgHashrateGhs = mean(pick("hashrateGhs"));
  const avgPowerW = mean(power);
  return {
    avgHashrateGhs,
    avgPowerW,
    maxTempC: temps.length ? Math.max(...temps) : null,
    efficiencyJTh: efficiencyJTh(avgPowerW, avgHashrateGhs),
    energyKwh: (power.reduce((a, b) => a + b, 0) * bucketSeconds) / 3_600_000,
  };
}

/** Inserts empty points where buckets are missing, so charts show outages as gaps. */
export function fillMinerGaps(points: MinerPoint[], bucketSeconds: number): MinerPoint[] {
  const out: MinerPoint[] = [];
  for (const point of points) {
    const prev = out[out.length - 1];
    if (prev && point.t - prev.t > bucketSeconds) {
      out.push({ t: prev.t + bucketSeconds, hashrateGhs: null, powerW: null, tempC: null, vrTempC: null });
    }
    out.push(point);
  }
  return out;
}

/** 3_457_000_000 → "3.46G", the way miners and pools print difficulty. */
export function formatDifficulty(value: number | null | undefined): string {
  if (!value) return "—";
  const units = ["", "K", "M", "G", "T", "P"];
  const i = Math.min(Math.floor(Math.log10(value) / 3), units.length - 1);
  return i <= 0 ? value.toFixed(0) : `${(value / 1000 ** i).toFixed(2)}${units[i]}`;
}
