import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { COOKIE_NAME, isAuthed, sessionToken } from "@/lib/auth";
export const runtime="nodejs";
export async function GET(){return NextResponse.json({authenticated:await isAuthed()});}
export async function POST(req:Request){
  let code="";try{code=String((await req.json()).code||"");}catch{return NextResponse.json({error:"Invalid request"},{status:400});}
  const correct=process.env.ACCESS_CODE||"";
  if(!correct||!process.env.AUTH_SECRET||process.env.AUTH_SECRET.length<32)return NextResponse.json({error:"Server authentication not configured"},{status:503});
  const a=Buffer.from(code);const b=Buffer.from(correct);
  if(a.length!==b.length||!timingSafeEqual(a,b))return NextResponse.json({error:"Invalid access code"},{status:401});
  const res=NextResponse.json({ok:true});
  res.cookies.set(COOKIE_NAME,sessionToken(),{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"strict",path:"/",maxAge:60*60*24*7});
  return res;
}
export async function DELETE(){const res=NextResponse.json({ok:true});res.cookies.set(COOKIE_NAME,"",{path:"/",maxAge:0});return res;}
