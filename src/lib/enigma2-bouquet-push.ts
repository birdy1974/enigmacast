import { randomUUID } from "node:crypto";
import { Readable, Writable } from "node:stream";
import { Client, type FileInfo } from "basic-ftp";
import { isPrivateLanIpv4 } from "./lan";
import { buildEnigma2BouquetText } from "./enigma2-service";

const E2_DIRECTORY = "/etc/enigma2";
const INDEX_FILE = "bouquets.tv";
const INDEX_BACKUP = "bouquets.tv.enigmacast-backup";
const MAX_REMOTE_TEXT_BYTES = 512 * 1024;

export type PushChannel = { name: string; url: string };
export type PushBouquetInput = {
  host: string;
  ftpPort: number;
  ftpUsername: string;
  ftpPassword: string;
  webPort: number;
  webAuth: "none" | "basic";
  webUsername: string;
  webPassword: string;
  bouquetName: string;
  slug: string;
  channels: PushChannel[];
};
export type PushBouquetResult = {
  ok: true;
  uploaded: string;
  index: string;
  indexBackup: string | null;
  reloaded: boolean;
  reloadMessage: string;
};

function fileReference(filename: string) {
  return `#SERVICE 1:7:1:0:0:0:0:0:0:0:FROM BOUQUET "${filename}" ORDER BY bouquet`;
}
function mergeBouquetsIndex(existing: string, name: string, filename: string) {
  const lines = existing.replace(/^\uFEFF/, "").split(/\r?\n/);
  while (lines.length && lines[lines.length - 1] === "") lines.pop();
  const service = fileReference(filename);
  const at = lines.findIndex(line => line.includes(`FROM BOUQUET "${filename}"`));
  if (at >= 0) {
    lines[at] = service;
    if (lines[at + 1]?.startsWith("#DESCRIPTION ")) lines[at + 1] = `#DESCRIPTION ${name}`;
    else lines.splice(at + 1, 0, `#DESCRIPTION ${name}`);
  } else {
    if (!lines.some(line => line.startsWith("#NAME "))) lines.unshift("#NAME Bouquets (TV)");
    lines.push(service, `#DESCRIPTION ${name}`);
  }
  return `${lines.join("\n")}\n`;
}
function basename(value: string) { return value.replace(/\\/g, "/").split("/").pop() || value; }
function remoteNames(files: FileInfo[]) { return new Set(files.map(file => basename(file.name))); }

async function readRemoteText(client: Client, filename: string, size: number) {
  if (size > MAX_REMOTE_TEXT_BYTES) throw new Error(`${filename} is unexpectedly large to back up safely.`);
  const chunks: Buffer[] = [];
  let total = 0;
  const sink = new Writable({
    write(chunk: Buffer | string, _encoding, callback) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buffer.byteLength;
      if (total > MAX_REMOTE_TEXT_BYTES) { callback(new Error(`${filename} exceeds the safe backup size.`)); return; }
      chunks.push(buffer);
      callback();
    },
  });
  await client.downloadTo(sink, filename);
  return Buffer.concat(chunks).toString("utf8");
}

async function uploadAtomic(client: Client, filename: string, contents: string, exists: boolean) {
  const temp = `.enigmacast-${randomUUID()}.upload`;
  const bytes = Buffer.from(contents, "utf8");
  await client.uploadFrom(Readable.from([bytes]), temp);
  try {
    // Most Enigma2 FTP servers allow RNTO over an existing file, which keeps
    // the final switch atomic. Fall back to a same-directory swap if needed.
    await client.rename(temp, filename);
    return;
  } catch (firstError) {
    if (!exists) {
      await client.remove(temp, true).catch(() => undefined);
      throw firstError;
    }
    const displaced = `.enigmacast-${randomUUID()}.previous`;
    try { await client.rename(filename, displaced); }
    catch (error) {
      await client.remove(temp, true).catch(() => undefined);
      throw new Error(`Cannot safely replace ${filename}; receiver refused an atomic rename (${error instanceof Error ? error.message : "FTP error"}).`);
    }
    try {
      await client.rename(temp, filename);
    } catch (error) {
      await client.rename(displaced, filename).catch(() => undefined);
      await client.remove(temp, true).catch(() => undefined);
      throw new Error(`Could not install ${filename}; the previous file was restored (${error instanceof Error ? error.message : "FTP error"}).`);
    }
    await client.remove(displaced, true).catch(() => undefined);
  }
}

