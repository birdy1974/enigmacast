import { AppShell } from "@/components/app-shell";
import { BroadcastController } from "@/components/broadcast-controller";
import { AudioLines, CircleAlert, Smartphone, Tv, Wifi } from "lucide-react";

export const metadata = { title: "Broadcast · EnigmaCast" };

export default function BroadcastPage() {
  return <AppShell active="broadcast"><div className="phone-page broadcast-page">
    <div className="phone-hero"><div className="eyebrow">LIVE SOURCE CONTROL</div><h1>Send it to<br/>the big screen.</h1><p>Capture a supported browser screen here, or arm an RTMP listener for a phone streaming app. The bridge converts the feed to MPEG-TS with AAC audio.</p></div>
    <div className="phone-info"><div className="phone-info-icon"><Wifi size={17}/></div><div><b>Bridge ready</b><p>Phone and bridge should be on the same home network. Configure the bridge’s LAN URL in Settings before copying a phone publish address.</p></div></div>
    <BroadcastController/>
    <div className="phone-warning"><CircleAlert size={16}/><p><b>Capture and content limits</b> Browser screen capture needs a secure context and is not consistently available on mobile. Android internal audio depends on Android’s capture policy and the source app. DRM-protected video can be black or silent.</p></div>
    <div className="phone-next"><div className="phone-next-title"><AudioLines size={15}/> Playback path</div><div className="phone-next-flow"><span><Smartphone size={14}/> Phone</span><i/> <span><Wifi size={14}/> Bridge</span><i/> <span><Tv size={14}/> Enigma2</span></div></div>
    <footer className="phone-footer">ENIGMACAST · SCREEN CAPTURE → MPEG-TS + AAC</footer>
  </div></AppShell>;
}
