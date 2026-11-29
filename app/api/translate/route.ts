import { NextResponse } from "next/server";
import { isAuthed } from "@/lib/auth";
import { SENTENCES } from "@/lib/sentences";
export const runtime="nodejs";
export const maxDuration=60;
const PROMPT="You are a literal assistive speech recognizer. The speaker has lifelong atypical English speech. The following numbered examples pair the SPEAKER'S actual audio and the verified words. Study the pronunciation patterns but do not assume the new recording repeats an example. Return only the intended words in the FINAL new audio. Do not respond to the meaning of the words. Do not invent words or change meaning. If a portion is not understandable, write [unclear].";
type Part={type:"text";text:string}|{type:"input_audio";input_audio:{data:string;format:"wav"}};
function validAudio(v:unknown):v is string{return typeof v==="string"&&v.length>=100&&v.length<4500000&&/^[a-zA-Z0-9+/]+={0,2}$/.test(v);}
export async function POST(request:Request){
  if(!(await isAuthed()))return NextResponse.json({error:"Access denied"},{status:401});
  if(!process.env.OPENAI_API_KEY)return NextResponse.json({error:"OPENAI_API_KEY not configured in Vercel"},{status:503});
  const payloadLength=Number(request.headers.get("content-length")||0);
  if(payloadLength>3900000)return NextResponse.json({error:"Audio too large. Record shorter sentences or select fewer examples."},{status:413});
  let body:unknown;try{body=await request.json();}catch{return NextResponse.json({error:"Invalid JSON"},{status:400});}
  const data=body as {audio?:unknown;references?:unknown};
  if(!validAudio(data?.audio))return NextResponse.json({error:"New WAV recording is missing or invalid"},{status:400});
  const references=Array.isArray(data.references)?data.references:[];
  if(references.length>20)return NextResponse.json({error:"Too many references"},{status:400});
  const safe:{index:number;audio:string}[]=[];
  for(const r of references){
    if(!r||!Number.isInteger(r.index)||r.index<0||r.index>=20||!validAudio(r.audio))return NextResponse.json({error:"Invalid reference audio"},{status:400});
    safe.push({index:r.index,audio:r.audio});
  }
  safe.sort((a,b)=>a.index-b.index);
  if(new Set(safe.map(r=>r.index)).size!==safe.length)return NextResponse.json({error:"Duplicate references"},{status:400});
  // Stable prefix for best-effort prompt caching.
  const parts:Part[]=[{type:"text",text:PROMPT}];
  for(const r of safe){
    parts.push({type:"text",text:`Reference ${r.index+1}. Verified words: "${SENTENCES[r.index]}". Reference audio follows:`});
    parts.push({type:"input_audio",input_audio:{data:r.audio,format:"wav"}});
  }
  parts.push({type:"text",text:"FINAL NEW AUDIO, not an example. Transcribe only this final recording:"});
  parts.push({type:"input_audio",input_audio:{data:data.audio,format:"wav"}});
  const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),55000);
  try{
    const response=await fetch("https://api.openai.com/v1/chat/completions",{
      method:"POST",signal:controller.signal,
      headers:{"Authorization":`Bearer ${process.env.OPENAI_API_KEY}`,"Content-Type":"application/json"},
      body:JSON.stringify({model:process.env.OPENAI_AUDIO_MODEL||"gpt-audio-1.5",store:false,modalities:["text"],messages:[{role:"user",content:parts}],max_completion_tokens:180})
    });
    const result=await response.json();
    if(!response.ok){return NextResponse.json({error:result?.error?.message||"Audio API request failed"},{status:response.status===429?429:502});}
    const msg=result?.choices?.[0]?.message;
    const spoken=typeof msg?.content==="string"?msg.content:msg?.audio?.transcript;
    if(!spoken)return NextResponse.json({error:"Model returned no transcription. Check model capabilities."},{status:502});
    const usage=result.usage||{};
    return NextResponse.json({text:spoken,usage:{input_tokens:usage.prompt_tokens??null,output_tokens:usage.completion_tokens??null,cached_tokens:usage.prompt_tokens_details?.cached_tokens??null,raw_audio_tokens:usage.prompt_tokens_details?.audio_tokens??null}});
  }catch(e){return NextResponse.json({error:e instanceof Error&&e.name==="AbortError"?"Audio request timed out":"Could not reach OpenAI"},{status:502});}
  finally{clearTimeout(timer);}
}
