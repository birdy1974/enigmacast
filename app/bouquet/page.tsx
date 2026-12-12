"use client";

import { useEffect, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { useLocalList } from "@/components/use-local-list";
import { addActivity, BouquetChannel, BouquetItem, makeId, makeSlug, MediaItem, safeHttpUrl } from "@/src/lib/browser-data";
import { Cast, Check, ChevronDown, Download, FilePlus2, ListMusic, Plus, Trash2 } from "lucide-react";

function serviceUrl(url: string) { return url.replace(/:/g,"%3a").replace(/\?/g,"%3f").replace(/=/g,"%3d").replace(/&/g,"%26"); }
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
  useEffect(()=>{try{const value=JSON.parse(localStorage.getItem("enigmacast-media-v1")||"[]");if(Array.isArray(value))setLibrary(value as MediaItem[])}catch{}setLibraryReady(true)},[]);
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
    const text=kind==="tv"?bouquetText(bouquet):`#NAME Bouquets (TV)\n#SERVICE 1:7:1:0:0:0:0:0:0:0:FROM BOUQUET "userbouquet.${bouquet.slug}.tv" ORDER BY bouquet\n`;
    const blob=new Blob([text],{type:"text/plain;charset=utf-8"});const href=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=href;anchor.download=kind==="tv"?`userbouquet.${bouquet.slug}.tv`:"bouquets.tv";anchor.click();URL.revokeObjectURL(href);addActivity("Bouquet file exported",`${bouquet.name} · ${kind.toUpperCase()}`,"bouquet");setNotice(`Downloaded ${kind.toUpperCase()} export for ${bouquet.name}.`);
  }
  function removeBouquet(bouquet:BouquetItem){save(items.filter(item=>item.id!==bouquet.id));addActivity("Bouquet deleted",bouquet.name,"bouquet");}
  function removeChannel(bouquet:BouquetItem,id:string){updateBouquet(bouquet.id,item=>({...item,channels:item.channels.filter(channel=>channel.id!==id)}));addActivity("Channel removed from bouquet",bouquet.name,"bouquet");}

  return <AppShell active="bouquet"><div className="workspace-page">
    <div className="workspace-top"><div><div className="eyebrow">ENIGMA2 CHANNEL LISTS</div><h1>Bouquet studio</h1><p>Create and export Enigma2 bouquet files from direct stream URLs.</p></div><span className="count-chip">{items.length} {items.length===1?"BOUQUET":"BOUQUETS"}</span></div>
    <section className="workspace-card"><div className="workspace-card-head"><div className="workspace-card-icon"><FilePlus2 size={17}/></div><div><h2>Create a bouquet</h2><p>Give the group a name; add channels after it is created.</p></div></div><form className="inline-create-form" onSubmit={createBouquet}><input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. EnigmaCast Live" maxLength={64}/><button className="primary-btn"><Plus size={15}/> Create bouquet</button></form>{error&&<div className="workspace-error">{error}</div>}{notice&&<div className="workspace-notice"><Check size={14}/>{notice}</div>}</section>
    {!loaded?<div className="workspace-card empty-state">Loading bouquets…</div>:items.length===0?<div className="workspace-card empty-state"><div className="empty-icon"><ListMusic size={23}/></div><b>No bouquets yet</b><p>Create a bouquet, add direct Enigma2-compatible stream URLs, then download a .tv file.</p></div>:<div className="bouquet-stack">{items.map(bouquet=><article className="workspace-card bouquet-card" key={bouquet.id}><div className="bouquet-heading"><div className="workspace-card-icon"><ListMusic size={17}/></div><div className="bouquet-heading-text"><h2>{bouquet.name}</h2><p>userbouquet.{bouquet.slug}.tv · {bouquet.channels.length} channel{bouquet.channels.length===1?"":"s"}</p></div><button className="small-action danger-action" onClick={()=>removeBouquet(bouquet)} title="Delete bouquet"><Trash2 size={14}/></button></div>
      <details className="channel-editor"><summary><Plus size={14}/> Add a channel <ChevronDown size={13}/></summary><div className="channel-form"><input placeholder="Channel name" value={channelForms[bouquet.id]?.name||""} onChange={e=>setChannelForms({...channelForms,[bouquet.id]:{...channelForms[bouquet.id],name:e.target.value,url:channelForms[bouquet.id]?.url||""}})}/><input type="url" placeholder="http(s) stream URL" value={channelForms[bouquet.id]?.url||""} onChange={e=>setChannelForms({...channelForms,[bouquet.id]:{...channelForms[bouquet.id],name:channelForms[bouquet.id]?.name||"",url:e.target.value}})}/><button className="outline-action" onClick={()=>addChannel(bouquet)}>Add URL</button></div>{libraryReady&&library.length>0&&<div className="library-bouquet-items"><span>From your library</span>{library.map(media=><button key={media.id} type="button" className="outline-action" onClick={()=>addLibraryItem(bouquet,media)}><Plus size={13}/>{media.title}</button>)}</div>}</details>
      {bouquet.channels.length>0?<div className="channel-list">{bouquet.channels.map((channel,index)=><div className="channel-row" key={channel.id}><span className="channel-number">{String(index+1).padStart(2,"0")}</span><span className="channel-info"><b>{channel.name}</b><small>{channel.url}</small></span><button className="small-action danger-action" onClick={()=>removeChannel(bouquet,channel.id)} title="Remove channel"><Trash2 size={13}/></button></div>)}</div>:<div className="no-channels">No channels in this bouquet yet.</div>}
      <div className="export-actions"><button className="outline-action" onClick={()=>addLiveMirror(bouquet)}><Cast size={14}/>Add live mirror</button><button className="outline-action" onClick={()=>download(bouquet,"tv")} disabled={!bouquet.channels.length}><Download size={14}/> Download .tv</button><button className="outline-action" onClick={()=>download(bouquet,"index")}><Download size={14}/> Index snippet</button><button className="preview-action" onClick={()=>{navigator.clipboard.writeText(bouquetText(bouquet)).then(()=>setNotice("Bouquet text copied."),()=>setNotice("Copy failed."))}}>Copy bouquet text</button></div>
    </article>)}</div>}
    <div className="workspace-disclaimer">Exports are Enigma2 text files using service type 4097. Library items point at the bridge's H.264/AAC MPEG-TS stream URL; keep the bridge and receiver on a reachable LAN.</div>
  </div></AppShell>;
}
