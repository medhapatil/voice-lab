"use client";
import { useEffect, useRef, useState } from "react";
import { SENTENCES } from "@/lib/sentences";
import { allRecordings, eraseAll, eraseRecording, saveRecording, type Recording } from "@/lib/storage";
import { asBase64, toWav } from "@/lib/audio";

export default function Home() {
  const [authed,setAuthed]=useState<boolean|null>(null);
  const [code,setCode]=useState("");
  const [tab,setTab]=useState<"train"|"translate">("train");
  const [items,setItems]=useState<Recording[]>([]);
  const [index,setIndex]=useState(0);
  const [recording,setRecording]=useState(false);
  const [processing,setProcessing]=useState(false);
  const [preview,setPreview]=useState<Blob|null>(null);
  const [mode,setMode]=useState<"baseline"|"personalized">("personalized");
  const [text,setText]=useState("");
  const [usage,setUsage]=useState<{input_tokens:number|null;output_tokens:number|null;cached_tokens:number|null;raw_audio_tokens:number|null;model:string;estimated_cost_usd:number|null;cost_note:string}|null>(null);
  const [error,setError]=useState("");
  const [info,setInfo]=useState("");
  const recorder=useRef<MediaRecorder|null>(null);
  const stream=useRef<MediaStream|null>(null);
  const chunks=useRef<Blob[]>([]);
  const [working,setWorking]=useState(false);
  const [confirmConsent,setConfirmConsent]=useState(false);

  const refresh=async()=>{try{setItems(await allRecordings());}catch{setError("Local storage unavailable. Try regular Safari/Chrome rather than private browsing.");}};
  useEffect(()=>{fetch("/api/auth").then(r=>r.json()).then(x=>setAuthed(!!x.authenticated)).catch(()=>setAuthed(false));void refresh();return ()=>{stream.current?.getTracks().forEach(t=>t.stop());window.speechSynthesis?.cancel();};},[]);
  const saved=items.find(x=>x.index===index);
  const urlRef=useRef<string|null>(null);
  const [playUrl,setPlayUrl]=useState("");
  useEffect(()=>{if(urlRef.current)URL.revokeObjectURL(urlRef.current);const blob=preview||(tab==="train"?saved?.audio:null);if(blob){const url=URL.createObjectURL(blob);urlRef.current=url;setPlayUrl(url);}else{setPlayUrl("");urlRef.current=null;}return()=>{if(urlRef.current){URL.revokeObjectURL(urlRef.current);urlRef.current=null;}};},[preview,index,saved?.audio,tab]);

  async function signIn(){setWorking(true);setError("");try{const r=await fetch("/api/auth",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code})});const d=await r.json();if(!r.ok)throw Error(d.error||"Unable to sign in");setAuthed(true);setCode("");}catch(e){setError(e instanceof Error?e.message:"Unable to sign in");}finally{setWorking(false);}}
  async function start(){
    setError("");setInfo("");setPreview(null);
    try{
      if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==="undefined")throw Error("This browser does not support microphone recording.");
      const s=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
      stream.current=s;chunks.current=[];
      const preferred=["audio/webm;codecs=opus","audio/mp4","audio/webm"].find(t=>MediaRecorder.isTypeSupported(t));
      const r=new MediaRecorder(s,preferred?{mimeType:preferred}:undefined);recorder.current=r;
      r.ondataavailable=e=>{if(e.data.size)chunks.current.push(e.data);};
      r.onerror=()=>{setError("Recording failed");cleanup();};
      r.onstop=async()=>{
        setProcessing(true);
        try{
          const source=new Blob(chunks.current,{type:r.mimeType});
          const wav=await toWav(source);
          if(wav.size>850000)throw Error("Recording too long. Please keep it below roughly 20 seconds.");
          setPreview(wav);
        }catch(e){setError(e instanceof Error?e.message:"Audio conversion failed");}
        finally{cleanup();setProcessing(false);}
      };
      r.start();setRecording(true);
    }catch(e){setError(e instanceof Error?e.message:"Microphone permission failed");cleanup();}
  }
  function cleanup(){stream.current?.getTracks().forEach(t=>t.stop());stream.current=null;recorder.current=null;setRecording(false);}
  function stop(){if(recorder.current?.state==="recording")recorder.current.stop();}
  async function save(){if(!preview)return;setWorking(true);setError("");try{await saveRecording(index,preview);await refresh();setPreview(null);setIndex(i=>Math.min(19,i+1));setInfo("Recording saved on this device.");}catch{setError("Unable to save recording.");}finally{setWorking(false);}}
  async function remove(){setWorking(true);try{await eraseRecording(index);await refresh();setPreview(null);}catch{setError("Could not delete recording.");}finally{setWorking(false);}}
  async function clearAll(){if(!window.confirm("Delete all 20 recordings from this device?"))return;await eraseAll();await refresh();setPreview(null);setInfo("All local recordings deleted.");}
  async function translate(){
    if(!preview){setError("Record a new sentence first.");return;}
    if(!confirmConsent){setError("Confirm that the speaker consents to sending audio to OpenAI.");return;}
    setWorking(true);setError("");setInfo("");setUsage(null);
    try{
      const references=mode==="personalized"?items.sort((a,b)=>a.index-b.index):[];
      const refEncoded=await Promise.all(references.map(async r=>({index:r.index,audio:await asBase64(r.audio)})));
      const body=JSON.stringify({audio:await asBase64(preview),references:refEncoded});
      if(body.length>3850000)throw Error("The recordings exceed the request limit. Try 5 or 10 shorter references.");
      const r=await fetch("/api/translate",{method:"POST",headers:{"Content-Type":"application/json"},body});
      const d=await r.json();
      if(!r.ok)throw Error(d.error||"Translation failed.");
      setText(d.text||"");setUsage(d.usage||null);
    }catch(e){setError(e instanceof Error?e.message:"Translation failed.");}
    finally{setWorking(false);}
  }
  function speak(){if(!text.trim())return;if(!("speechSynthesis" in window)){setError("Speech playback unavailable in this browser.");return;}window.speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(text);u.lang="en-US";u.rate=.95;window.speechSynthesis.speak(u);}
  if(authed===null)return <main className="wrap"><p className="muted">Opening Llama…</p></main>;
  if(!authed)return <main className="wrap"><header className="logo">Llama</header><p className="eyebrow">Voice Lab</p><p className="muted">Private speech recognition experiment</p><section className="card stack"><h1 className="h2">Welcome</h1><p className="muted">Enter the private access code configured in Vercel.</p><input className="field" type="password" autoComplete="off" value={code} onChange={e=>setCode(e.target.value)} placeholder="Access code"/><button className="primary" disabled={working||!code} onClick={signIn}>Unlock Llama</button>{error&&<p className="error" role="alert">{error}</p>}</section></main>;
  return <main className="wrap">
    <header className="header"><span className="logo">Llama</span><button className="outline small" onClick={async()=>{await fetch("/api/auth",{method:"DELETE"});setAuthed(false);}}>Lock</button></header>
    <p className="eyebrow">Voice Lab</p><p className="muted">Your words, understood.</p>
    {tab==="train"?<>
      <div className="row"><div><p className="eyebrow">Voice training</p><h1 className="h2">Sentence {index+1} of 20</h1></div><span className="success">{items.length}/20 saved</span></div>
      <div className="progress"><div className="bar" style={{width:`${items.length/20*100}%`}}/></div>
      <section className="paper"><p className="small">Read aloud, naturally</p><div className="big">{SENTENCES[index]}</div></section>
      <div className="center"><button className={`mic ${recording?"live":""}`} disabled={processing||working} aria-label={recording?"Stop recording":"Start recording"} onClick={recording?stop:start}>{recording?"■":"🎙"}</button><p className="muted">{recording?"Recording — tap to stop":processing?"Preparing audio…":"Tap to record"}</p></div>
      {playUrl&&<div className="card"><p className="muted">{preview?"New recording ready":saved?"Saved recording":""}</p><audio controls src={playUrl}/>{preview&&<button className="primary" style={{width:"100%"}} disabled={working} onClick={save}>Save & continue</button>}</div>}
      <div className="row" style={{marginTop:20}}><button className="outline" disabled={index===0||recording} onClick={()=>{setIndex(i=>i-1);setPreview(null);}}>Previous</button><button className="outline" disabled={index===19||recording} onClick={()=>{setIndex(i=>i+1);setPreview(null);}}>Next sentence</button></div>
      {saved&&!preview&&<button className="outline" style={{marginTop:15}} onClick={remove}>Delete this recording</button>}
      <button className="outline" style={{display:"block",marginTop:24}} disabled={!items.length} onClick={clearAll}>Delete all voice recordings</button>
      <p className="note">Recordings stay in this browser until you delete them or browser storage is cleared. They do not sync to other phones.</p>
    </>:<>
      <p className="eyebrow">Speech interpretation</p><h1 className="h2">Speak freely</h1><p className="muted">{items.length} training examples saved on this device</p>
      <section className="card stack"><div className="row"><label htmlFor="mode">Recognition mode</label><select id="mode" className="field" style={{width:"auto",maxWidth:"65%"}} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="baseline">Baseline</option><option value="personalized">Personalized</option></select></div><p className="note">{mode==="personalized"?"All saved references are sent with the new recording. Caching is best effort.":"Only the new recording is sent."}</p>
      <button className={`mic ${recording?"live":""}`} onClick={recording?stop:start} disabled={working||processing} aria-label={recording?"Stop recording":"Start recording"}>{recording?"■":"🎙"}</button><p className="muted center">{recording?"Recording — tap to stop":processing?"Preparing audio…":"Tap to record a new sentence"}</p>
      {preview&&<audio controls src={playUrl}/>}
      <label className="small"><input type="checkbox" checked={confirmConsent} onChange={e=>setConfirmConsent(e.target.checked)}/> The speaker agrees to sending the selected recordings to OpenAI for interpretation.</label>
      <button className="primary" disabled={!preview||working||recording||!confirmConsent} onClick={translate}>{working?"Interpreting…":"Interpret speech"}</button></section>
      {text&&<section className="paper"><p className="small">AI interpretation — review before speaking</p><textarea aria-label="Interpreted speech" value={text} onChange={e=>setText(e.target.value)}/><div className="row"><button className="primary" onClick={speak}>▶ Speak aloud</button><button className="outline" style={{color:"#172b30",borderColor:"#93a7a0"}} onClick={()=>window.speechSynthesis.cancel()}>Stop</button></div></section>}
      {usage&&<details className="card" open><summary>API usage & estimated cost</summary><p className="eyebrow">Estimated request cost</p><div className="big success">{usage.estimated_cost_usd===null?"Unavailable":`${usage.estimated_cost_usd.toFixed(5)}`}</div><p className="muted">Input tokens: {usage.input_tokens??"unknown"}<br/>Audio input tokens: {usage.raw_audio_tokens??"unknown"}<br/>Cached tokens: {usage.cached_tokens??"unknown"}<br/>Output tokens: {usage.output_tokens??"unknown"}<br/>Model: {usage.model}</p><p className="note">{usage.cost_note} A cached-token count of zero means no confirmed cache reuse. See your OpenAI billing dashboard for actual charges.</p></details>}
      <p className="note">AI interpretations can be inaccurate. Llama is a push-to-talk experiment, not yet suitable for urgent or emergency communication.</p>
    </>}
    {error&&<p className="error" role="alert">{error}</p>}{info&&<p className="success" role="status">{info}</p>}
    <nav className="bottom" aria-label="App navigation"><div className="tabs"><button className={`tab ${tab==="train"?"active":""}`} onClick={()=>{if(recording)stop();setTab("train");setPreview(null);setError("");}}>Train</button><button className={`tab ${tab==="translate"?"active":""}`} onClick={()=>{if(recording)stop();setTab("translate");setPreview(null);setError("");}}>Translate</button></div></nav>
  </main>;
}
