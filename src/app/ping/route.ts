export const dynamic = "force-dynamic";

/** InfluxDB health check. The miner firmware calls it before sending anything. */
export function GET() {
  return new Response(null, { status: 204 });
}
