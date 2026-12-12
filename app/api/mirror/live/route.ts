import { NextResponse } from "next/server";
import { getCurrentMirror, mirrorReadable } from "@/src/lib/mirror-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const session = getCurrentMirror();
  if (!session) return new NextResponse("No mirror session is armed. Start one from Broadcast first.\n", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
  if (session.state !== "live" || !session.bytesOut) return new NextResponse("Mirror is armed and waiting for a phone/browser source.\n", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "2", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*" } });
  return new NextResponse(mirrorReadable(session), { headers: {
    "Content-Type": "video/mp2t", "Cache-Control": "no-store, no-cache, must-revalidate",
    "Access-Control-Allow-Origin": "*", "X-Accel-Buffering": "no", "Connection": "keep-alive",
  } });
}
