import { NextRequest, NextResponse } from "next/server";
import { findMediaFile } from "@/src/lib/media-storage";
import { ffmpegTsResponse } from "@/src/lib/ts-stream";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:NextRequest,context:{params:Promise<{id:string}>}){
 const {id}=await context.params;const media=await findMediaFile(id);if(!media)return NextResponse.json({error:"Uploaded media was not found."},{status:404});
 const loop=request.nextUrl.searchParams.get("loop")!=="0";
 const input=loop?["-stream_loop","-1","-re","-i",media.path]:["-re","-i",media.path];
 return ffmpegTsResponse(input,message=>console.error(`FFmpeg media stream ${id}: ${message}`));
}
