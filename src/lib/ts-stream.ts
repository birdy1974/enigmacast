import { spawn } from "node:child_process";
import { hardwareInputArgs, resolveFfmpegPath, videoEncodingArgs } from "./ffmpeg";

export function ffmpegTranscodeArgs(inputArgs: string[]) {
  return [
    "-hide_banner", "-loglevel", "warning", "-fflags", "+genpts", ...hardwareInputArgs(),
    ...inputArgs,
    "-re", "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
    "-map", "0:v:0", "-map", "0:a:0?", "-map", "1:a:0",
    ...videoEncodingArgs({gop:50,video:"3000k",max:"3800k",bufsize:"6000k",preset:"veryfast"}),
    "-c:a", "aac", "-b:a", "160k", "-ac", "2", "-ar", "48000",
    "-shortest", "-f", "mpegts", "-mpegts_flags", "+resend_headers+initial_discontinuity",
    "-muxdelay", "0.1", "-flush_packets", "1", "pipe:1",
  ];
}

export function ffmpegTsResponse(inputArgs: string[], onError?: (message: string) => void) {
  const binary = resolveFfmpegPath();
  if (!binary) return new Response("FFmpeg is unavailable in the bridge.\n", { status: 503, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const child = spawn(binary, ffmpegTranscodeArgs(inputArgs), { stdio: ["ignore", "pipe", "pipe"] });
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => { stderr = (stderr + chunk.toString()).slice(-4000); });
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      child.stdout.on("data", (chunk: Buffer) => { try { controller.enqueue(new Uint8Array(chunk)); } catch { child.kill("SIGTERM"); } });
      child.once("error", error => { onError?.(error.message); try { controller.error(error); } catch { /* already closed */ } });
      child.once("close", code => {
        if (code && code !== 0) onError?.(stderr.trim() || `FFmpeg exited with code ${code}.`);
        try { controller.close(); } catch { /* already closed */ }
      });
    },
    cancel() { child.kill("SIGTERM"); },
  });
  return new Response(body, { status: 200, headers: {
    "Content-Type": "video/mp2t", "Cache-Control": "no-store, no-cache, must-revalidate",
    "Access-Control-Allow-Origin": "*", "X-Accel-Buffering": "no", "Connection": "keep-alive",
  } });
}
