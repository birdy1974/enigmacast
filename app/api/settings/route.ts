import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/src/db";
import { appSettings } from "@/src/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const defaults = {
  publicBaseUrl: "",
  deviceLabel: "EnigmaCast bridge",
  defaultMode: "live",
  audioCodec: "aac",
  audioBitrateKbps: "160",
};

const settingPatch = z.object({
  publicBaseUrl: z.string().max(512).optional(),
  deviceLabel: z.string().trim().min(1).max(64).optional(),
  defaultMode: z.enum(["live", "direct"]).optional(),
  audioCodec: z.enum(["aac", "mp2"]).optional(),
  audioBitrateKbps: z.coerce.number().int().min(64).max(320).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one setting is required").superRefine((value, context) => {
  if (value.publicBaseUrl === undefined || value.publicBaseUrl === "") return;
  try {
    const url = new URL(value.publicBaseUrl);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== value.publicBaseUrl || url.username || url.password) {
      context.addIssue({ code: "custom", path: ["publicBaseUrl"], message: "Use an http(s) origin only, without path, query, credentials, or fragment." });
    }
  } catch {
    context.addIssue({ code: "custom", path: ["publicBaseUrl"], message: "Enter a valid http(s) origin." });
  }
});

function derivedOrigin(request: NextRequest) {
  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwardedHost || request.headers.get("host") || request.nextUrl.host;
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();
  const protocol = forwardedProto === "https" ? "https:" : forwardedProto === "http" ? "http:" : request.nextUrl.protocol;
  try { return new URL(`${protocol}//${host}`).origin; } catch { return request.nextUrl.origin; }
}

export async function GET(request: NextRequest) {
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: "Settings database is not configured." }, { status: 503 });
  try {
    const rows = await db.select().from(appSettings);
    const data: Record<string, string> = { ...defaults };
    for (const row of rows) data[row.key] = row.value;
    const configuredOrigin = data.publicBaseUrl || process.env.BRIDGE_PUBLIC_URL || "";
    let publicBaseUrl = "";
    if (configuredOrigin) {
      try {
        const url = new URL(configuredOrigin);
        if (["http:", "https:"].includes(url.protocol) && !url.username && !url.password) publicBaseUrl = url.origin;
      } catch { /* use the request origin below */ }
    }
    publicBaseUrl ||= derivedOrigin(request);
    return NextResponse.json({
      publicBaseUrl,
      deviceLabel: data.deviceLabel,
      defaultMode: data.defaultMode,
      audioCodec: data.audioCodec,
      audioBitrateKbps: Number(data.audioBitrateKbps) || 160,
      database: "connected",
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Could not read settings", error);
    return NextResponse.json({ error: "Settings database is unavailable. Start PostgreSQL and retry." }, { status: 503 });
  }
}

export async function PATCH(request: NextRequest) {
  if (!process.env.DATABASE_URL) return NextResponse.json({ error: "Settings database is not configured." }, { status: 503 });
  let raw: unknown;
  try { raw = await request.json(); }
  catch { return NextResponse.json({ error: "Request body must be valid JSON." }, { status: 400 }); }
  const parsed = settingPatch.safeParse(raw);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid settings." }, { status: 400 });

  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    values[key] = String(value);
  }
  try {
    for (const [key, value] of Object.entries(values)) {
      await db.insert(appSettings).values({ key, value }).onConflictDoUpdate({
        target: appSettings.key,
        set: { value, updatedAt: new Date() },
      });
    }
    const rows = await db.select().from(appSettings);
    const data: Record<string, string> = { ...defaults };
    for (const row of rows) data[row.key] = row.value;
    const baseUrl = data.publicBaseUrl || process.env.BRIDGE_PUBLIC_URL || derivedOrigin(request);
    return NextResponse.json({
      ok: true,
      settings: {
        publicBaseUrl: baseUrl,
        deviceLabel: data.deviceLabel,
        defaultMode: data.defaultMode,
        audioCodec: data.audioCodec,
        audioBitrateKbps: Number(data.audioBitrateKbps) || 160,
      },
    });
  } catch (error) {
    console.error("Could not save settings", error);
    return NextResponse.json({ error: "Settings database is unavailable. Start PostgreSQL and retry." }, { status: 503 });
  }
}
