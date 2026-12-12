import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isPrivateLanIpv4 } from "@/src/lib/lan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const inputSchema = z.object({
  host: z.string().trim().max(64),
  port: z.coerce.number().int().min(1).max(65535),
  username: z.string().max(128).optional().default("root"),
  password: z.string().max(256).optional().default(""),
}).strict();

export async function POST(request: NextRequest) {
  let body: unknown;
  try { body = await request.json(); } catch { return NextResponse.json({ ok: false, error: "Send receiver details as JSON." }, { status: 400 }); }
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ ok: false, error: parsed.error.issues[0]?.message || "Invalid receiver details." }, { status: 400 });
  const { host, port, username, password } = parsed.data;
  if (!isPrivateLanIpv4(host)) return NextResponse.json({ ok: false, error: "For safety, receiver tests currently allow RFC1918 private IPv4 addresses only." }, { status: 400 });

  const headers = new Headers({ Accept: "application/xml, text/xml, application/json, */*" });
  if (password || username) headers.set("Authorization", `Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`);
  try {
    const response = await fetch(`http://${host}:${port}/web/about`, { headers, signal: AbortSignal.timeout(4500), redirect: "manual", cache: "no-store" });
    const content = await response.text();
    const model = content.match(/<e2model>([^<]+)/i)?.[1]?.trim() || content.match(/<e2modelname>([^<]+)/i)?.[1]?.trim() || content.match(/<e2devicename>([^<]+)/i)?.[1]?.trim() || "";
    if (!response.ok) {
      return NextResponse.json({ ok: false, status: response.status, error: response.status === 401 ? "OpenWebif requires different credentials." : `OpenWebif responded HTTP ${response.status}.`, model }, { status: 200 });
    }
    return NextResponse.json({ ok: true, status: response.status, model, message: model ? `OpenWebif answered · ${model}` : "OpenWebif answered successfully." });
  } catch (error) {
    const message = error instanceof Error && error.name === "TimeoutError" ? "Receiver did not respond within 4.5 seconds." : "Could not reach OpenWebif at this address and port.";
    return NextResponse.json({ ok: false, error: message }, { status: 200 });
  }
}
