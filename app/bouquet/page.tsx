"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { useLocalList } from "@/components/use-local-list";
import { addActivity, BouquetChannel, BouquetItem, makeId, makeSlug, MediaItem, ReceiverItem, safeHttpUrl } from "@/src/lib/browser-data";
import { Cast, Check, ChevronDown, CircleAlert, Download, FilePlus2, ListMusic, Plus, Router, Trash2, Upload, X } from "lucide-react";

function serviceUrl(url: string) { return url.replace(/:/g,"%3a").replace(/\?/g,"%3f").replace(/=/g,"%3d").replace(/&/g,"%26").replace(/#/g,"%23"); }
function bouquetText(bouquet: BouquetItem) {
  const lines = [`#NAME ${bouquet.name}`];
  for (const [index, channel] of bouquet.channels.entries()) {
    const sid = (100 + index).toString(16).toUpperCase();
    lines.push(`#SERVICE 4097:0:1:${sid}:0:0:0:0:0:0:0:${serviceUrl(channel.url)}`, `#DESCRIPTION ${channel.name}`);
  }
  return `${lines.join("\n")}\n`;
}

export default function BouquetPage() {
  const {items,loaded,save}=useLocalList<BouquetItem>("enigmacast-bouquets-v1");
  const [name,setName]=useState("");
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const [channelForms,setChannelForms]=useState<Record<string,{name:string;url:string}>>({});
  const [library,setLibrary]=useState<MediaItem[]>([]);
  const [libraryReady,setLibraryReady]=useState(false);
  const [receivers,setReceivers]=useState<ReceiverItem[]>([]);
  const [pushTarget,setPushTarget]=useState<BouquetItem|null>(null);
  const [receiverId,setReceiverId]=useState("");
  const [ftpPort,setFtpPort]=useState("21");const [ftpUsername,setFtpUsername]=useState("root");const [ftpPassword,setFtpPassword]=useState("");
  const [webAuth,setWebAuth]=useState<"none"|"basic">("none");const [webUsername,setWebUsername]=useState("root");const [webPassword,setWebPassword]=useState("");
  const [pushBusy,setPushBusy]=useState(false);const [pushReport,setPushReport]=useState<{ok:boolean;uploaded?:string;index?:string;indexBackup?:string|null;reloaded?:boolean;reloadMessage?:string;error?:string}|null>(null);
  useEffect(()=>{try{const value=JSON.parse(localStorage.getItem("enigmacast-media-v1")||"[]");if(Array.isArray(value))setLibrary(value as MediaItem[])}catch{}try{const saved=JSON.parse(localStorage.getItem("enigmacast-receivers-v1")||"[]");if(Array.isArray(saved)){setReceivers(saved as ReceiverItem[]);if(saved[0]){setReceiverId(saved[0].id);setWebUsername(saved[0].username||"root")}}}catch{}setLibraryReady(true)},[]);
  function createBouquet(event:React.FormEvent){
    event.preventDefault();const clean=name.trim();if(!clean){setError("Give the bouquet a name first.");return;}
    const slug=makeSlug(clean);const bouquet:BouquetItem={id:makeId(),name:clean,slug,channels:[],createdAt:new Date().toISOString()};
    save([bouquet,...items]);addActivity("Bouquet created",clean,"bouquet");setName("");setError("");setNotice(`Created “${clean}”.`);
  }
  function updateBouquet(id:string,fn:(item:BouquetItem)=>BouquetItem){save(items.map(item=>item.id===id?fn(item):item));}
  function addChannel(bouquet:BouquetItem){
    const form=channelForms[bouquet.id]||{name:"",url:""};const url=safeHttpUrl(form.url);
    if(!url){setError("Channel URL must be a valid http(s) URL.");return;}
    const label=form.name.trim()||(()=>{try{return new URL(url).hostname}catch{return "IPTV channel"}})();
    const channel:BouquetChannel={id:makeId(),name:label,url};updateBouquet(bouquet.id,item=>({...item,channels:[...item.channels,channel]}));addActivity("Channel added to bouquet",`${label} · ${bouquet.name}`,"bouquet");setChannelForms({...channelForms,[bouquet.id]:{name:"",url:""}});setNotice(`Added “${label}” to ${bouquet.name}.`);setError("");
  }
  function addLibraryItem(bouquet:BouquetItem,media:MediaItem){
    const url=media.streamUrl||media.url;if(bouquet.channels.some(channel=>channel.url===url)){setNotice(`${media.title} is already in ${bouquet.name}.`);return;}
    const channel:BouquetChannel={id:makeId(),name:media.title,url};updateBouquet(bouquet.id,item=>({...item,channels:[...item.channels,channel]}));addActivity("Library item added to bouquet",`${media.title} · ${bouquet.name}`,"bouquet");setNotice(`Added “${media.title}” to ${bouquet.name}.`);
  }
  function addLiveMirror(bouquet:BouquetItem){
    let base=window.location.origin;try{base=localStorage.getItem("enigmacast-bridge-origin")||base}catch{};const normalizedBase=base.endsWith("/")?base.slice(0,-1):base;const url=`${normalizedBase}/api/mirror/live`;
    if(bouquet.channels.some(channel=>channel.url===url)){setNotice("This bouquet already has the live mirror channel.");return;}
    const channel:BouquetChannel={id:makeId(),name:"EnigmaCast · Phone mirror",url};updateBouquet(bouquet.id,item=>({...item,channels:[...item.channels,channel]}));addActivity("Live mirror channel added",bouquet.name,"bouquet");setNotice(`Added the stable live URL to ${bouquet.name}.`);
  }
  function download(bouquet:BouquetItem,kind:"tv"|"index"){ 
    const text=kind==="tv"?bouquetText(bouquet):`#NAME Bouquets (TV)\n#SERVICE 1:7:1:0:0:0:0:0:0:0:FROM BOUQUET "userbouquet.enigmacast_${bouquet.slug}.tv" ORDER BY bouquet\n`;
    const blob=new Blob([text],{type:"text/plain;charset=utf-8"});const href=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=href;anchor.download=kind==="tv"?`userbouquet.enigmacast_${bouquet.slug}.tv`:"bouquets.tv";anchor.click();URL.revokeObjectURL(href);addActivity("Bouquet file exported",`${bouquet.name} · ${kind.toUpperCase()}`,"bouquet");setNotice(`Downloaded ${kind.toUpperCase()} export for ${bouquet.name}.`);
  }
  function openPush(bouquet:BouquetItem){setPushTarget(bouquet);setPushReport(null);setFtpPassword("");setWebPassword("");const first=receivers[0];setReceiverId(first?.id||"");setWebUsername(first?.username||"root");}
  function closePush(){if(pushBusy)return;setPushTarget(null);setPushReport(null);setFtpPassword("");setWebPassword("");}
  async function pushBouquet(){
    if(!pushTarget)return;const receiver=receivers.find(item=>item.id===receiverId);if(!receiver){setPushReport({ok:false,error:"Add a receiver profile in Receivers, then try again."});return;}
    setPushBusy(true);setPushReport(null);
    try{const response=await fetch("/api/receivers/push-bouquet",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({host:receiver.host,ftpPort:Number(ftpPort),ftpUsername,ftpPassword,webPort:receiver.port,webAuth,webUsername,webPassword,bouquetName:pushTarget.name,slug:pushTarget.slug,channels:pushTarget.channels.map(channel=>({name:channel.name,url:channel.url}))})});const data=await response.json();if(!response.ok)throw new Error(data.error||"Bouquet push failed.");setPushReport(data);addActivity(data.reloaded?"Bouquet pushed to Enigma2":"Bouquet uploaded; reload pending",`${pushTarget.name} → ${receiver.name} · ${data.uploaded}`,"bouquet");}catch(reason){const failure=reason instanceof Error?reason.message:"Could not push the bouquet.";setPushReport({ok:false,error:failure});addActivity("Bouquet push failed",`${pushTarget.name} · ${failure}`,"bouquet");}finally{setFtpPassword("");setWebPassword("");setPushBusy(false);}
  }
  function removeBouquet(bouquet:BouquetItem){save(items.filter(item=>item.id!==bouquet.id));addActivity("Bouquet deleted",bouquet.name,"bouquet");}
  function removeChannel(bouquet:BouquetItem,id:string){updateBouquet(bouquet.id,item=>({...item,channels:item.channels.filter(channel=>channel.id!==id)}));addActivity("Channel removed from bouquet",bouquet.name,"bouquet");}

  return <AppShell active="bouquet"><div className="workspace-page">
    <div className="workspace-top"><div><div className="eyebrow">ENIGMA2 CHANNEL LISTS</div><h1>Bouquet studio</h1><p>Create and export Enigma2 bouquet files from direct stream URLs.</p></div><span className="count-chip">{items.length} {items.length===1?"BOUQUET":"BOUQUETS"}</span></div>
    <section className="workspace-card"><div className="workspace-card-head"><div className="workspace-card-icon"><FilePlus2 size={17}/></div><div><h2>Create a bouquet</h2><p>Give the group a name; add channels after it is created.</p></div></div><form className="inline-create-form" onSubmit={createBouquet}><input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. EnigmaCast Live" maxLength={64}/><button className="primary-btn"><Plus size={15}/> Create bouquet</button></form>{error&&<div className="workspace-error">{error}</div>}{notice&&<div className="workspace-notice"><Check size={14}/>{notice}</div>}</section>
    {!loaded?<div className="workspace-card empty-state">Loading bouquets…</div>:items.length===0?<div className="workspace-card empty-state"><div className="empty-icon"><ListMusic size={23}/></div><b>No bouquets yet</b><p>Create a bouquet, add direct Enigma2-compatible stream URLs, then download a .tv file.</p></div>:<div className="bouquet-stack">{items.map(bouquet=><article className="workspace-card bouquet-card" key={bouquet.id}><div className="bouquet-heading"><div className="workspace-card-icon"><ListMusic size={17}/></div><div className="bouquet-heading-text"><h2>{bouquet.name}</h2><p>userbouquet.enigmacast_{bouquet.slug}.tv · {bouquet.channels.length} channel{bouquet.channels.length===1?"":"s"}</p></div><button className="small-action danger-action" onClick={()=>removeBouquet(bouquet)} title="Delete bouquet"><Trash2 size={14}/></button></div>
      <details className="channel-editor"><summary><Plus size={14}/> Add a channel <ChevronDown size={13}/></summary><div className="channel-form"><input placeholder="Channel name" value={channelForms[bouquet.id]?.name||""} onChange={e=>setChannelForms({...channelForms,[bouquet.id]:{...channelForms[bouquet.id],name:e.target.value,url:channelForms[bouquet.id]?.url||""}})}/><input type="url" placeholder="http(s) stream URL" value={channelForms[bouquet.id]?.url||""} onChange={e=>setChannelForms({...channelForms,[bouquet.id]:{...channelForms[bouquet.id],name:channelForms[bouquet.id]?.name||"",url:e.target.value}})}/><button className="outline-action" onClick={()=>addChannel(bouquet)}>Add URL</button></div>{libraryReady&&library.length>0&&<div className="library-bouquet-items"><span>From your library</span>{library.map(media=><button key={media.id} type="button" className="outline-action" onClick={()=>addLibraryItem(bouquet,media)}><Plus size={13}/>{media.title}</button>)}</div>}</details>
      {bouquet.channels.length>0?<div className="channel-list">{bouquet.channels.map((channel,index)=><div className="channel-row" key={channel.id}><span className="channel-number">{String(index+1).padStart(2,"0")}</span><span className="channel-info"><b>{channel.name}</b><small>{channel.url}</small></span><button className="small-action danger-action" onClick={()=>removeChannel(bouquet,channel.id)} title="Remove channel"><Trash2 size={13}/></button></div>)}</div>:<div className="no-channels">No channels in this bouquet yet.</div>}
      <div className="export-actions"><button className="outline-action" onClick={()=>addLiveMirror(bouquet)}><Cast size={14}/>Add live mirror</button><button className="outline-action push-bouquet-action" onClick={()=>openPush(bouquet)} disabled={!bouquet.channels.length}><Upload size={14}/> Push to Enigma2</button><button className="outline-action" onClick={()=>download(bouquet,"tv")} disabled={!bouquet.channels.length}><Download size={14}/> Download .tv</button><button className="outline-action" onClick={()=>download(bouquet,"index")}><Download size={14}/> Index snippet</button><button className="preview-action" onClick={()=>{navigator.clipboard.writeText(bouquetText(bouquet)).then(()=>setNotice("Bouquet text copied."),()=>setNotice("Copy failed."))}}>Copy bouquet text</button></div>
    </article>)}</div>}
    <div className="workspace-disclaimer">Exports are Enigma2 text files using service type 4097. Library items point at the bridge's H.264/AAC MPEG-TS stream URL; keep the bridge and receiver on a reachable LAN.</div>
  </div>
  {pushTarget&&<div className="modal-backdrop push-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)closePush()}}><section className="pair-modal push-modal" role="dialog" aria-modal="true" aria-labelledby="push-title"><button className="modal-close" onClick={closePush} aria-label="Close push dialog" disabled={pushBusy}><X size={18}/></button><div className="modal-kicker">ENIGMA2 FTP DELIVERY</div><h2 id="push-title">Push “{pushTarget.name}” to a receiver</h2><p className="modal-lede">Uploads the bouquet over LAN FTP, backs up the existing bouquets index, preserves other bouquet entries, then asks OpenWebif to reload bouquets.</p>
    {receivers.length===0?<div className="workspace-error"><Router size={15}/><span>Add a receiver profile first. <Link href="/receivers" onClick={closePush}>Open Receivers →</Link></span></div>:<>
    <label className="push-field"><span>Enigma2 receiver</span><select value={receiverId} onChange={event=>{const selected=receivers.find(item=>item.id===event.target.value);setReceiverId(event.target.value);if(selected)setWebUsername(selected.username||"root")}}>{receivers.map(receiver=><option key={receiver.id} value={receiver.id}>{receiver.name} · {receiver.host}:{receiver.port}</option>)}</select></label>
    <div className="push-fields-grid"><label className="push-field"><span>FTP port</span><input type="number" min="1" max="65535" value={ftpPort} onChange={event=>setFtpPort(event.target.value)}/></label><label className="push-field"><span>FTP username</span><input value={ftpUsername} onChange={event=>setFtpUsername(event.target.value)} autoComplete="username"/></label><label className="push-field push-wide"><span>FTP password <small>required by your receiver</small></span><input type="password" value={ftpPassword} onChange={event=>setFtpPassword(event.target.value)} autoComplete="current-password" placeholder="Used for this push only"/></label></div>
    <label className="push-field"><span>OpenWebif reload authentication</span><select value={webAuth} onChange={event=>setWebAuth(event.target.value as "none"|"basic")}><option value="none">No authentication</option><option value="basic">HTTP Basic authentication</option></select></label>
    {webAuth==="basic"&&<div className="push-fields-grid"><label className="push-field"><span>Web username</span><input value={webUsername} onChange={event=>setWebUsername(event.target.value)}/></label><label className="push-field"><span>Web password</span><input type="password" value={webPassword} onChange={event=>setWebPassword(event.target.value)} autoComplete="current-password"/></label></div>}
    <div className="push-safety-note"><CircleAlert size={15}/><span>FTP sends credentials unencrypted, so use this only on your trusted home LAN. EnigmaCast never saves these passwords. It writes <code>userbouquet.enigmacast_{pushTarget.slug}.tv</code> and keeps a <code>bouquets.tv.enigmacast-backup</code> restore copy.</span></div>
    {pushReport&&<div className={pushReport.ok?pushReport.reloaded?"push-result success":"push-result warning":"push-result failure"}>{pushReport.ok?<Check size={16}/>:<CircleAlert size={16}/>}<div><b>{pushReport.ok?pushReport.reloaded?"Bouquet pushed and receiver reloaded":"Bouquet files uploaded":"Push failed"}</b><p>{pushReport.ok?pushReport.reloadMessage:pushReport.error}</p>{pushReport.ok&&<small>Uploaded {pushReport.uploaded}{pushReport.indexBackup?` · backed up as ${pushReport.indexBackup}`:""}</small>}</div></div>}
    <div className="push-modal-actions"><button className="modal-secondary" onClick={closePush} disabled={pushBusy}>Cancel</button><button className="modal-primary" onClick={()=>void pushBouquet()} disabled={pushBusy||!receivers.length||!pushTarget.channels.length}><Upload size={14}/>{pushBusy?"Pushing bouquet…":"Push bouquet and reload"}</button></div>
    </>}</section></div>}
  </AppShell>;
}
