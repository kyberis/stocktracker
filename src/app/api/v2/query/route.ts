import { getLatestMinerSample } from "@/lib/db";
import { influxUnauthorized, resolveMinerId } from "@/lib/miner/auth";
import { lastValuesCsv } from "@/lib/miner/influx";
import { withMetrics } from "@/lib/with-metrics";

export const dynamic = "force-dynamic";

/** Always answers the one query the firmware makes (last values); the Flux body is ignored. */
export const POST = withMetrics("/api/v2/query", async (req: Request) => {
  const minerId = await resolveMinerId(req);
  if (!minerId) return influxUnauthorized();

  const csv = lastValuesCsv(await getLatestMinerSample(minerId), new Date());
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8" } });
});
