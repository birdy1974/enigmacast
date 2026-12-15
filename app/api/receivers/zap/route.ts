import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { isPrivateLanIpv4 } from "@/src/lib/lan";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ host:z.string().trim().max(64),port:z.coerce.number().int().min(1).max(65535),username:z.string().max(128).default("root"),password:z.string().max(256).default(""),sRef:z.string().min(8).max(4096),label:z.string().max(128).default("EnigmaCast live") }).strict();

function zapResult(text: string): { ok: boolean | null; message: string } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: null, message: "" };
  try {
    const parsed = JSON.parse(trimmed) as { result?: unknown; message?: unknown };
    const message = typeof parsed.message === "string" ? parsed.message : "";
    if (typeof parsed.result === "boolean") return { ok: parsed.result, message };
    if (typeof parsed.result === "string") return { ok: !/^(false|0)$/i.test(parsed.result.trim()), message };
  } catch { /* XML response below */ }
  const xmlState = trimmed.match(/<e2state>([^<]+)/i)?.[1]?.trim();
  const xmlResult = trimmed.match(/<e2result>([^<]+)/i)?.[1]?.trim();
  const xmlText = trimmed.match(/<e2statetext>([^<]+)/i)?.[1]?.trim() || trimmed.match(/<e2resulttext>([^<]+)/i)?.[1]?.trim() || "";
  const value = xmlState ?? xmlResult;
  if (value === undefined) return { ok: null, message: xmlText };
  return { ok: !/^(false|0)$/i.test(value), message: xmlText };
}

export async function POST(request:NextRequest){
  let body:unknown;try{body=await request.json()}catch{return NextResponse.json({ok:false,error:"Send zap details as JSON."},{status:400})}
  const parsed=schema.safeParse(body);if(!parsed.success)return NextResponse.json({ok:false,error:parsed.error.issues[0]?.message||"Invalid receiver details."},{status:400});
  const {host,port,username,password,sRef,label}=parsed.data;if(!isPrivateLanIpv4(host))return NextResponse.json({ok:false,error:"Receiver address must be an RFC1918 private IPv4 address."},{status:400});
  const headers=new Headers({Accept:"application/xml, text/xml, application/json, */*"});if(password||username)headers.set("Authorization",`Basic ${Buffer.from(`${username}:${password}`).toString("base64")}`);
  const params=new URLSearchParams({sRef,title:label});
  try{
    const response=await fetch(`http://${host}:${port}/web/zap?${params.toString()}`,{headers,signal:AbortSignal.timeout(6000),redirect:"manual",cache:"no-store"});const text=await response.text();
    const result=zapResult(text);const success=response.ok&&result.ok!==false;
    const message=result.ok===false?result.message||"Receiver refused to zap the stream (it may be unavailable, blocked by parental control, or the service reference was rejected).":response.status===401?"Receiver rejected OpenWebif credentials.":result.ok===null?"Receiver did not return a zap confirmation.":`Zap requested: ${label}`;
    return NextResponse.json({ok:success,status:response.status,label,message:success?`Zap requested: ${label}`:message},{status:200});
  }catch(error){const message=error instanceof Error&&error.name==="TimeoutError"?"Receiver did not respond within 6 seconds.":"Could not connect to OpenWebif for zap.";return NextResponse.json({ok:false,error:message},{status:200});}
}
