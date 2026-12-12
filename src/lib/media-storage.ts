import { randomUUID } from "node:crypto";
import { mkdir, readdir, stat, unlink } from "node:fs/promises";
import { join, resolve, sep } from "node:path";

export const MEDIA_ROOT = resolve(process.env.ENIGMACAST_STORAGE_DIR || join(process.cwd(), "storage"), "media");
export const MEDIA_EXTENSIONS = new Set(["mp4","m4v","mkv","webm","mov","ts","m2ts","avi"]);
export const MAX_MEDIA_BYTES = 300 * 1024 * 1024;
export function newMediaId(){return randomUUID();}
export async function ensureMediaRoot(){await mkdir(MEDIA_ROOT,{recursive:true});}
export function isUuid(value:string){return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);}
export async function findMediaFile(id:string){
  if(!isUuid(id))return null;
  await ensureMediaRoot();const names=await readdir(MEDIA_ROOT);
  const match=names.find(name=>name.startsWith(`${id}.`)&&MEDIA_EXTENSIONS.has(name.split(".").pop()?.toLowerCase()||""));
  if(!match)return null;const path=resolve(MEDIA_ROOT,match);if(!path.startsWith(`${MEDIA_ROOT}${sep}`))return null;
  try{const info=await stat(path);return info.isFile()?{path,filename:match,size:info.size}:null}catch{return null;}
}
export async function removeMediaFile(id:string){const item=await findMediaFile(id);if(!item)return false;await unlink(item.path);return true;}
