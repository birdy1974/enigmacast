import { randomUUID, randomBytes } from "node:crypto";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { hardwareInputArgs, resolveFfmpegPath, videoEncodingArgs } from "./ffmpeg";

type Mode = "browser" | "rtmp";
type Profile = "balanced" | "game" | "saver";
type State = "waiting" | "live" | "ended" | "error";
type Subscriber = ReadableStreamDefaultController<Uint8Array>;
export type MirrorSession = {
  id: string; key: string; mode: Mode; profile: Profile; mimeType: string; state: State;
  process: ChildProcessWithoutNullStreams; startedAt: number; lastInputAt: number;
  bytesIn: number; bytesOut: number; chunks: number; error: string; logs: string;
  ring: Buffer[]; ringBytes: number; subscribers: Set<Subscriber>; stopping: boolean;
  publishUrl: string; logBuffer: string; lastStatusLogAt: number;
};

type Registry = { sessions: Map<string, MirrorSession>; currentId: string | null; sweep?: NodeJS.Timeout };
const registryKey = "__enigmacastMirrorRegistry";
const globalRegistry = globalThis as typeof globalThis & { [key: string]: Registry | undefined };
const registry: Registry = globalRegistry[registryKey] ?? { sessions: new Map(), currentId: null };
globalRegistry[registryKey] = registry;
const RING_LIMIT = 1024 * 1024;
const MAX_SESSIONS = 20;
const RTMP_WAIT_TIMEOUT_MS = 5 * 60_000;

function logSession(session: MirrorSession, event: string, details: Record<string, unknown> = {}) {
  const record = {
    timestamp: new Date().toISOString(),
    component: "enigmacast-mirror",
    event,
    sessionId: session.id,
    mode: session.mode,
    ...details,
  };
  // The RTMP key is a bearer credential. Never let it escape to Portainer logs.
  console.info(`[EnigmaCast] ${JSON.stringify(record).replaceAll(session.key, "[redacted]")}`);
}

function profileArgs(profile: Profile) {
  if (profile === "game") return { gop: 15, video: "2500k", max: "3000k", preset: "ultrafast" };
  if (profile === "saver") return { gop: 48, video: "1000k", max: "1300k", preset: "ultrafast" };
  return { gop: 30, video: "2000k", max: "2400k", preset: "veryfast" };
}
function outputArgs(profile: Profile) {
  const setting = profileArgs(profile);
  return [
    "-map", "0:v:0", "-map", "0:a:0?", "-map", "1:a:0",
    ...videoEncodingArgs({gop:setting.gop,video:setting.video,max:setting.max,bufsize:profile === "saver" ? "2600k" : "4800k",preset:setting.preset}),
    "-c:a", "aac", "-b:a", "160k", "-ac", "2", "-ar", "48000",
    "-shortest", "-f", "mpegts", "-mpegts_flags", "+resend_headers+initial_discontinuity",
    "-muxdelay", "0.1", "-flush_packets", "1", "pipe:1",
  ];
}
function argsFor(mode: Mode, profile: Profile, key: string, mimeType: string) {
  const base = ["-hide_banner", "-loglevel", mode === "rtmp" ? "verbose" : "warning", "-fflags", "+genpts", ...hardwareInputArgs()];
  if (mode === "rtmp") {
    return [...base, "-listen", "1", "-i", `rtmp://0.0.0.0:1935/live/${key}`,
      "-re", "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000", ...outputArgs(profile)];
  }
  const format = mimeType.includes("mp4") ? "mov" : "webm";
  return [...base, "-f", format, "-i", "pipe:0", "-re", "-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000", ...outputArgs(profile)];
}
function closeSubscribers(session: MirrorSession) {
  for (const subscriber of session.subscribers) {
    try { subscriber.close(); } catch { /* already closed */ }
  }
  session.subscribers.clear();
}
function appendFfmpegStderr(session: MirrorSession, text: string) {
  session.logs = (session.logs + text).slice(-4000);
  const lines = (session.logBuffer + text).split(/\r\n|\n|\r/);
  session.logBuffer = lines.pop() || "";
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line) logSession(session, "ffmpeg_stderr", { message: line.slice(0, 1800) });
  }
}
function flushFfmpegStderr(session: MirrorSession) {
  const line = session.logBuffer.trim();
  session.logBuffer = "";
  if (line) logSession(session, "ffmpeg_stderr", { message: line.slice(0, 1800) });
}
function markExit(session: MirrorSession, code: number | null, signal: NodeJS.Signals | null) {
  if (session.stopping || code === 0) session.state = "ended";
  else { session.state = "error"; if (!session.error) session.error = `FFmpeg ended (${code === null ? signal || "unknown" : `exit ${code}`}).`; }
  logSession(session, "ffmpeg_process_exit", { exitCode: code, signal, state: session.state, error: session.error || undefined, bytesOut: session.bytesOut });
  closeSubscribers(session);
}
function broadcast(session: MirrorSession, raw: Buffer) {
  const chunk = Buffer.from(raw);
  const now = Date.now();
  const firstOutput = session.state !== "live";
  session.state = "live";
  session.lastInputAt = now;
  session.bytesOut += chunk.byteLength;
  if (firstOutput) {
    session.lastStatusLogAt = now;
    logSession(session, "mpegts_output_started", { bytesOut: session.bytesOut });
  } else if (now - session.lastStatusLogAt >= 15_000) {
    session.lastStatusLogAt = now;
    logSession(session, "mpegts_output_progress", { bytesOut: session.bytesOut, viewers: session.subscribers.size });
  }
  session.ring.push(chunk);
  session.ringBytes += chunk.byteLength;
  while (session.ringBytes > RING_LIMIT && session.ring.length > 1) session.ringBytes -= session.ring.shift()!.byteLength;
  for (const subscriber of session.subscribers) {
    try {
      if ((subscriber.desiredSize ?? 1) < -20) { session.subscribers.delete(subscriber); subscriber.error(new Error("Viewer is too slow.")); continue; }
      subscriber.enqueue(new Uint8Array(chunk));
    } catch { session.subscribers.delete(subscriber); }
  }
}
function publicView(session: MirrorSession) {
  return {
    id: session.id, mode: session.mode, profile: session.profile, mimeType: session.mimeType,
    state: session.state, startedAt: new Date(session.startedAt).toISOString(),
    elapsedSeconds: Math.max(0, Math.floor((Date.now() - session.startedAt) / 1000)),
    viewers: session.subscribers.size, bytesIn: session.bytesIn, bytesOut: session.bytesOut,
    chunks: session.chunks, error: session.error.replaceAll(session.key, "[redacted]"),
    diagnostics: session.logs.replaceAll(session.key, "[redacted]").slice(-1800), publishUrl: session.publishUrl,
    liveUrl: "/api/mirror/live",
  };
}

