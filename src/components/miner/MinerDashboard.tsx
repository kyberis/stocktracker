"use client";

import { useState, type FormEvent } from "react";
import useSWR from "swr";
import { useI18n } from "@/lib/i18n";
import {
  efficiencyJTh,
  formatDifficulty,
  MINER_OFFLINE_AFTER_S,
  MINER_RANGES,
  type MinerPoint,
  type MinerRange,
  type MinerSummary,
} from "@/lib/miner/stats";
import type { MinerSample } from "@/lib/miner/influx";
import MinerChart from "./MinerChart";
import MinerSetup from "./MinerSetup";

interface MinerItem {
  id: string;
  name: string;
  latest: (MinerSample & { ts: number }) | null;
}

const RANGES = Object.keys(MINER_RANGES) as MinerRange[];

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

const fmt = (value: number | null | undefined, digits: number, unit: string) =>
  value === null || value === undefined ? "—" : `${value.toFixed(digits)} ${unit}`;

function formatHashrate(ghs: number | null | undefined): string {
  return ghs && ghs >= 1000 ? fmt(ghs / 1000, 2, "TH/s") : fmt(ghs, 0, "GH/s");
}

function formatDuration(seconds: number | undefined): string {
  if (seconds === undefined) return "—";
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((seconds % 3600) / 60)}m`;
}

function Tile({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="card p-4">
      <p className="text-xs text-[color:var(--muted)]">{label}</p>
      <p className="mt-1 text-xl font-semibold text-[color:var(--foreground)]">{value}</p>
      {detail && <p className="mt-0.5 text-xs text-[color:var(--muted)]">{detail}</p>}
    </div>
  );
}

function MinerPanel({ miner }: { miner: MinerItem }) {
  const { t, language } = useI18n();
  const [range, setRange] = useState<MinerRange>("24h");
  const { data, error } = useSWR<{ points: MinerPoint[]; summary: MinerSummary }>(
    `/api/miners/${miner.id}?range=${range}`,
    fetchJson,
    { refreshInterval: range === "1h" || range === "24h" ? 30_000 : 300_000, keepPreviousData: true },
  );
  const now = miner.latest;
  if (!now) return <p className="card p-6 text-sm text-[color:var(--muted)]">{t("minerWaiting")}</p>;

  const shares = (now.accepted ?? 0) + (now.rejected ?? 0);
  const chart = { points: data?.points ?? [], longRange: range === "7d" || range === "30d" || range === "1y", locale: language };
  const summary = data?.summary;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        <Tile label={t("minerHashrate")} value={formatHashrate(now.hashrate_ghs)} />
        <Tile
          label={`${t("minerTemperature")} (${t("minerChipTemp").toLowerCase()})`}
          value={fmt(now.temp_c, 1, "°C")}
          detail={`${t("minerVrTemp")} ${fmt(now.vr_temp_c, 1, "°C")} · ${t("minerFan")} ${fmt(now.fan_pct, 0, "%")}`}
        />
        <Tile
          label={t("minerPower")}
          value={fmt(now.power_w, 1, "W")}
          detail={fmt(efficiencyJTh(now.power_w, now.hashrate_ghs), 1, "J/TH")}
        />
        <Tile
          label={t("minerBestDiff")}
          value={formatDifficulty(now.best_diff)}
          detail={`${t("minerSession")} ${formatDifficulty(now.session_best_diff)}`}
        />
        <Tile
          label={t("minerShares")}
          value={String(now.accepted ?? 0)}
          detail={`${t("minerRejected")} ${shares ? (((now.rejected ?? 0) / shares) * 100).toFixed(2) : "0.00"}%`}
        />
        <Tile
          label={t("minerUptime")}
          value={formatDuration(now.uptime_s)}
          detail={`${t("minerBlocks")} ${now.total_blocks_found ?? 0}`}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label={t("minerRange")} className="flex gap-1">
          {RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={range === r}
              onClick={() => setRange(r)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                range === r
                  ? "bg-[color:var(--accent-light)] text-[color:var(--foreground)]"
                  : "text-[color:var(--muted)] hover:text-[color:var(--foreground)]"
              }`}
            >
              {r}
            </button>
          ))}
        </div>
        {summary && (
          <p className="text-xs text-[color:var(--muted)]">
            {t("minerAverage")} {formatHashrate(summary.avgHashrateGhs)} · {fmt(summary.efficiencyJTh, 1, "J/TH")} ·{" "}
            {t("minerMax")} {fmt(summary.maxTempC, 1, "°C")} · ≈ {fmt(summary.energyKwh, 2, "kWh")}
          </p>
        )}
      </div>

      {error && <p role="alert" className="text-sm text-red-500 dark:text-red-400">{t("minerLoadError")}</p>}
      {data && data.points.length === 0 && (
        <p className="card p-6 text-sm text-[color:var(--muted)]">{t("minerNoData")}</p>
      )}
      {chart.points.length > 0 && (
        <>
          <MinerChart {...chart} fromZero title={t("minerHashrate")} format={formatHashrate}
            series={[{ key: "hashrateGhs", label: t("minerHashrate") }]} />
          <MinerChart {...chart} title={t("minerTemperature")} format={(v) => fmt(v, 0, "°C")}
            series={[{ key: "tempC", label: t("minerChipTemp") }, { key: "vrTempC", label: t("minerVrTemp") }]} />
          <MinerChart {...chart} fromZero title={t("minerPower")} format={(v) => fmt(v, 1, "W")}
            series={[{ key: "powerW", label: t("minerPower") }]} />
        </>
      )}
    </div>
  );
}

