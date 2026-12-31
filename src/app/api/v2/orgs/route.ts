import { influxUnauthorized, resolveMinerId } from "@/lib/miner/auth";
import { withMetrics } from "@/lib/with-metrics";

export const dynamic = "force-dynamic";

/** The firmware looks up the org id before creating a bucket. */
export const GET = withMetrics("/api/v2/orgs", async (req: Request) => {
  if (!(await resolveMinerId(req))) return influxUnauthorized();
  return Response.json({ orgs: [{ id: "trefolio", name: "trefolio" }] });
});
