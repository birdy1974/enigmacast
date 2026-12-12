import { NextResponse } from "next/server";
import { readdir, stat } from "node:fs/promises";
import { join } from "node:path";
import { ensureMediaRoot, MEDIA_EXTENSIONS, MEDIA_ROOT, MAX_MEDIA_BYTES } from "@/src/lib/media-storage";
import { probeMedia } from "@/src/lib/media-probe";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function GET(){
 await ensureMediaRoot();const files=(await readdir(MEDIA_ROOT)).filter(name=>MEDIA_EXTENSIONS.has(name.split(".").pop()?.toLowerCase()||"")).slice(0,100);const items=[];
 for(const file of files){const id=file.slice(0,file.lastIndexOf("."));if(!/^[0-9a-f-]{36}$/i.test(id))continue;try{const path=join(MEDIA_ROOT,file);const info=await stat(path);if(!info.isFile()||info.size>MAX_MEDIA_BYTES)continue;const media=await probeMedia(path);if(!media?.hasVideo)continue;items.push({id,fileName:file,sizeBytes:info.size,durationSeconds:media.duration,hasAudio:media.hasAudio,videoCodec:media.videoCodec,audioCodec:media.audioCodec,resolution:media.width&&media.height?`${media.width}×${media.height}`:null,streamUrl:`/api/media/${id}/stream`})}catch{continue}}
 return NextResponse.json({items});
}
