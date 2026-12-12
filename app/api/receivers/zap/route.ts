import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isPrivateLanIpv4 } from "@/src/lib/lan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ host:z.string().trim().max(64),port:z.coerce.number().int().min(1).max(65535),username:z.string().max(128).default("root"),password:z.string().max(256).default(""),sRef:z.string().min(8).max(4096),label:z.string().max(128).default("EnigmaCast live") }).strict();
export async function POST(request:NextRequest){
  let body:unknown;try{body=await request.json()}catch{return NextResponse.json({ok:false,error:"Send zap details as JSON."},{status:400})}
  const parsed=schema.safeParse(body);if(!parsed.success)return NextResponse.json({ok:false,error:parsed.error.issues[0]?.message||"Invalid receiver details."},{status:400});
  const {host,port,username,password,sRef,label}=parsed.data;if(!isPrivateLanIpv4(host))return NextResponse.json({ok:false,error:"Receiver address must be an RFC1918 private IPv4 address."},{status:400});
  const headers=new Headers({Accept:"application/xml, text/xml, application/json, */*"});if(password||username)headers.set("Authorization",`Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`);
  const params=new URLSearchParams({sRef});
  try{
    const response=await fetch(`http://${host}:${port}/web/zap?${params.toString()}`,{headers,signal:AbortSignal.timeout(6000),redirect:"manual",cache:"no-store"});const text=await response.text();
    const result=text.match(/<e2result>([^<]+)/i)?.[1]?.trim();const success=response.ok&&result!=="0";
    return NextResponse.json({ok:success,status:response.status,label,message:success?`Zap requested: ${label}`:response.status===401?"Receiver rejected OpenWebif credentials.":"Receiver did not accept the zap request."},{status:200});
  }catch(error){const message=error instanceof Error&&error.name==="TimeoutError"?"Receiver did not respond within 6 seconds.":"Could not connect to OpenWebif for zap.";return NextResponse.json({ok:false,error:message},{status:200});}
}
