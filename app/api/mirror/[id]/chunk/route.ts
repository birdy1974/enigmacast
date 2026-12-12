import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getMirror, writeMirrorChunk } from "@/src/lib/mirror-engine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const uuid = z.string().uuid();
const MAX_CHUNK = 2 * 1024 * 1024;

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!uuid.safeParse(id).success) return NextResponse.json({ error: "Invalid session id." }, { status: 400 });
  const session = getMirror(id);
  if (!session) return NextResponse.json({ error: "Mirror session was not found." }, { status: 404 });
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > MAX_CHUNK) return NextResponse.json({ error: "Chunk is too large; limit is 2 MB." }, { status: 413 });
  const payload = Buffer.from(await request.arrayBuffer());
  if (!payload.length) return NextResponse.json({ error: "Empty chunk." }, { status: 400 });
  if (payload.length > MAX_CHUNK) return NextResponse.json({ error: "Chunk is too large; limit is 2 MB." }, { status: 413 });
  try {
    await writeMirrorChunk(session, payload);
    return NextResponse.json({ ok: true, bytes: payload.byteLength, chunks: session.chunks }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not write mirror data.";
    return NextResponse.json({ error: message }, { status: 409 });
  }
}
