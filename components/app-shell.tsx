"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity, BookOpen, Clapperboard, Compass, GalleryVerticalEnd, PanelLeftClose, PanelLeftOpen,
  Radio, Settings2, Tv,
} from "lucide-react";

type RouteKey = "stage" | "broadcast" | "library" | "bouquet" | "receivers" | "activity" | "setup" | "settings";
const links: { key: RouteKey; label: string; href: string; icon: typeof Tv }[] = [
  { key: "stage", label: "Stage", href: "/", icon: Tv },
  { key: "broadcast", label: "Broadcast", href: "/broadcast", icon: Radio },
  { key: "library", label: "Library", href: "/library", icon: BookOpen },
  { key: "bouquet", label: "Bouquet studio", href: "/bouquet", icon: Clapperboard },
  { key: "receivers", label: "Receivers", href: "/receivers", icon: GalleryVerticalEnd },
  { key: "activity", label: "Activity", href: "/activity", icon: Activity },
  { key: "setup", label: "Setup guide", href: "/setup", icon: Compass },
  { key: "settings", label: "Configuration", href: "/settings", icon: Settings2 },
];

export function AppShell({ active, bridgeOrigin, children }: { active: RouteKey; bridgeOrigin?: string; children: React.ReactNode }) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    try { setCompact(localStorage.getItem("enigmacast-menu-compact") === "true"); } catch { /* optional preference */ }
  }, []);
  function toggleMenu() {
    setCompact(value => {
      const next = !value;
      try { localStorage.setItem("enigmacast-menu-compact", String(next)); } catch { /* keep state for this visit */ }
      return next;
    });
  }
  const originLabel = bridgeOrigin?.replace(/^https?:\/\//, "") || "Bridge address not set";

  return <div className={`app-shell${compact ? " nav-compact" : ""}`}>
    <aside className="sidebar">
      <Link className="brand" href="/" title="EnigmaCast Stage"><span className="brand-mark"><Tv size={19} strokeWidth={2.2}/></span><span className="brand-copy"><b>EnigmaCast</b><small>LIVE BRIDGE</small></span></Link>
      <div className="nav-caption">CONTROL ROOM</div>
      <nav className="side-nav" aria-label="Main menu">{links.map(({key,label,href,icon:Icon}) => <Link key={key} className={`nav-item${active===key?" selected":""}`} href={href} title={compact?label:undefined} aria-current={active===key?"page":undefined}><Icon/><span className="nav-text">{label}</span>{key==="broadcast"&&<span className="nav-chip">PHONE</span>}</Link>)}</nav>
      <div className="sidebar-bottom"><div className="bridge-card"><div className="bridge-status"><i className="status-dot"/><span className="nav-text">Bridge UI ready</span></div><p className="nav-text">Phone and receiver URL<br/><code>{originLabel}</code></p><Link className="bridge-config" href="/settings"><Settings2 size={13}/><span className="nav-text">Configure bridge</span></Link></div><div className="user"><div className="user-avatar">EC</div><span className="nav-text"><b>Home studio</b><small>Local setup</small></span></div></div>
      <button className="collapse-menu" onClick={toggleMenu} aria-label={compact?"Expand menu":"Collapse menu"} title={compact?"Expand menu":"Collapse menu"}>{compact?<PanelLeftOpen size={16}/>:<PanelLeftClose size={16}/>}<span className="nav-text">{compact?"Expand menu":"Collapse menu"}</span></button>
    </aside>
    <main className="main-content">{children}</main>
    <nav className={`bottom-nav${compact?" compact":""}`} aria-label="Mobile menu">{links.map(({key,label,href,icon:Icon})=><Link key={key} href={href} title={label} className={active===key?"bottom-active":""} aria-current={active===key?"page":undefined}><Icon/><span>{label}</span></Link>)}<button className="mobile-menu-toggle" onClick={toggleMenu} aria-label={compact?"Show menu labels":"Hide menu labels"} title={compact?"Show labels":"Hide labels"}>{compact?<PanelLeftOpen/>:<PanelLeftClose/>}</button></nav>
  </div>;
}
