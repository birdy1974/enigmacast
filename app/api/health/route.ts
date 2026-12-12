import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/src/db";
import { getFfmpegVersion } from "@/src/lib/ffmpeg";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ ok: true, app: "EnigmaCast", database: "not_configured", ffmpeg: getFfmpegVersion() });
  }
  try {
    await db.execute(sql`select 1`);
    return NextResponse.json({ ok: true, app: "EnigmaCast", database: "connected", ffmpeg: getFfmpegVersion() });
  } catch {
    return NextResponse.json({ ok: false, app: "EnigmaCast", database: "unavailable" }, { status: 503 });
  }
}
