import { NextRequest,NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { ffmpegTsResponse } from "@/src/lib/ts-stream";

export const runtime="nodejs";export const dynamic="force-dynamic";
function publicAddress(value:string):boolean{
 const ip=value.toLowerCase().split("%")[0];const version=isIP(ip);
 if(version===4){const a=ip.split(".").map(Number);return !(a[0]===0||a[0]===10||a[0]===127||a[0]>=224||a[0]===169&&a[1]===254||a[0]===172&&a[1]>=16&&a[1]<=31||a[0]===192&&a[1]===168||a[0]===100&&a[1]>=64&&a[1]<=127);}
 if(version===6){if(ip.startsWith("::ffff:")){const mapped=ip.slice(7);return isIP(mapped)===4&&publicAddress(mapped)}return !(ip==="::"||ip==="::1"||ip.startsWith("fc")||ip.startsWith("fd")||ip.startsWith("fe8")||ip.startsWith("fe9")||ip.startsWith("fea")||ip.startsWith("feb")||ip.startsWith("ff")||ip.startsWith("2001:db8"));}
 return false;
}
async function validateSource(raw:string){
 if(raw.length>4096)throw new Error("Source URL is too long.");let url:URL;try{url=new URL(raw)}catch{throw new Error("Enter a valid absolute source URL.")}
 if(!["http:","https:"].includes(url.protocol)||url.username||url.password)throw new Error("Only public http(s) source URLs without embedded credentials are allowed.");
 const host=url.hostname.replace(/^\[|\]$/g,"").toLowerCase();if(host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||host.endsWith(".internal"))throw new Error("Local and internal source hosts are blocked.");
 if(isIP(host)){if(!publicAddress(host))throw new Error("Private and link-local source addresses are blocked.");}
 else{let addresses:{address:string;family:number}[];try{addresses=await lookup(host,{all:true,verbatim:true})}catch{throw new Error("The source host could not be resolved.")};if(!addresses.length||addresses.some(item=>!publicAddress(item.address)))throw new Error("Source host must resolve only to public IP addresses.");}
 return url;
}
export async function GET(request:NextRequest){
 const raw=request.nextUrl.searchParams.get("url");if(!raw)return NextResponse.json({error:"Provide a direct public HTTP(S) stream URL."},{status:400});
 let url:URL;try{url=await validateSource(raw)}catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Invalid source URL."},{status:400})}
 const input=["-reconnect","1","-reconnect_streamed","1","-reconnect_delay_max","5","-rw_timeout","15000000","-user_agent","EnigmaCast/1.0","-re","-i",url.href];
 return ffmpegTsResponse(input,message=>console.error(`FFmpeg remote source ${url.hostname}: ${message}`));
}
