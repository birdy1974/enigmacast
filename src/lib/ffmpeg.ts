import { accessSync, constants, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";

export function resolveFfmpegPath(): string | null {
  const candidates = [process.env.FFMPEG_PATH, "/usr/bin/ffmpeg", "/usr/local/bin/ffmpeg"].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try { accessSync(candidate, constants.X_OK); return candidate; } catch { /* try next */ }
  }
  const which = spawnSync("which", ["ffmpeg"], { encoding: "utf8", timeout: 1000 });
  const discovered = which.status === 0 ? which.stdout.trim() : "";
  return discovered && existsSync(discovered) ? discovered : null;
}
export function getFfmpegVersion(): string | null {
  const binary = resolveFfmpegPath();
  if (!binary) return null;
  const result = spawnSync(binary, ["-hide_banner", "-version"], { encoding: "utf8", timeout: 2500 });
  return result.status === 0 ? result.stdout.split(/\r?\n/, 1)[0] || "FFmpeg available" : null;
}
export function hardwareInputArgs(){return process.env.FFMPEG_HARDWARE_ACCELERATION==="vaapi"?["-init_hw_device","vaapi=va:/dev/dri/renderD128","-filter_hw_device","va"]:[];}
export function videoEncodingArgs(options:{gop:number;video:string;max:string;bufsize:string;preset:string}){
 if(process.env.FFMPEG_HARDWARE_ACCELERATION==="vaapi")return ["-vf","scale=w='min(1280,iw)':h=-2,format=nv12,hwupload","-c:v","h264_vaapi","-profile:v","main","-g",String(options.gop),"-bf","0","-b:v",options.video,"-maxrate",options.max,"-bufsize",options.bufsize];
 return ["-vf","scale=w='min(1280,iw)':h=-2,format=yuv420p","-c:v","libx264","-preset",options.preset,"-tune","zerolatency","-profile:v","main","-pix_fmt","yuv420p","-g",String(options.gop),"-keyint_min",String(options.gop),"-sc_threshold","0","-x264-params","repeat-headers=1","-b:v",options.video,"-maxrate",options.max,"-bufsize",options.bufsize];
}
