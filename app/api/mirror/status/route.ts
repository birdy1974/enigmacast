import { NextResponse } from "next/server";
import { getCurrentMirror, getMirrorStats } from "@/src/lib/mirror-engine";
import { getFfmpegVersion } from "@/src/lib/ffmpeg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET() {
  const session = getCurrentMirror();
  return NextResponse.json({ ok: true, ffmpeg: getFfmpegVersion(), session: session ? getMirrorStats(session) : null, liveUrl: "/api/mirror/live" }, { headers: { "Cache-Control": "no-store" } });
}
