import { NextRequest, NextResponse } from "next/server";
import { createWriteStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import { Readable, Transform } from "node:stream";
import { basename, extname, join } from "node:path";
import { probeMedia } from "@/src/lib/media-probe";
import { ensureMediaRoot, MAX_MEDIA_BYTES, MEDIA_EXTENSIONS, MEDIA_ROOT, newMediaId } from "@/src/lib/media-storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request:NextRequest){
  if(!request.body)return NextResponse.json({error:"Upload request body is empty."},{status:400});
  const rawName=request.nextUrl.searchParams.get("filename")||"";const ext=extname(basename(rawName)).replace(/^\./,"").toLowerCase();
  if(!MEDIA_EXTENSIONS.has(ext))return NextResponse.json({error:"Supported formats: MP4, M4V, MKV, WebM, MOV, TS, M2TS, AVI."},{status:415});
  const declared=Number(request.headers.get("content-length")||0);if(declared>MAX_MEDIA_BYTES)return NextResponse.json({error:"Maximum upload size is 300 MB."},{status:413});
  const id=newMediaId();const filename=`${id}.${ext}`;const path=join(/*turbopackIgnore: true*/ MEDIA_ROOT,filename);await ensureMediaRoot();let bytes=0;
  const limiter=new Transform({transform(chunk:Buffer,_encoding,callback){bytes+=chunk.length;if(bytes>MAX_MEDIA_BYTES){callback(new Error("Upload exceeds 300 MB."));return}callback(null,chunk)}});
  try{
    const fileStream=Readable.fromWeb(request.body as import("node:stream/web").ReadableStream<Uint8Array>);
    await pipeline(fileStream,limiter,createWriteStream(path,{flags:"wx",mode:0o640}));
  }catch(error){await import("node:fs/promises").then(fs=>fs.unlink(path).catch(()=>undefined));return NextResponse.json({error:error instanceof Error?error.message:"Could not save uploaded media."},{status:413})}
  const media=await probeMedia(path);if(!media?.hasVideo){await import("node:fs/promises").then(fs=>fs.unlink(path).catch(()=>undefined));return NextResponse.json({error:"The upload is not a readable video file, or FFmpeg could not inspect it."},{status:415});}
  const title=(request.nextUrl.searchParams.get("title")?.trim()||basename(rawName,extname(rawName))).slice(0,120);
  return NextResponse.json({id,title,fileName:filename,originalName:basename(rawName),sizeBytes:bytes,mimeType:request.headers.get("content-type")||"application/octet-stream",durationSeconds:media.duration,hasAudio:media.hasAudio,videoCodec:media.videoCodec||"UNKNOWN",audioCodec:media.audioCodec,resolution:media.width&&media.height?`${media.width}×${media.height}`:null,streamUrl:`/api/media/${id}/stream`,kind:"upload"},{status:201});
}
