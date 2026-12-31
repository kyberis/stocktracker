import { findMinerIdByToken } from "@/lib/db";

/** InfluxDB clients send `Authorization: Token <token>`. */
export async function resolveMinerId(req: Request): Promise<string | null> {
  const match = /^Token\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "");
  return match ? findMinerIdByToken(match[1]) : null;
}

export function influxUnauthorized(): Response {
  return Response.json({ code: "unauthorized", message: "unauthorized access" }, { status: 401 });
}