export function getFfmpegAvailable() { return Boolean(resolveFfmpegPath()); }
export function getCurrentMirror() { return registry.currentId ? registry.sessions.get(registry.currentId) ?? null : null; }
export function getMirror(id: string) { return registry.sessions.get(id) ?? null; }
export function getMirrorStats(session: MirrorSession) { return publicView(session); }

export function createMirror(mode: Mode, profile: Profile, mimeType: string, publishUrl: string) {
  const binary = resolveFfmpegPath();
  if (!binary) throw new Error("FFmpeg is unavailable. Install ffmpeg in the server container and retry.");
  const current = getCurrentMirror();
  if (current && (current.state === "waiting" || current.state === "live")) throw new Error("Another live mirror session is already active. Stop it before starting a new one.");
  while (registry.sessions.size >= MAX_SESSIONS) {
    const oldest = registry.sessions.keys().next().value as string | undefined;
    if (!oldest) break;
    const session = registry.sessions.get(oldest);
    if (session && (session.state === "waiting" || session.state === "live")) break;
    registry.sessions.delete(oldest);
  }
  const id = randomUUID();
  const key = randomBytes(18).toString("hex");
  const args = argsFor(mode, profile, key, mimeType);
  const child = spawn(binary, args, { stdio: ["pipe", "pipe", "pipe"] });
  const startedAt = Date.now();
  const session: MirrorSession = {
    id, key, mode, profile, mimeType, state: "waiting", process: child,
    startedAt, lastInputAt: startedAt, bytesIn: 0, bytesOut: 0, chunks: 0,
    error: "", logs: "", logBuffer: "", lastStatusLogAt: startedAt,
    ring: [], ringBytes: 0, subscribers: new Set(), stopping: false, publishUrl,
  };
  if (mode === "rtmp") session.publishUrl = `${publishUrl.replace(/\/$/, "")}/${key}`;
  logSession(session, "session_started", {
    profile,
    ffmpegBinary: binary,
    ffmpegPid: child.pid ?? null,
    listenUrl: mode === "rtmp" ? "rtmp://0.0.0.0:1935/live/[redacted]" : undefined,
    publishUrlTemplate: mode === "rtmp" ? session.publishUrl.replaceAll(key, "[redacted]") : undefined,
    ffmpegArgs: args.map(argument => argument.replaceAll(key, "[redacted]")),
    note: "Publish URL token is intentionally omitted/redacted.",
  });
  child.stdout.on("data", (chunk: Buffer) => broadcast(session, chunk));
  child.stderr.on("data", (chunk: Buffer) => appendFfmpegStderr(session, chunk.toString()));
  child.on("spawn", () => logSession(session, "ffmpeg_process_spawned", { ffmpegPid: child.pid ?? null }));
  child.on("error", error => {
    session.state = "error";
    session.error = error.message;
    logSession(session, "ffmpeg_process_error", { message: error.message });
    closeSubscribers(session);
  });
  child.on("close", (code, signal) => { flushFfmpegStderr(session); markExit(session, code, signal); });
  registry.sessions.set(id, session); registry.currentId = id;
  if (!registry.sweep) {
    registry.sweep = setInterval(() => {
      const now = Date.now();
      for (const item of registry.sessions.values()) {
        if (item.mode === "rtmp" && item.state === "waiting" && now - item.lastStatusLogAt >= 15_000) {
          item.lastStatusLogAt = now;
          logSession(item, "waiting_for_rtmp_publish", { secondsWaiting: Math.floor((now - item.startedAt) / 1000), ffmpegPid: item.process.pid ?? null, bytesOut: item.bytesOut });
        }
        const rtmpWaitExpired = item.mode === "rtmp" && item.state === "waiting" && now - item.lastInputAt > RTMP_WAIT_TIMEOUT_MS;
        if (rtmpWaitExpired) logSession(item, "rtmp_publish_wait_timeout", { secondsWaiting: Math.floor((now - item.startedAt) / 1000), timeoutSeconds: RTMP_WAIT_TIMEOUT_MS / 1000 });
        if (rtmpWaitExpired || (item.mode === "browser" && item.state === "waiting" && now - item.lastInputAt > 90_000) || (item.mode === "browser" && item.state === "live" && now - item.lastInputAt > 60_000)) void stopMirror(item.id);
        if ((item.state === "ended" || item.state === "error") && now - item.lastInputAt > 15 * 60_000) registry.sessions.delete(item.id);
      }
    }, 10_000);
    registry.sweep.unref();
  }
  return session;
}

