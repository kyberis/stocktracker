import { insertMinerSample } from "@/lib/db";
import { influxUnauthorized, resolveMinerId } from "@/lib/miner/auth";
import { parseMinerLine } from "@/lib/miner/influx";
import { withMetrics } from "@/lib/with-metrics";

export const dynamic = "force-dynamic";

const MAX_BODY_CHARS = 16_384;

/** InfluxDB-compatible write. One sample every 15 s, stamped with server time. */
export const POST = withMetrics("/api/v2/write", async (req: Request) => {
  const minerId = await resolveMinerId(req);
  if (!minerId) return influxUnauthorized();

  if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_CHARS) {
    return Response.json({ code: "request too large", message: "body too large" }, { status: 413 });
  }
  const sample = parseMinerLine((await req.text()).slice(0, MAX_BODY_CHARS));
  if (!sample) {
    return Response.json({ code: "invalid", message: "no known miner fields in body" }, { status: 400 });
  }

  await insertMinerSample(minerId, Math.floor(Date.now() / 1000), sample);
  return new Response(null, { status: 204 });
});
