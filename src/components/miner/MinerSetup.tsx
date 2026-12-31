"use client";

import { useI18n } from "@/lib/i18n";

/** The values to type into the miner's own InfluxDB settings page. */
export default function MinerSetup({ token, onClose }: { token: string; onClose: () => void }) {
  const { t } = useI18n();
  const { protocol, hostname, port } = window.location;
  const rows = [
    ["Influx URL", `${protocol}//${hostname}`],
    ["Port", port || (protocol === "https:" ? "443" : "80")],
    ["Token", token],
    ["Bucket", "trefolio"],
    ["Org", "trefolio"],
    ["Prefix", "nerdaxe"],
  ];

  return (
    <section className="card p-5">
      <h2 className="text-base font-semibold text-[color:var(--foreground)]">{t("minerSetupTitle")}</h2>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-[color:var(--muted)]">
        <li>{t("minerSetupFirmware")}</li>
        <li>{t("minerSetupFill")}</li>
        <li>{t("minerSetupRestart")}</li>
      </ol>
      <dl className="mt-4 divide-y divide-[color:var(--border)] text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-1 py-2 sm:flex-row sm:gap-4">
            <dt className="w-28 shrink-0 text-[color:var(--muted)]">{label}</dt>
            <dd className="select-all break-all font-mono text-[color:var(--foreground)]">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-sm font-medium text-[color:var(--foreground)]">{t("minerTokenOnce")}</p>
      <button type="button" className="btn-secondary mt-4" onClick={onClose}>
        {t("minerSetupDone")}
      </button>
    </section>
  );
}
