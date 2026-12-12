"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { ArrowLeft, Check, CircleAlert, Database, ExternalLink, Globe2, Radio, Save, Settings2, Volume2 } from "lucide-react";

type Config = { publicBaseUrl: string; deviceLabel: string; defaultMode: "live" | "direct"; audioCodec: "aac" | "mp2"; audioBitrateKbps: number };
const fallback: Config = { publicBaseUrl: "", deviceLabel: "EnigmaCast bridge", defaultMode: "live", audioCodec: "aac", audioBitrateKbps: 160 };
function originOnly(value: string) {
  try { const url = new URL(value.trim()); return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.origin : ""; }
  catch { return ""; }
}

export default function SettingsPage() {
  const [config, setConfig] = useState<Config>(fallback);
  const [loading, setLoading] = useState(true);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let savedOrigin = "";
    try { savedOrigin = localStorage.getItem("enigmacast-bridge-origin") || ""; } catch { /* storage is optional */ }
    const fallbackOrigin = originOnly(savedOrigin || window.location.origin);
    fetch("/api/settings", { cache: "no-store" }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Settings could not be loaded.");
      setDatabaseReady(true);
      setConfig({ ...fallback, ...body, publicBaseUrl: originOnly(savedOrigin || body.publicBaseUrl || fallbackOrigin) || fallbackOrigin });
    }).catch(() => {
      setDatabaseReady(false);
      setConfig({ ...fallback, publicBaseUrl: fallbackOrigin });
    }).finally(() => setLoading(false));
  }, []);

  const pairingUrl = useMemo(() => `${originOnly(config.publicBaseUrl) || config.publicBaseUrl}/broadcast?channel=phone-live`, [config.publicBaseUrl]);
  const qrSrc = `/api/qr?text=${encodeURIComponent(pairingUrl)}`;
  const previewHost = /\.e2b\.app$/.test(new URL(originOnly(config.publicBaseUrl) || "http://localhost").hostname);

  function update<K extends keyof Config>(key: K, value: Config[K]) {
    setConfig(previous => ({ ...previous, [key]: value }));
    setDirty(true);
    setMessage("");
    setError("");
  }

  async function save() {
    const base = originOnly(config.publicBaseUrl);
    if (!base) { setError("Enter a valid http(s) origin, with no path, query, or credentials."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const response = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...config, publicBaseUrl: base }) });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Settings could not be saved.");
      const normalized = { ...config, ...body.settings, publicBaseUrl: base } as Config;
      setConfig(normalized); setDirty(false); setDatabaseReady(true);
      try { localStorage.setItem("enigmacast-bridge-origin", base); } catch { /* server setting remains saved */ }
      setMessage("Configuration saved to PostgreSQL.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Settings could not be saved.");
    } finally { setSaving(false); }
  }

  return <AppShell active="settings" bridgeOrigin={config.publicBaseUrl}><div className="settings-page">
    <header className="settings-top"><Link href="/" className="back-link"><ArrowLeft size={15}/> Back to Stage</Link><div className="settings-brand"><span className="brand-mark"><Settings2 size={18}/></span><span><b>EnigmaCast</b><small>CONFIGURATION</small></span></div><span className={`db-badge ${databaseReady ? "db-on" : "db-off"}`}><Database size={12}/>{databaseReady ? "DATABASE CONNECTED" : "DATABASE OFFLINE"}</span></header>
    <div className="settings-main"><div className="eyebrow">BRIDGE PREFERENCES</div><h1>Configuration</h1><p className="settings-lede">Set the address your phone and Enigma2 receiver can reach, then choose the stream defaults for this bridge.</p>
      {!databaseReady && !loading && <div className="settings-alert"><CircleAlert size={16}/><span>PostgreSQL is not connected. You can review the form, but server-wide settings save once the app is running with Docker Compose.</span></div>}
      <section className="settings-card"><div className="settings-card-head"><div className="settings-card-icon"><Globe2 size={17}/></div><div><h2>Bridge address</h2><p>Used in phone pairing QR codes and stream links.</p></div></div><label className="settings-label" htmlFor="baseUrl">Public base URL</label><div className="settings-input-row"><input id="baseUrl" value={config.publicBaseUrl} onChange={event => update("publicBaseUrl", event.target.value)} placeholder="http://192.168.1.50:3333" disabled={loading}/><button type="button" className="detect-button" onClick={() => update("publicBaseUrl", window.location.origin)}>Use this address</button></div><div className="settings-help">Use your NAS/server LAN origin (for example, http://192.168.1.50:3333). Do not add a path or trailing slash.</div>{previewHost && <div className="settings-alert compact"><CircleAlert size={14}/><span>Current origin is a temporary preview, not an address your home devices can normally reach.</span></div>}<label className="settings-label" htmlFor="deviceLabel">Bridge label</label><input className="settings-input" id="deviceLabel" value={config.deviceLabel} maxLength={64} onChange={event => update("deviceLabel", event.target.value)} placeholder="Living room bridge" disabled={loading}/></section>
      <section className="settings-card"><div className="settings-card-head"><div className="settings-card-icon"><Radio size={17}/></div><div><h2>Stream defaults</h2><p>Initial preferences for future channel and ingest features.</p></div></div><div className="settings-fields"><div><label className="settings-label" htmlFor="mode">Default playback mode</label><select id="mode" value={config.defaultMode} onChange={event => update("defaultMode", event.target.value as Config["defaultMode"])} disabled={loading}><option value="live">Live / real-time</option><option value="direct">Direct file playback</option></select><div className="settings-help">Live mode keeps media synchronized for viewers joining mid-stream.</div></div><div><label className="settings-label" htmlFor="codec">Target audio codec</label><select id="codec" value={config.audioCodec} onChange={event => update("audioCodec", event.target.value as Config["audioCodec"])} disabled={loading}><option value="aac">AAC stereo — recommended</option><option value="mp2">MP2 stereo — legacy receivers</option></select><div className="settings-help">Final codec compatibility depends on the Enigma2 image and player.</div></div></div><label className="settings-label" htmlFor="bitrate">Audio bitrate <b>{config.audioBitrateKbps} kbps</b></label><input className="range-input" type="range" min="64" max="320" step="16" id="bitrate" value={config.audioBitrateKbps} onChange={event => update("audioBitrateKbps", Number(event.target.value))} disabled={loading}/><div className="range-ends"><span>64 kbps</span><span>320 kbps</span></div></section>
      <section className="settings-card qr-settings"><div className="settings-card-head"><div className="settings-card-icon"><Volume2 size={17}/></div><div><h2>Phone pairing QR</h2><p>Scan to open the Broadcast page from a phone on your network.</p></div></div><div className="qr-settings-row"><div className="settings-qr"><img src={qrSrc} alt="Pair phone with EnigmaCast"/></div><div className="qr-settings-info"><span className="qr-caption">PAIRING DESTINATION</span><code>{pairingUrl}</code><p>The QR opens the bridge UI. The receiver’s eventual bouquet stream is a separate URL and is not embedded in this pairing code.</p><a href={qrSrc} download="enigmacast-phone-pairing.png" className="download-link">Download QR PNG <ExternalLink size={13}/></a></div></div></section>
      {error && <div className="settings-alert error-alert"><CircleAlert size={15}/><span>{error}</span></div>}{message && <div className="settings-success"><Check size={15}/>{message}</div>}
      <div className="settings-savebar"><span>{dirty ? "Unsaved changes" : "Settings are up to date"}</span><button className="primary-btn" onClick={save} disabled={loading || saving || !dirty}>{saving ? "Saving…" : <><Save size={14}/> Save configuration</>}</button></div>
      <div className="settings-disclaimer">Receiver credentials and OpenWebif connection settings will be configured separately in Receivers. This settings page does not enable streaming by itself.</div>
    </div>
  </div></AppShell>;
}
