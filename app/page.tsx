"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import {
  Activity, Bell, Cast, Check, ChevronDown, CircleHelp, Clapperboard,
  Copy, Download, ExternalLink, Film, Gauge, Link2, Monitor, Radio,
  Router, Settings2, Signal, Smartphone, Tv, Wifi, X,
} from "lucide-react";

const DEFAULT_LAN = "http://192.168.1.50:3333";
type MirrorSnapshot = {
  id: string;
  mode: "browser" | "rtmp";
  state: "waiting" | "live" | "ended" | "error";
  bytesOut: number;
  viewers: number;
  error?: string;
};

function cleanOrigin(value: string) {
  try {
    const url = new URL(value.trim());
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return "";
    return url.origin;
  } catch { return ""; }
}

export default function StagePage() {
  const [pairOpen, setPairOpen] = useState(false);
  const [bridgeOrigin, setBridgeOrigin] = useState(process.env.NEXT_PUBLIC_BRIDGE_URL || DEFAULT_LAN);
  const [draftOrigin, setDraftOrigin] = useState(bridgeOrigin);
  const [saved, setSaved] = useState(false);
  const [toast, setToast] = useState("");
  const [mirror, setMirror] = useState<MirrorSnapshot | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const stageVideoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    let stored = "";
    try { stored = localStorage.getItem("enigmacast-bridge-origin") || ""; } catch { /* use server/browser defaults */ }
    const env = process.env.NEXT_PUBLIC_BRIDGE_URL;
    const initial = cleanOrigin(stored || env || window.location.origin) || DEFAULT_LAN;
    setBridgeOrigin(initial);
    setDraftOrigin(initial);
    if (!stored) {
      fetch("/api/settings", { cache: "no-store" }).then(response => response.ok ? response.json() : null).then(data => {
        const configured = typeof data?.publicBaseUrl === "string" ? cleanOrigin(data.publicBaseUrl) : "";
        if (configured) { setBridgeOrigin(configured); setDraftOrigin(configured); }
      }).catch(() => undefined);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const refreshStatus = async () => {
      try {
        const response = await fetch("/api/mirror/status", { cache: "no-store" });
        if (!response.ok) throw new Error("Bridge status request failed.");
        const data = await response.json();
        if (active) {
          setMirror(data.session ?? null);
          setStatusLoaded(true);
        }
      } catch {
        if (active) setStatusLoaded(true);
      }
    };
    void refreshStatus();
    const timer = window.setInterval(() => void refreshStatus(), 2000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);

  const liveSessionId = mirror?.state === "live" ? mirror.id : null;
  const [playerMessage, setPlayerMessage] = useState("");
  useEffect(() => {
    const video = stageVideoRef.current;
    if (!liveSessionId || !video) { setPlayerMessage(""); return; }

    let cancelled = false;
    let player: { destroy: () => void } | null = null;
    setPlayerMessage("Connecting to live output…");
    void import("mpegts.js").then(({ default: mpegts }) => {
      if (cancelled) return;
      if (!mpegts.isSupported()) {
        setPlayerMessage("Live preview playback isn’t supported in this browser. The TV stream is still available.");
        return;
      }
      const instance = mpegts.createPlayer(
        { type: "mpegts", isLive: true, url: "/api/mirror/live" },
        { enableWorker: false, enableStashBuffer: false, isLive: true, liveBufferLatencyChasing: true },
      );
      player = instance;
      instance.attachMediaElement(video);
      instance.on(mpegts.Events.ERROR, (_type: string, detail: string) => {
        if (!cancelled) setPlayerMessage(`Preview playback error${detail ? `: ${detail}` : "."}`);
      });
      instance.load();
      void Promise.resolve(instance.play()).catch(() => {
        if (!cancelled) setPlayerMessage("Tap the video play button to start the preview.");
      });
    }).catch(() => {
      if (!cancelled) setPlayerMessage("Could not load the live preview player.");
    });

    return () => {
      cancelled = true;
      player?.destroy();
    };
  }, [liveSessionId]);

  const pairUrl = useMemo(() => `${bridgeOrigin}/broadcast?channel=phone-live`, [bridgeOrigin]);
  const qrUrl = useMemo(() => `/api/qr?text=${encodeURIComponent(pairUrl)}`, [pairUrl]);
  const isPreviewHost = /\.e2b\.app$/.test(new URL(bridgeOrigin).hostname);
  const isLive = mirror?.state === "live";
  const isWaiting = mirror?.state === "waiting";
  const hasError = mirror?.state === "error";
  const bridgeState = isLive ? "LIVE" : hasError ? "ERROR" : isWaiting ? "ARMED" : statusLoaded ? "SETUP" : "CHECKING";
  const bridgeNote = isLive ? `${mirror?.mode === "rtmp" ? "RTMP" : "Browser"} source · MPEG-TS output` : isWaiting ? "Listener armed · waiting for media" : hasError ? "Last stream ended with an error" : statusLoaded ? "No active stream" : "Reading bridge status…";
  const stageLabel = isLive ? "LIVE" : hasError ? "STREAM ERROR" : isWaiting ? "ARMED · WAITING" : statusLoaded ? "WAITING FOR SOURCE" : "CHECKING BRIDGE";
  const toastMessage = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2300);
  };

  async function saveBridge() {
    const normalized = cleanOrigin(draftOrigin);
    if (!normalized) { toastMessage("Enter a valid http:// or https:// origin"); return; }
    setBridgeOrigin(normalized);
    setDraftOrigin(normalized);
    try { localStorage.setItem("enigmacast-bridge-origin", normalized); } catch { /* QR still updates for this page */ }
    try {
      const response = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ publicBaseUrl: normalized }) });
      if (!response.ok) throw new Error("database unavailable");
      toastMessage("Bridge address saved to server settings");
    } catch { toastMessage("Updated this browser; start Compose to save server-wide"); }
    setSaved(true);
    window.setTimeout(() => setSaved(false), 1800);
  }

  async function copy(text: string, label: string) {
    try { await navigator.clipboard.writeText(text); toastMessage(`${label} copied`); }
    catch { toastMessage("Clipboard access unavailable in this browser"); }
  }

  return (
    <AppShell active="stage" bridgeOrigin={bridgeOrigin}>

        <header className="topbar"><div className="breadcrumb">Control room <span>/</span> <b>Stage</b></div><div className="top-actions"><span className="connection"><i className="status-dot"/>Bridge page ready</span><button className="icon-btn" aria-label="Help" onClick={() => setPairOpen(true)}><CircleHelp size={16}/></button><button className="primary-btn" onClick={() => setPairOpen(true)}><Smartphone size={15}/> Pair phone</button></div></header>
        <div className="title-row"><div><div className="eyebrow">YOUR HOME BROADCAST DESK</div><h1>Good evening.</h1><p>Pair your phone, send a live feed to the bridge, then tune in from Enigma2.</p></div><button className="date-pill">Setup preview <ChevronDown size={13}/></button></div>

        <section className="metrics">
          <Metric icon={<Radio/>} title="Bridge state" value={bridgeState} note={bridgeNote}/>
          <Metric icon={<Tv/>} title="Enigma2 receiver" value="Not configured" note="Add receiver LAN address" noteClass="neutral"/>
          <Metric icon={<Signal/>} title="Live viewers" value={String(mirror?.viewers ?? 0)} note="TV + browser previews"/>
          <Metric icon={<Film/>} title="Media library" value="Ready to build" note="Upload or add a source" noteClass="neutral"/>
        </section>

        <section className="main-grid">
          <article className="panel onair-panel">
            <div className="panel-heading"><div className="panel-title"><span className="title-icon"><Monitor size={15}/></span>Live stage</div><span className={`state-pill ${isLive ? "is-live" : hasError ? "is-error" : "waiting"}`}><i/>{stageLabel}</span></div>
            <div className={`stage-screen${isLive ? " stage-screen-live" : ""}`}>
              <div className="screen-grid"/>
              {isLive && liveSessionId ? <>
                <video ref={stageVideoRef} className="stage-video" autoPlay muted playsInline controls onPlaying={() => setPlayerMessage("")} onError={() => setPlayerMessage("The browser couldn’t decode the live preview. The TV stream may still work.")}/>
                {playerMessage && <div className="stage-player-message" role="status">{playerMessage}</div>}
              </> : <div className="screen-content">
                <div className="screen-icon"><Cast size={27}/></div>
                <div className="screen-head">{isWaiting ? "Waiting for media" : hasError ? "Stream ended with an error" : statusLoaded ? "Your next broadcast starts here" : "Checking bridge status…"}</div>
                <p>{isWaiting ? "The listener is armed. Start a publisher from the Broadcast page." : hasError ? (mirror?.error || "Check the Broadcast page for diagnostics.") : statusLoaded ? "Arm a phone or browser source from Broadcast to see the live feed here." : "Loading the current stream state from the bridge."}</p>
                {!isWaiting && <Link className="screen-cta" href="/broadcast"><Radio size={15}/> Open Broadcast</Link>}
              </div>}
              <div className="screen-foot"><span><i className="tiny-dot"/>{isLive ? `LIVE INPUT · ${mirror?.mode === "rtmp" ? "RTMP" : "BROWSER"}` : isWaiting ? "LISTENER ARMED" : "NO LIVE INPUT"}</span><span>BRIDGE · {bridgeOrigin.replace(/^https?:\/\//, "")}</span></div>
            </div>
            <div className="output-strip"><div><small>LIVE OUTPUT</small><b>{isLive ? "Streaming" : isWaiting ? "Armed" : "Not started"}</b></div><div><small>VIDEO</small><b>H.264</b></div><div><small>AUDIO</small><b className="green-text">AAC stereo</b></div><div><small>TV DELIVERY</small><b>MPEG-TS</b></div></div>
          </article>
          <div className="right-stack">
            <article className="panel receiver-panel"><div className="panel-heading"><div className="panel-title"><span className="title-icon"><Router size={15}/></span>Enigma2 receiver</div><Link className="link-btn" href="/receivers">Manage receivers</Link></div><div className="receiver-placeholder"><div className="receiver-glyph"><Tv size={19}/></div><div><b>Receiver setup</b><p>Add your Enigma2 box and run a real OpenWebif connectivity test.</p></div></div><Link className="outline-wide" href="/receivers">Configure receiver <ExternalLink size={13}/></Link><div className="receiver-note"><Wifi size={12}/> Keep the receiver and bridge on your home network.</div></article>
            <article className="panel pairing-panel"><div className="panel-heading"><div className="panel-title"><span className="title-icon"><Smartphone size={15}/></span>Phone pairing</div><span className="small-label">READY</span></div><div className="pairing-content"><div className="mini-qr"><img src={qrUrl} alt="QR code to open EnigmaCast Broadcast on a phone"/></div><div><b>Scan to open Broadcast</b><p>Opens the phone setup page at this bridge address.</p><button className="text-button" onClick={() => setPairOpen(true)}>Open pairing options <span>→</span></button></div></div></article>
          </div>
        </section>

        <section className="lower-grid">
          <article className="panel setup-panel"><div className="panel-heading"><div className="panel-title"><span className="title-icon"><Gauge size={15}/></span>How phone-to-TV works</div><span className="small-label">3 STEPS</span></div><div className="steps"><Step number="01" icon={<Smartphone/>} title="Pair your phone" text="Scan the QR code while on the same network."/><Step number="02" icon={<Radio/>} title="Start a source" text="Use supported browser capture or a phone streaming app."/><Step number="03" icon={<Tv/>} title="Tune the TV" text="The receiver opens a bridge stream from its bouquet."/></div></article>
          <article className="panel caution-panel"><div className="panel-heading"><div className="panel-title"><span className="title-icon amber-icon"><Signal size={15}/></span>Network check</div><span className="small-label">IMPORTANT</span></div><p className="caution-copy">The QR code must point to an address your phone can reach. For a home deployment, use the NAS or server’s <b>LAN IP</b>, not localhost or a temporary preview URL.</p><button className="outline-wide" onClick={() => setPairOpen(true)}>Set bridge address <Settings2 size={13}/></button></article>
        </section>
        <footer className="footer-note"><span>ENIGMACAST · BRIDGE UI FOUNDATION</span><span>QR opens the phone page; Enigma2 will tune a bouquet stream.</span></footer>


      {pairOpen && <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setPairOpen(false); }}><section className="pair-modal" role="dialog" aria-modal="true" aria-labelledby="pair-title"><button className="modal-close" onClick={() => setPairOpen(false)} aria-label="Close"><X size={18}/></button><div className="modal-kicker">PHONE PAIRING</div><h2 id="pair-title">Connect your phone</h2><p className="modal-lede">Scan this QR code with your phone camera. It opens the EnigmaCast Broadcast page, where you’ll configure a live source.</p><div className="qr-frame"><img src={qrUrl} alt="Scan to open the EnigmaCast Broadcast page"/></div><div className="pair-url"><span>{pairUrl}</span><button aria-label="Copy pairing link" onClick={() => copy(pairUrl, "Pairing link")}><Copy size={14}/></button></div><label className="field-label" htmlFor="bridge-origin">Bridge base URL</label><div className="origin-row"><input id="bridge-origin" value={draftOrigin} onChange={e => setDraftOrigin(e.target.value)} placeholder="http://192.168.1.50:3333"/><button className="save-btn" onClick={saveBridge}>{saved ? <Check size={15}/> : "Save"}</button></div>{isPreviewHost && <div className="warning-box"><Signal size={14}/><span>This is a temporary preview address. Your phone may not reach it from home Wi-Fi. Set the bridge’s LAN URL after deploying on your NAS, for example <code>http://192.168.1.50:3333</code>.</span></div>}<div className="modal-actions"><button className="modal-secondary" onClick={() => copy(pairUrl, "Pairing link")}><Copy size={14}/> Copy link</button><a className="modal-secondary" href={qrUrl} download="enigmacast-phone-pairing.png"><Download size={14}/> Download QR</a><Link className="modal-primary" href="/broadcast" onClick={() => setPairOpen(false)}>Open Broadcast <ExternalLink size={14}/></Link></div><div className="modal-foot"><Check size={13}/> QR contains only the bridge URL and channel hint — no password or receiver credentials.</div></section></div>}
      {toast && <div className="toast"><Check size={14}/>{toast}</div>}
    </AppShell>
  );
}

function Metric({icon,title,value,note,noteClass}:{icon:React.ReactNode;title:string;value:string;note:string;noteClass?:string}) { return <article className="metric panel"><div className="metric-head"><span>{title}</span><i>{icon}</i></div><strong>{value}</strong><small className={noteClass}>{note}</small></article>; }
function Step({number,icon,title,text}:{number:string;icon:React.ReactNode;title:string;text:string}) { return <div className="step"><span className="step-number">{number}</span><div className="step-icon">{icon}</div><div><b>{title}</b><p>{text}</p></div></div>; }
