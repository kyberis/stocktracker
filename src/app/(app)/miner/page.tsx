"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import MinerDashboard from "@/components/miner/MinerDashboard";
import { useFeatureFlagContext } from "@/lib/feature-flag-context";
import { useI18n } from "@/lib/i18n";

export default function MinerPage() {
  const router = useRouter();
  const { t } = useI18n();
  const { flags, isLoaded } = useFeatureFlagContext();
  const enabled = flags.miner_monitor_enabled;

  useEffect(() => {
    if (isLoaded && !enabled) router.replace("/");
  }, [isLoaded, enabled, router]);

  if (!isLoaded || !enabled) {
    return <p role="status" className="p-8 text-center text-sm text-[color:var(--muted)]">{t("loading")}</p>;
  }
  return <MinerDashboard />;
}
