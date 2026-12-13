import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isPrivateLanIpv4 } from "@/src/lib/lan";
import { pushBouquetToEnigma2 } from "@/src/lib/enigma2-bouquet-push";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const inputSchema = z.object({
  host: z.string().trim().max(64),
  ftpPort: z.coerce.number().int().min(1).max(65535).default(21),
  ftpUsername: z.string().trim().min(1).max(128).default("root"),
  ftpPassword: z.string().max(256).default(""),
  webPort: z.coerce.number().int().min(1).max(65535).default(80),
  webAuth: z.enum(["none", "basic"]).default("none"),
  webUsername: z.string().max(128).default("root"),
  webPassword: z.string().max(256).default(""),
  bouquetName: z.string().trim().min(1).max(64),
  slug: z.string().regex(/^[a-z0-9][a-z0-9-]{0,54}$/),
  channels: z.array(z.object({ name: z.string().trim().min(1).max(128), url: z.string().min(8).max(4096) }).strict()).min(1).max(600),
}).strict().superRefine((value, context) => {
  if (!isPrivateLanIpv4(value.host)) context.addIssue({ code: "custom", path: ["host"], message: "Receiver must be an RFC1918 private IPv4 address." });
  if (/[\r\n]/.test(value.bouquetName) || /[\r\n]/.test(value.slug)) context.addIssue({ code: "custom", path: ["bouquetName"], message: "Bouquet names cannot contain line breaks." });
  value.channels.forEach((channel, index) => {
    if (/[\r\n]/.test(channel.name)) context.addIssue({ code: "custom", path: ["channels", index, "name"], message: "Channel names cannot contain line breaks." });
    try {
      const url = new URL(channel.url);
      if (!["http:", "https:"].includes(url.protocol) || /[\r\n]/.test(channel.url)) throw new Error();
    } catch {
      context.addIssue({ code: "custom", path: ["channels", index, "url"], message: "Bouquet services must use valid HTTP or HTTPS URLs." });
    }
  });
});

export async function POST(request: NextRequest) {
  const declared = Number(request.headers.get("content-length") || 0);
  if (declared > 2 * 1024 * 1024) return NextResponse.json({ error: "Bouquet request exceeds the 2 MB limit." }, { status: 413 });
  let body: unknown;
  try { body = await request.json(); }
  catch { return NextResponse.json({ error: "Send the bouquet push request as JSON." }, { status: 400 }); }
  const parsed = inputSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message || "Invalid bouquet push request." }, { status: 400 });
  try {
    const result = await pushBouquetToEnigma2(parsed.data);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not push the bouquet.";
    return NextResponse.json({ ok: false, error: message }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