async function reloadReceiver(input: PushBouquetInput) {
  const headers = new Headers({ Accept: "application/xml, text/xml, application/json, */*" });
  if (input.webAuth === "basic") headers.set("Authorization", `Basic ${Buffer.from(`${input.webUsername}:${input.webPassword}`).toString("base64")}`);
  // Modern OpenWebif exposes JSON under /api/servicelistreload; older builds only
  // answer on /web/servicelistreload. Try the JSON endpoint first, then fall back.
  const endpoints = ["/api/servicelistreload", "/web/servicelistreload"];
  let lastError = "";
  for (const [index, path] of endpoints.entries()) {
    const url = new URL(`http://${input.host}:${input.webPort}${path}`);
    url.searchParams.set("mode", "2");
    try {
      const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000), redirect: "manual", cache: "no-store" });
      if (response.status === 401) return { ok: false, message: "Bouquet files were uploaded, but OpenWebif rejected the reload credentials. Reload bouquets on the receiver or push again with Basic auth enabled." };
      if (response.status === 404 && index < endpoints.length - 1) continue;
      if (!response.ok) return { ok: false, message: `Bouquet files were uploaded, but OpenWebif reload returned HTTP ${response.status}. Reload the receiver's bouquet list manually.` };
      const body = await response.text();
      const rejected = parseReloadResult(body);
      if (rejected === false) {
        return { ok: false, message: `Bouquet files were uploaded, but OpenWebif did not reload the bouquet list${reloadDetail(body)}. Reload the receiver's bouquet list manually.` };
      }
      return { ok: true, message: "OpenWebif reloaded the bouquet list. Open the EnigmaCast bouquet on the receiver, or switch channel and back, if the list was already on screen." };
    } catch (error) {
      lastError = error instanceof Error && error.name === "TimeoutError" ? "OpenWebif reload timed out." : "Could not reach OpenWebif to reload bouquets.";
      if (index >= endpoints.length - 1) break;
    }
  }
  return { ok: false, message: `Bouquet files were uploaded. ${lastError || "Could not reach OpenWebif to reload bouquets."} Reload the receiver's bouquet list manually.` };
}

function parseReloadResult(body: string): boolean | null {
  const text = body.trim();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text) as { result?: unknown; e2state?: unknown };
    const value = parsed.result ?? parsed.e2state;
    if (typeof value === "boolean") return value;
    if (typeof value === "string") return !/^false$/i.test(value.trim());
  } catch { /* fall through to XML */ }
  const xml = text.match(/<e2state>([^<]+)/i)?.[1]?.trim();
  if (xml) return !/^false$/i.test(xml);
  return null;
}

function reloadDetail(body: string) {
  const text = body.trim();
  if (!text) return "";
  try {
    const parsed = JSON.parse(text) as { message?: unknown };
    if (typeof parsed.message === "string" && parsed.message.trim()) return ` (${parsed.message.trim().slice(0, 180)})`;
  } catch { /* XML below */ }
  const message = text.match(/<e2statetext>([^<]+)/i)?.[1]?.trim();
  return message ? ` (${message.slice(0, 180)})` : "";
}

export async function pushBouquetToEnigma2(input: PushBouquetInput): Promise<PushBouquetResult> {
  if (!isPrivateLanIpv4(input.host)) throw new Error("Receiver must use an RFC1918 private IPv4 address (10.x, 172.16–31.x, or 192.168.x). The bridge only pushes to LAN receivers.");
  const client = new Client(15_000);
  client.ftp.verbose = false;
  try {
    await client.access({ host: input.host, port: input.ftpPort, user: input.ftpUsername, password: input.ftpPassword, secure: false });
    await client.cd(E2_DIRECTORY);
    let listing: FileInfo[];
    try { listing = await client.list(); }
    catch { throw new Error(`FTP connected, but could not list ${E2_DIRECTORY}. Check that the receiver allows FTP access to its Enigma2 directory.`); }
    let names = remoteNames(listing);
    const slug = input.slug.toLowerCase();
    const filename = `userbouquet.enigmacast_${slug}.tv`;
    const backup = `${filename}.enigmacast-backup`;
    const bouquetText = buildEnigma2BouquetText(input.bouquetName, input.channels);

    // Save one pre-update copy of this generated bouquet so a bad edit can be
    // restored manually without ever touching other vendors' bouquet files.
    if (names.has(filename)) {
      const current = await readRemoteText(client, filename, listing.find(f => basename(f.name) === filename)?.size ?? 0);
      await uploadAtomic(client, backup, current, names.has(backup));
      names.add(backup);
    }
    await uploadAtomic(client, filename, bouquetText, names.has(filename));
    names.add(filename);

    const currentIndexFile = listing.find(file => basename(file.name) === "bouquets.tv");
    const oldIndex = currentIndexFile ? await readRemoteText(client, INDEX_FILE, currentIndexFile.size) : "#NAME Bouquets (TV)\n";
    // Keep a before-push restore point for the receiver's existing index.
    if (currentIndexFile) await uploadAtomic(client, INDEX_BACKUP, oldIndex, names.has(INDEX_BACKUP));
    const nextIndex = mergeBouquetsIndex(oldIndex, input.bouquetName, filename);
    await uploadAtomic(client, INDEX_FILE, nextIndex, names.has(INDEX_FILE));

    const reload = await reloadReceiver(input);
    return { ok: true, uploaded: filename, index: INDEX_FILE, indexBackup: currentIndexFile ? INDEX_BACKUP : null, reloaded: reload.ok, reloadMessage: reload.message };
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("Receiver must use")) throw error;
    const message = error instanceof Error ? error.message : "Could not push the bouquet to the receiver.";
    throw new Error(`Bouquet push failed: ${message}`);
  } finally {
    client.close();
  }
}
