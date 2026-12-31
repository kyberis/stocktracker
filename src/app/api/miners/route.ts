import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireSession } from "@/lib/auth/guards";
import { createMiner, isFeatureEnabledForUser, listMiners } from "@/lib/db";
import { withMetrics } from "@/lib/with-metrics";

export const dynamic = "force-dynamic";

const MAX_MINERS = 10;
const createSchema = z.object({ name: z.string().trim().min(1).max(60) });

export const GET = withMetrics("/api/miners", async (req: NextRequest) => {
  const { session, error } = await requireSession(req);
  if (error || !session) return error;
  return NextResponse.json({ miners: await listMiners(session.userId) });
});

export const POST = withMetrics("/api/miners", async (req: NextRequest) => {
  const { session, error } = await requireSession(req);
  if (error || !session) return error;
  if (!(await isFeatureEnabledForUser("miner_monitor_enabled", session.userId))) {
    return NextResponse.json({ error: "Miner monitor is not enabled" }, { status: 404 });
  }

  const parsed = createSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid name" }, { status: 400 });
  if ((await listMiners(session.userId)).length >= MAX_MINERS) {
    return NextResponse.json({ error: "Too many miners" }, { status: 409 });
  }
  return NextResponse.json(await createMiner(session.userId, parsed.data.name), { status: 201 });
});
