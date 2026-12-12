import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMirror, getMirrorStats, stopMirror } from "@/src/lib/mirror-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid session id." }, { status: 400 });
  const session = getMirror(id);
  if (!session) return NextResponse.json({ error: "Mirror session not found." }, { status: 404 });
  return NextResponse.json(getMirrorStats(session), { headers: { "Cache-Control": "no-store" } });
}
export async function DELETE(_request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Invalid session id." }, { status: 400 });
  const session = getMirror(id);
  if (!session) return NextResponse.json({ error: "Mirror session not found." }, { status: 404 });
  const result = await stopMirror(id);
  return NextResponse.json({ ok: true, session: result });
}
