import { NextRequest, NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/guards";
import { isFeatureEnabledForUser } from "@/lib/db";
import { buildDayHighlightsPayload } from "@/lib/homepage/build-day-highlights";
import { withMetrics } from "@/lib/with-metrics";
import { json401 } from "@/lib/log-unauthorized";

export const dynamic = "force-dynamic";

export const GET = withMetrics("/api/home-v2/day-highlights", async (req: NextRequest) => {
  const { session, error } = await requireSession(req);
  if (error) return error;
  if (!session) return json401(req, { source: "api/home-v2/day-highlights", reason: "no_session" });

  const enabled = await isFeatureEnabledForUser("home_v2", session.userId);
  if (!enabled) {
    return NextResponse.json({ error: "Home v2 is not enabled" }, { status: 403 });
  }

  const portfolioId = req.nextUrl.searchParams.get("portfolioId") || undefined;
  const payload = await buildDayHighlightsPayload({
    userId: session.userId,
    portfolioId,
  });

  return NextResponse.json(payload);
});
