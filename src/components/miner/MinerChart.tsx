"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MinerPoint } from "@/lib/miner/stats";
import { useTheme } from "@/lib/theme-context";

export interface MinerSeries {
  key: Exclude<keyof MinerPoint, "t">;
  label: string;
}

// Colorblind-safe pair, one step per mode.
const COLORS = { light: ["#257de0", "#f47230"], dark: ["#338ced", "#e76624"] };

interface Props {
  title: string;
  points: MinerPoint[];
  series: MinerSeries[];
  format: (value: number) => string;
  /** Show dates instead of hours on the axis. */
  longRange: boolean;
  /** Power and hashrate start at zero; temperature zooms to its own band. */
  fromZero?: boolean;
  locale: string;
}

export default function MinerChart({ title, points, series, format, longRange, fromZero = false, locale }: Props) {
  const { isDark } = useTheme();
  const colors = isDark ? COLORS.dark : COLORS.light;
  const tick = { fill: isDark ? "#94a3b8" : "#6b7280", fontSize: 11 };
  const grid = isDark ? "#334155" : "#e5e7eb";
  const axisTime = new Intl.DateTimeFormat(
    locale,
    longRange ? { day: "numeric", month: "short" } : { hour: "2-digit", minute: "2-digit" },
  );
  const fullTime = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  return (
    <section className="card p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[color:var(--foreground)]">{title}</h2>
        {series.length > 1 && (
          <ul className="flex gap-4 text-xs text-[color:var(--muted)]">
            {series.map((s, i) => (
              <li key={s.key} className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-0.5 w-4 rounded-full" style={{ backgroundColor: colors[i] }} />
                {s.label}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid stroke={grid} strokeOpacity={0.6} vertical={false} />
            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(t: number) => axisTime.format(t * 1000)}
              tick={tick}
              axisLine={{ stroke: grid }}
              tickLine={false}
              minTickGap={48}
            />
            <YAxis
              domain={fromZero ? [0, "auto"] : ["auto", "auto"]}
              tickFormatter={format}
              tick={tick}
              axisLine={false}
              tickLine={false}
              width={72}
            />
            <Tooltip
              labelFormatter={(t) => fullTime.format(Number(t) * 1000)}
              formatter={(value, name) => [format(Number(value)), name]}
              itemStyle={{ color: isDark ? "#f1f5f9" : "#0f172a" }}
              contentStyle={{
                backgroundColor: isDark ? "#1e293b" : "#ffffff",
                borderColor: isDark ? "#475569" : "#e5e7eb",
                borderRadius: 8,
                color: isDark ? "#f1f5f9" : "#0f172a",
                fontSize: 12,
              }}
            />
            {series.map((s, i) => (
              <Line
                key={s.key}
                dataKey={s.key}
                name={s.label}
                stroke={colors[i]}
                strokeWidth={2}
                dot={points.length === 1}
                activeDot={{ r: 4 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