export async function writeMirrorChunk(session: MirrorSession, chunk: Buffer) {
  if (session.mode !== "browser") throw new Error("This session accepts RTMP input, not browser chunks.");
  if (session.state === "ended" || session.state === "error" || session.stopping) throw new Error("Mirror session has ended.");
  session.lastInputAt = Date.now(); session.bytesIn += chunk.byteLength; session.chunks += 1;
  await new Promise<void>((resolve, reject) => {
    session.process.stdin.write(chunk, error => error ? reject(error) : resolve());
  });
}

export async function stopMirror(id: string) {
  const session = registry.sessions.get(id);
  if (!session) return null;
  if (session.state === "ended" || session.state === "error") return publicView(session);
  session.stopping = true;
  logSession(session, "stop_requested", { state: session.state, bytesOut: session.bytesOut });
  const closed = new Promise<void>(resolve => session.process.once("close", () => resolve()));
  if (session.mode === "browser") {
    try { session.process.stdin.end(); } catch { /* process may already have closed */ }
  } else {
    session.process.kill("SIGTERM");
  }
  let timeout: NodeJS.Timeout | undefined;
  await Promise.race([closed, new Promise<void>(resolve => { timeout = setTimeout(resolve, 2500); })]);
  if (timeout) clearTimeout(timeout);
  if (session.process.exitCode === null) {
    session.process.kill("SIGTERM");
    await Promise.race([closed, new Promise<void>(resolve => setTimeout(resolve, 1000))]);
  }
  if (session.process.exitCode === null) session.process.kill("SIGKILL");
  session.state = "ended"; closeSubscribers(session);
  return publicView(session);
}

export function mirrorReadable(session: MirrorSession) {
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of session.ring) controller.enqueue(new Uint8Array(chunk));
      session.subscribers.add(controller);
    },
    cancel(controller) { session.subscribers.delete(controller as Subscriber); },
  });
}

export function isAllowedProfile(value: unknown): value is Profile { return value === "balanced" || value === "game" || value === "saver"; }
export function publishAddress(requestHost: string, configuredBase = process.env.BRIDGE_PUBLIC_URL || "") {
  try {
    const url = new URL(configuredBase || `http://${requestHost}`);
    return `rtmp://${url.hostname}:${process.env.RTMP_PUBLIC_PORT || "1935"}/live`;
  } catch { return `rtmp://${requestHost.split(":")[0]}:${process.env.RTMP_PUBLIC_PORT || "1935"}/live`; }
}
