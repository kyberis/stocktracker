import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { deleteMiner, getMinerSeries, userOwnsMiner } from "@/lib/db";
import { fillMinerGaps, MINER_RANGES, summarizeMinerPoints, type MinerRange } from "@/lib/miner/stats";
import { withMetrics } from "@/lib/with-metrics";

export const dynamic = "force-dynamic";

type Ctx = { params: { id: string } };

/** Series and summary for one miner: `?range=1h|24h|7d|30d|1y`. */
export const GET = withMetrics("/api/miners/[id]", async (req: NextRequest, ctx) => {
  const { session, error } = await requireSession(req);
  if (error || !session) return error;
  const { id } = (ctx as Ctx).params;

  const range = req.nextUrl.searchParams.get("range") ?? "24h";
  if (!Object.hasOwn(MINER_RANGES, range)) {
    return NextResponse.json({ error: "Invalid range" }, { status: 400 });
  }
  if (!(await userOwnsMiner(session.userId, id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const { seconds, bucket } = MINER_RANGES[range as MinerRange];
  const points = await getMinerSeries(id, Math.floor(Date.now() / 1000) - seconds, bucket);
  return NextResponse.json({
    points: fillMinerGaps(points, bucket),
    summary: summarizeMinerPoints(points, bucket),
  });
});

export const DELETE = withMetrics("/api/miners/[id]", async (req: NextRequest, ctx) => {
  const { session, error } = await requireSession(req);
  if (error || !session) return error;
  const deleted = await deleteMiner(session.userId, (ctx as Ctx).params.id);
  return deleted
    ? NextResponse.json({ ok: true })
    : NextResponse.json({ error: "Not found" }, { status: 404 });
});
