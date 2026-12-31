import { influxUnauthorized, resolveMinerId } from "@/lib/miner/auth";
import { withMetrics } from "@/lib/with-metrics";

export const dynamic = "force-dynamic";

/** Any bucket name exists: the token alone decides which miner the data belongs to. */
export const GET = withMetrics("/api/v2/buckets", async (req: Request) => {
  if (!(await resolveMinerId(req))) return influxUnauthorized();
  const name = new URL(req.url).searchParams.get("name") ?? "trefolio";
  return Response.json({ buckets: [{ id: "trefolio", name, retentionRules: [] }] });
});

/**
 * If the bucket lookup above fails once (a timeout, say), the firmware tries to
 * create the bucket, and stops reporting until reboot unless it gets a 201.
 */
export const POST = withMetrics("/api/v2/buckets", async (req: Request) => {
  if (!(await resolveMinerId(req))) return influxUnauthorized();
  return Response.json({ id: "trefolio", name: "trefolio" }, { status: 201 });
});
