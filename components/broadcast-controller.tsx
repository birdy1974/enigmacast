"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, AudioLines, Camera, Check, CircleAlert, Copy, Monitor, Radio, ScreenShare, Smartphone, Square, Tv, Wifi } from "lucide-react";
import { addActivity } from "@/src/lib/browser-data";

type Session = { id:string; mode:"browser"|"rtmp"; state:string; publishUrl?:string; liveUrl:string; bytesIn:number; bytesOut:number; viewers:number; elapsedSeconds:number; error?:string; diagnostics?:string };
type Source = "screen"|"camera";
const PROFILE_OPTIONS=[{id:"balanced",label:"Balanced",hint:"Clear picture · default"},{id:"game",label:"Game",hint:"Lower latency"},{id:"saver",label:"Data saver",hint:"Lower bandwidth"}] as const;
function formatBytes(bytes:number){if(!bytes)return "0 B";const units=["B","KB","MB","GB"];const i=Math.min(Math.floor(Math.log(bytes)/Math.log(1024)),units.length-1);return `${(bytes/1024**i).toFixed(i?1:0)} ${units[i]}`;}
function formatTime(total:number){const m=Math.floor(total/60);const s=total%60;return `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}`;}

export function BroadcastController(){
  const [mode,setMode]=useState<"browser"|"rtmp">("browser");const [source,setSource]=useState<Source>("screen");const [profile,setProfile]=useState<(typeof PROFILE_OPTIONS)[number]["id"]>("balanced");const [androidBrowser,setAndroidBrowser]=useState(false);
  useEffect(()=>{const android=/Android/i.test(navigator.userAgent);const displayCapture=Boolean(navigator.mediaDevices?.getDisplayMedia);setAndroidBrowser(android);if(android&&!displayCapture)setMode("rtmp")},[]);
  const [active,setActive]=useState<Session|null>(null);const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [note,setNote]=useState("");const [audioLabel,setAudioLabel]=useState("Waiting for source");const [stats,setStats]=useState({bytesIn:0,bytesOut:0,viewers:0,elapsedSeconds:0});const [capture,setCapture]=useState<MediaStream|null>(null);
  const videoRef=useRef<HTMLVideoElement>(null);const recorderRef=useRef<MediaRecorder|null>(null);const captureStreamsRef=useRef<MediaStream[]>([]);const audioContextRef=useRef<AudioContext|null>(null);const uploadQueue=useRef<Promise<void>>(Promise.resolve());const stopLock=useRef(false);const activeRef=useRef<Session|null>(null);
  useEffect(()=>{activeRef.current=active;},[active]);
  useEffect(()=>{if(videoRef.current&&capture)videoRef.current.srcObject=capture;},[capture]);
  useEffect(()=>{if(!active)return;const timer=window.setInterval(()=>{fetch(`/api/mirror/${active.id}/stats`,{cache:"no-store"}).then(r=>r.ok?r.json():null).then(data=>{if(data){setStats({bytesIn:data.bytesIn||0,bytesOut:data.bytesOut||0,viewers:data.viewers||0,elapsedSeconds:data.elapsedSeconds||0});setActive(current=>current?{...current,...data}:current);}}).catch(()=>undefined);},1500);return()=>window.clearInterval(timer);},[active?.id]);
  useEffect(()=>()=>{for(const stream of captureStreamsRef.current)for(const track of stream.getTracks())track.stop();void audioContextRef.current?.close();},[]);

  function queueChunk(sessionId:string,blob:Blob){
    if(!blob.size)return;
    uploadQueue.current=uploadQueue.current.then(async()=>{
      const response=await fetch(`/api/mirror/${sessionId}/chunk`,{method:"POST",headers:{"Content-Type":blob.type||"application/octet-stream"},body:blob});
      if(!response.ok){const data=await response.json().catch(()=>({}));throw new Error(data.error||`Chunk upload failed (${response.status}).`);}
      const data=await response.json();setStats(current=>({...current,bytesIn:current.bytesIn+blob.size}));
      if(data.chunks===1)setNote("First capture data reached the bridge.");
    }).catch(reason=>{setError(reason instanceof Error?reason.message:"Stream upload stopped.");});
  }

  async function prepareCapture():Promise<MediaStream>{
    if(!navigator.mediaDevices)throw new Error("This browser does not expose capture APIs. Use the Android RTMP option below.");
    let raw:MediaStream;
    if(source==="screen"){
      if(!navigator.mediaDevices.getDisplayMedia)throw new Error("Screen sharing is not supported by this browser. On Android, use the RTMP phone-app option.");
      raw=await navigator.mediaDevices.getDisplayMedia({video:{frameRate:{ideal:30,max:60}},audio:true});
    }else raw=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment",width:{ideal:1280},frameRate:{ideal:30}},audio:true});
    captureStreamsRef.current=[raw];
    const videoTracks=raw.getVideoTracks();if(!videoTracks.length)throw new Error("No video track was provided by the browser.");
    const sourceAudio=raw.getAudioTracks();let mic:MediaStream|null=null;
    if(!sourceAudio.length){try{mic=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false}});captureStreamsRef.current.push(mic);}catch{/* a silent AAC track is still added by the server */}}
    const audioTracks=[...sourceAudio,...(mic?.getAudioTracks()||[])];
    let mixedAudio:MediaStreamTrack[]=[];
    if(audioTracks.length){
      const audioContext=new AudioContext();audioContextRef.current=audioContext;await audioContext.resume();const destination=audioContext.createMediaStreamDestination();
      for(const track of audioTracks){const sourceNode=audioContext.createMediaStreamSource(new MediaStream([track]));sourceNode.connect(destination);}
      mixedAudio=destination.stream.getAudioTracks();setAudioLabel(sourceAudio.length?"Captured source audio":"Microphone fallback");
    }else setAudioLabel("AAC silence fallback · no source audio");
    const combined=new MediaStream([...videoTracks,...mixedAudio]);captureStreamsRef.current.push(combined);
    return combined;
  }

  async function startBrowser(){
    setBusy(true);setError("");setNote("");setStats({bytesIn:0,bytesOut:0,viewers:0,elapsedSeconds:0});let stream:MediaStream|undefined;
    try{
      stream=await prepareCapture();setCapture(stream);
      const candidates=["video/webm;codecs=vp8,opus","video/webm;codecs=vp9,opus","video/webm","video/mp4;codecs=avc1.42E01E,mp4a.40.2","video/mp4"];
      const mimeType=candidates.find(type=>MediaRecorder.isTypeSupported(type));if(!mimeType)throw new Error("This browser cannot record a supported WebM or MP4 stream.");
      const startResponse=await fetch("/api/mirror/start",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"browser",profile,mimeType})});const startData=await startResponse.json();if(!startResponse.ok)throw new Error(startData.error||"Bridge could not start FFmpeg.");
      const session:Session={...startData,mode:"browser"};activeRef.current=session;setActive(session);addActivity("Browser mirror started",`${source} · ${profile}`,"system");setNote("Capture is running. Tune the fixed EnigmaCast live URL from your bouquet.");
      const recorder=new MediaRecorder(stream,{mimeType});recorderRef.current=recorder;recorder.ondataavailable=event=>queueChunk(session.id,event.data);recorder.onerror=()=>setError("The browser capture recorder encountered an error.");
      for(const track of stream.getVideoTracks())track.addEventListener("ended",()=>void stop());
      recorder.start(500);
    }catch(reason){if(stream)for(const track of stream.getTracks())track.stop();captureStreamsRef.current=[];setCapture(null);const message=reason instanceof Error?reason.message:"Could not start capture.";setError(message);setAudioLabel("No audio selected");}
    finally{setBusy(false);}
  }

  async function startRtmp(){
    setBusy(true);setError("");setNote("");setStats({bytesIn:0,bytesOut:0,viewers:0,elapsedSeconds:0});
    try{const response=await fetch("/api/mirror/start",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode:"rtmp",profile})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Could not arm RTMP input.");const session:Session={...data,mode:"rtmp"};activeRef.current=session;setActive(session);addActivity("Android RTMP listener armed",profile,"system");setAudioLabel("Phone app audio · AAC output");setNote("RTMP listener armed. Open your streaming app, paste the publish URL, enable internal audio, and start publishing.");}
    catch(reason){setError(reason instanceof Error?reason.message:"Could not start RTMP listener.");}finally{setBusy(false);}
  }

  async function stop(){
    if(stopLock.current)return;stopLock.current=true;const session=activeRef.current;const recorder=recorderRef.current;
    try{
      if(recorder&&recorder.state!=="inactive")await new Promise<void>(resolve=>{recorder.addEventListener("stop",()=>resolve(),{once:true});recorder.stop();});
      await uploadQueue.current;
      if(session){await fetch(`/api/mirror/${session.id}/stats`,{method:"DELETE"}).catch(()=>undefined);addActivity("Mirror stopped",session.mode,"system");}
    }finally{
      recorderRef.current=null;activeRef.current=null;setActive(null);setCapture(null);for(const stream of captureStreamsRef.current)for(const track of stream.getTracks())track.stop();captureStreamsRef.current=[];await audioContextRef.current?.close().catch(()=>undefined);audioContextRef.current=null;setNote("Mirror stopped.");stopLock.current=false;
    }
  }

  async function copy(value:string){try{await navigator.clipboard.writeText(value);setNote("Copied to clipboard.");}catch{setError("Clipboard permission is unavailable.");}}
  const armed=Boolean(active);
  return <section className="broadcast-console">
    <div className="broadcast-tabs"><button className={mode==="browser"?"broadcast-tab active":"broadcast-tab"} onClick={()=>setMode("browser")} disabled={armed}><Monitor size={15}/>Browser capture</button><button className={mode==="rtmp"?"broadcast-tab active":"broadcast-tab"} onClick={()=>setMode("rtmp")} disabled={armed}><Smartphone size={15}/>Android / RTMP</button></div>
    {androidBrowser&&<div className="android-compat"><Smartphone size={15}/><span><b>Brave on Android is supported for bridge control.</b> Android browsers generally do not expose full-device screen capture/internal audio to web pages. This page will arm the bridge; use an Android RTMP publishing app to capture and send your screen.</span></div>}
    {!armed&&mode==="browser"&&<><div className="capture-source-row"><button className={source==="screen"?"source-choice selected":"source-choice"} onClick={()=>setSource("screen")}><ScreenShare size={15}/>Screen or tab</button><button className={source==="camera"?"source-choice selected":"source-choice"} onClick={()=>setSource("camera")}><Camera size={15}/>Phone camera</button></div><p className="capture-help">Screen and system-audio capture works best in desktop Chrome/Edge over HTTPS. Mobile browser support varies; for Android games, use the RTMP option.</p><div className="profile-select"><label htmlFor="mirror-profile">Quality profile</label><select id="mirror-profile" value={profile} onChange={e=>setProfile(e.target.value as typeof profile)}>{PROFILE_OPTIONS.map(item=><option key={item.id} value={item.id}>{item.label} — {item.hint}</option>)}</select></div><button className="start-broadcast" onClick={startBrowser} disabled={busy}><Monitor size={16}/>{busy?"Requesting capture…":"Start browser capture"}</button></>}
    {!armed&&mode==="rtmp"&&<><div className="rtmp-info"><div className="rtmp-info-icon"><Radio size={17}/></div><div><b>Mirror Android apps with internal audio</b><p>Arm the RTMP listener, then publish from a mobile streaming app such as Larix. Select screen capture and internal audio in that app where Android permits it.</p></div></div><div className="profile-select"><label htmlFor="rtmp-profile">Encoding profile</label><select id="rtmp-profile" value={profile} onChange={e=>setProfile(e.target.value as typeof profile)}>{PROFILE_OPTIONS.map(item=><option key={item.id} value={item.id}>{item.label} — {item.hint}</option>)}</select></div><button className="start-broadcast" onClick={startRtmp} disabled={busy}><Radio size={16}/>{busy?"Arming listener…":"Arm Android RTMP listener"}</button><p className="capture-help">The listener stays armed for up to five minutes while you switch to Larix. Your NAS must publish TCP port 1935 on the home LAN. Never expose this unauthenticated ingest port to the public internet.</p></>}
    {armed&&active&&<div className="active-broadcast"><div className="active-broadcast-header"><span className={`state-pill ${active.state==="live"?"is-live":active.state==="error"?"is-error":"waiting"}`}><i/>{active.state==="live"?"LIVE":active.state==="error"?"ERROR":active.state==="ended"?"ENDED":"ARMED · WAITING"}</span><button className="stop-broadcast" onClick={()=>void stop()}><Square size={13} fill="currentColor"/> Stop</button></div>{mode==="browser"&&<div className="preview-frame"><video ref={videoRef} autoPlay muted playsInline/><span>LOCAL PREVIEW</span></div>}{mode==="rtmp"&&<div className="rtmp-publish"><span className="qr-caption">PUBLISH URL · COPY INTO YOUR PHONE APP</span><code>{active.publishUrl}</code><button onClick={()=>active.publishUrl&&copy(active.publishUrl)}><Copy size={14}/> Copy publish URL</button><div><small>Stream key</small><b>{active.publishUrl?.split("/").pop()}</b></div></div>}<div className="stream-telemetry"><div><small>{active.mode==="rtmp"?"SOURCE":"IN"}</small><b>{active.mode==="rtmp"?"RTMP":formatBytes(stats.bytesIn)}</b></div><div><small>TS OUT</small><b>{formatBytes(stats.bytesOut)}</b></div><div><small>VIEWERS</small><b>{stats.viewers}</b></div><div><small>UPTIME</small><b>{formatTime(stats.elapsedSeconds)}</b></div></div><div className="audio-state"><AudioLines size={14}/>{audioLabel} · server always muxes AAC audio</div>{(active.error||active.diagnostics)&&<details className="mirror-diagnostics"><summary>FFmpeg diagnostics</summary>{active.error&&<b>{active.error}</b>}{active.diagnostics&&<pre>{active.diagnostics}</pre>}{active.mode==="rtmp"&&<small>Tokens are redacted from diagnostics. RTMP source byte counts are not currently exposed; use TS OUT and this state for activity.</small>}</details>}<div className="url-copy-row"><span>TV stream URL</span><code>{active.liveUrl}</code><button onClick={()=>copy(active.liveUrl)} aria-label="Copy live URL"><Copy size={13}/></button></div><p className="capture-help">Add this stable URL to an Enigma2 bouquet as service type 4097. The stream becomes available after the first video/audio data arrives.</p></div>}
    {error&&<div className="broadcast-error"><CircleAlert size={15}/><span>{error}</span></div>}{note&&<div className="broadcast-note"><Check size={14}/><span>{note}</span></div>}
    <div className="broadcast-audio-note"><AudioLines size={14}/><span><b>Audio check:</b> the bridge always emits an AAC stereo PID. If Android/browser audio capture is blocked, you’ll get silent AAC rather than a video-only transport stream.</span></div>
    <div className="broadcast-guide-mini"><div><Activity size={14}/>Quick flow</div><p>Start or arm here → verify bytes/Audio state → add the TV stream URL to a bouquet → tune it on the receiver.</p></div>
  </section>;
}
