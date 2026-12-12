import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createMirror, getMirrorStats, isAllowedProfile, publishAddress } from "@/src/lib/mirror-engine";
import { getFfmpegVersion } from "@/src/lib/ffmpeg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({
  mode: z.enum(["browser", "rtmp"]).default("browser"),
  profile: z.enum(["balanced", "game", "saver"]).default("balanced"),
  mimeType: z.string().max(100).default("video/webm;codecs=vp8,opus"),
}).strict();

function resolvedBase(request: NextRequest) {
  if (process.env.BRIDGE_PUBLIC_URL) {
    try { return new URL(process.env.BRIDGE_PUBLIC_URL).origin; } catch { /* use request host */ }
  }
  const host = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() || request.headers.get("host") || request.nextUrl.host;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() === "https" ? "https" : request.nextUrl.protocol.replace(":", "");
  try { return new URL(`${proto}://${host}`).origin; } catch { return request.nextUrl.origin; }
}

export async function POST(request: NextRequest) {
  if (!getFfmpegVersion()) return NextResponse.json({ error: "FFmpeg is not installed in the bridge container. Rebuild and start the Docker Compose app." }, { status: 503 });
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ error: "Send mirror settings as JSON." }, { status: 400 }); }
  const parsed = schema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid mirror settings." }, { status: 400 });
  if (parsed.data.mode === "browser" && !/^(video\/webm|video\/mp4)/.test(parsed.data.mimeType)) {
    return NextResponse.json({ error: "Browser mirror must use WebM or MP4 MediaRecorder output." }, { status: 400 });
  }
  const base = resolvedBase(request);
  const rtmpBase = publishAddress(new URL(base).host, process.env.BRIDGE_PUBLIC_URL || base);
  try {
    const session = createMirror(parsed.data.mode, parsed.data.profile, parsed.data.mimeType, rtmpBase);
    return NextResponse.json({
      ...getMirrorStats(session),
      liveUrl: `${base}/api/mirror/live`,
      sessionUrl: `${base}/api/mirror/${session.id}/live`,
      rtmpPort: parsed.data.mode === "rtmp" ? Number(process.env.RTMP_PUBLIC_PORT || 1935) : undefined,
      ffmpeg: getFfmpegVersion(),
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not start mirror.";
    return NextResponse.json({ error: message }, { status: message.includes("already active") ? 409 : 503 });
  }
}
