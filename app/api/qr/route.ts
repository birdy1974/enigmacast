import { NextRequest, NextResponse } from "next/server";
import QRCode from "qrcode";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const text = request.nextUrl.searchParams.get("text");
  if (!text || text.length > 1024) {
    return NextResponse.json({ error: "Provide a QR payload up to 1024 characters." }, { status: 400 });
  }

  try {
    const png = await QRCode.toBuffer(text, {
      type: "png",
      errorCorrectionLevel: "M",
      margin: 2,
      width: 320,
      color: { dark: "#17130d", light: "#fffaf1" },
    });
    return new NextResponse(new Uint8Array(png), {
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return NextResponse.json({ error: "Could not generate a QR code for that value." }, { status: 400 });
  }
}
