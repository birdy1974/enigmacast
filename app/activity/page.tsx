"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/app-shell";
import { useLocalList } from "@/components/use-local-list";
import { ActivityItem, writeList, readableDate } from "@/src/lib/browser-data";
import { Activity, BookOpen, Clapperboard, Radio, Trash2, Tv } from "lucide-react";

const icons={media:BookOpen,bouquet:Clapperboard,receiver:Tv,system:Radio};
export default function ActivityPage(){
  const {items,loaded}=useLocalList<ActivityItem>("enigmacast-activity-v1");const [filter,setFilter]=useState("all");
  const filtered=useMemo(()=>filter==="all"?items:items.filter(item=>item.type===filter),[items,filter]);
  function clear(){if(window.confirm("Clear the activity log in this browser?"))writeList("enigmacast-activity-v1",[]);}
  return <AppShell active="activity"><div className="workspace-page">
    <div className="workspace-top"><div><div className="eyebrow">LOCAL EVENT HISTORY</div><h1>Activity</h1><p>Recent changes made in this browser profile.</p></div><button className="outline-action" onClick={clear} disabled={!items.length}><Trash2 size={14}/> Clear history</button></div>
    <div className="activity-filters">{["all","media","bouquet","receiver","system"].map(key=><button key={key} className={filter===key?"filter-active":""} onClick={()=>setFilter(key)}>{key[0].toUpperCase()+key.slice(1)}</button>)}</div>
    {!loaded?<div className="workspace-card empty-state">Loading activity…</div>:filtered.length===0?<div className="workspace-card empty-state"><div className="empty-icon"><Activity size={24}/></div><b>No activity yet</b><p>Add a library link, create or export a bouquet, or test a receiver to populate this log.</p><div className="empty-links"><Link href="/library">Library</Link><Link href="/bouquet">Bouquet studio</Link><Link href="/receivers">Receivers</Link></div></div>:<div className="workspace-card activity-list">{filtered.map(item=>{const Icon=icons[item.type]||Radio;return <article className="activity-row" key={item.id}><div className="activity-icon"><Icon size={15}/></div><div className="activity-copy"><b>{item.message}</b><span>{item.detail}</span></div><time>{readableDate(item.at)}</time></article>})}</div>}
    <div className="workspace-disclaimer">Activity is currently stored in this browser’s local storage. It is not yet a server-wide audit log.</div>
  </div></AppShell>;
}
