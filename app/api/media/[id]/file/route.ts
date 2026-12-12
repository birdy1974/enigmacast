import { NextRequest,NextResponse } from "next/server";
import { removeMediaFile } from "@/src/lib/media-storage";
export const runtime="nodejs";export const dynamic="force-dynamic";
export async function DELETE(_request:NextRequest,context:{params:Promise<{id:string}>}){const {id}=await context.params;const removed=await removeMediaFile(id);return removed?NextResponse.json({ok:true}):NextResponse.json({error:"Media file was not found."},{status:404});}
