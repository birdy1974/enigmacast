import { NextRequest, NextResponse } from "next/server";
import { getMirror, mirrorReadable } from "@/src/lib/mirror-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
function unavailable(message: string, status: number) {
  return new NextResponse(`${message}\n`, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
}
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const session = getMirror(id);
  if (!session) return unavailable("Mirror session not found.", 404);
  if (session.state !== "live" || !session.bytesOut) return unavailable("Mirror is armed but has not produced a live MPEG-TS stream yet.", 503);
  return new NextResponse(mirrorReadable(session), { headers: {
    "Content-Type": "video/mp2t", "Cache-Control": "no-store, no-cache, must-revalidate",
    "Access-Control-Allow-Origin": "*", "X-Accel-Buffering": "no", "Connection": "keep-alive",
  } });
}