export default function MinerDashboard() {
  const { t } = useI18n();
  const { data, error, mutate } = useSWR<{ miners: MinerItem[] }>("/api/miners", fetchJson, { refreshInterval: 15_000 });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [name, setName] = useState("NerdAxe Gamma");
  const [adding, setAdding] = useState(false);
  const [failed, setFailed] = useState(false);

  const miners = data?.miners ?? [];
  const miner = miners.find((m) => m.id === selectedId) ?? miners[0];
  const online = miner?.latest ? Date.now() / 1000 - miner.latest.ts < MINER_OFFLINE_AFTER_S : false;

  async function create(event: FormEvent) {
    event.preventDefault();
    setFailed(false);
    const res = await fetch("/api/miners", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }).catch(() => null);
    if (!res?.ok) return setFailed(true);
    const created: { miner: MinerItem; token: string } = await res.json();
    setToken(created.token);
    setSelectedId(created.miner.id);
    setAdding(false);
    await mutate();
  }

  async function remove(target: MinerItem) {
    if (!window.confirm(`${t("minerDeleteConfirm")} (${target.name})`)) return;
    setFailed(false);
    const res = await fetch(`/api/miners/${target.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return setFailed(true);
    setToken(null);
    setSelectedId(null);
    await mutate();
  }

  return (
    <main className="mx-auto max-w-5xl space-y-5 px-4 py-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-[color:var(--foreground)]">{miner?.name ?? t("minerNav")}</h1>
          {miner?.latest && (
            <p className="mt-1 flex items-center gap-2 text-sm text-[color:var(--muted)]">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${online ? "bg-emerald-500" : "bg-red-500"}`} />
              {online ? t("minerOnline") : t("minerOffline")} · {new Date(miner.latest.ts * 1000).toLocaleString()}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {miners.length > 1 && (
            <select aria-label={t("minerNav")} value={miner?.id} onChange={(e) => setSelectedId(e.target.value)}>
              {miners.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          )}
          {miner && (
            <>
              <button type="button" className="btn-secondary" onClick={() => setAdding(!adding)}>{t("minerAdd")}</button>
              <button type="button" className="btn-danger" onClick={() => remove(miner)}>{t("minerDelete")}</button>
            </>
          )}
        </div>
      </header>

      {(error || failed) && <p role="alert" className="text-sm text-red-500 dark:text-red-400">{t("minerLoadError")}</p>}
      {!data && !error && <p role="status" className="text-sm text-[color:var(--muted)]">{t("loading")}</p>}

      {data && (adding || miners.length === 0) && (
        <form onSubmit={create} className="card space-y-3 p-5">
          <p className="text-sm text-[color:var(--muted)]">{t("minerIntro")}</p>
          <label className="block text-sm font-medium text-[color:var(--foreground)]" htmlFor="miner-name">{t("minerName")}</label>
          <div className="flex flex-wrap gap-2">
            <input id="miner-name" value={name} maxLength={60} required onChange={(e) => setName(e.target.value)}
              className="rounded-lg border border-[color:var(--border)] px-3 py-2 text-sm" />
            <button type="submit" className="btn-primary">{t("minerAdd")}</button>
          </div>
        </form>
      )}
      {token && <MinerSetup token={token} onClose={() => setToken(null)} />}
      {miner && <MinerPanel key={miner.id} miner={miner} />}
    </main>
  );
}
