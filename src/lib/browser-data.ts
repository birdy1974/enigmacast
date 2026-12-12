export type MediaItem = { id: string; title: string; url: string; streamUrl: string; kind: "stream" | "upload"; createdAt: string; sizeBytes?: number; fileName?: string; durationSeconds?: number | null; hasAudio?: boolean; audioCodec?: string; resolution?: string | null };
export type BouquetChannel = { id: string; name: string; url: string };
export type BouquetItem = { id: string; name: string; slug: string; channels: BouquetChannel[]; createdAt: string };
export type ReceiverItem = { id: string; name: string; host: string; port: number; username: string; online?: boolean; model?: string; checkedAt?: string; lastError?: string };
export type ActivityItem = { id: string; message: string; detail: string; at: string; type: "media" | "bouquet" | "receiver" | "system" };

const EVENT_NAME = "enigmacast:local-data-change";
export function readList<T>(key: string): T[] {
  try {
    const value = localStorage.getItem(key);
    const parsed: unknown = value ? JSON.parse(value) : [];
    return Array.isArray(parsed) ? parsed as T[] : [];
  } catch { return []; }
}
export function writeList<T>(key: string, value: T[]) {
  localStorage.setItem(key, JSON.stringify(value));
  window.dispatchEvent(new Event(EVENT_NAME));
}
export function makeId() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
export function addActivity(message: string, detail: string, type: ActivityItem["type"]) {
  const current = readList<ActivityItem>("enigmacast-activity-v1");
  current.unshift({ id: makeId(), message, detail, at: new Date().toISOString(), type });
  writeList("enigmacast-activity-v1", current.slice(0, 100));
}
export function dataChangeEventName() { return EVENT_NAME; }
export function readableDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(date);
}
export function safeHttpUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch { return ""; }
}
export function makeSlug(value: string) {
  return value.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "bouquet";
}
