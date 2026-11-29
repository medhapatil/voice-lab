"use client";
import { useEffect, useRef, useState } from "react";
import { SENTENCES } from "@/lib/sentences";
import { allRecordings, eraseAll, eraseRecording, saveRecording, listProfiles, createProfile, renameProfile, deleteProfile, getActiveProfileId, setActiveProfileId, type VoiceProfile, type Recording } from "@/lib/storage";
import { asBase64, toWav } from "@/lib/audio";

export default function Home() {
  const [profiles,setProfiles]=useState<VoiceProfile[]>([]);
  const [activeId,setActiveId]=useState("");
  const [showProfiles,setShowProfiles]=useState(false);
  const [ready,setReady]=useState(false);
  const [tab,setTab]=useState<"train"|"translate">("train");
  const [items,setItems]=useState<Recording[]>([]);
  const [index,setIndex]=useState(0);
  const [recording,setRecording]=useState(false);
  const [processing,setProcessing]=useState(false);
  const [preview,setPreview]=useState<Blob|null>(null);
  const [mode,setMode]=useState<"baseline"|"personalized">("personalized");
  const [referenceCount,setReferenceCount]=useState(5);
  const [text,setText]=useState("");
  const [usage,setUsage]=useState<{input_tokens:number|null;output_tokens:number|null;cached_tokens:number|null;raw_audio_tokens:number|null;model:string;estimated_cost_usd:number|null;cost_note:string}|null>(null);
  const [error,setError]=useState("");
  const [info,setInfo]=useState("");
  const recorder=useRef<MediaRecorder|null>(null);
  const stream=useRef<MediaStream|null>(null);
  const chunks=useRef<Blob[]>([]);
  const [working,setWorking]=useState(false);
  const [confirmConsent,setConfirmConsent]=useState(false);

  const refresh=async(id:string)=>{try{setItems(await allRecordings(id));}catch{setError("Local storage unavailable. Try regular Safari/Chrome rather than private browsing.");}};
  useEffect(()=>{(async()=>{try{const list=await listProfiles();setProfiles(list);const stored=getActiveProfileId();const id=list.find(p=>p.id===stored)?.id??list[0].id;setActiveId(id);setActiveProfileId(id);await refresh(id);}catch{setError("Unable to open local profiles.");}finally{setReady(true);}})();return ()=>{stream.current?.getTracks().forEach(t=>t.stop());window.speechSynthesis?.cancel();};},[]);
  function switchProfile(id:string){if(recording||processing||working)return;setActiveId(id);setActiveProfileId(id);setPreview(null);setText("");setUsage(null);setConfirmConsent(false);setIndex(0);setItems([]);setError("");void refresh(id);}
  async function addProfile(){const name=window.prompt("Name for the new speaker:");if(name===null)return;try{const p=await createProfile(name);setProfiles(await listProfiles());switchProfile(p.id);}catch(e){setError(e instanceof Error?e.message:"Could not add profile.");}}
  async function editProfile(){const p=profiles.find(x=>x.id===activeId);if(!p)return;const name=window.prompt("Rename profile:",p.name);if(name===null)return;try{await renameProfile(activeId,name);setProfiles(await listProfiles());}catch(e){setError(e instanceof Error?e.message:"Could not rename profile.");}}
  async function removeProfile(){const p=profiles.find(x=>x.id===activeId);if(!p||!window.confirm("Delete "+p.name+" and all their recordings from this device?"))return;try{await deleteProfile(activeId);const list=await listProfiles();setProfiles(list);switchProfile(list[0].id);}catch(e){setError(e instanceof Error?e.message:"Could not delete profile.");}}

  const saved=items.find(x=>x.index===index);
  const urlRef=useRef<string|null>(null);
  const [playUrl,setPlayUrl]=useState("");
  useEffect(()=>{if(urlRef.current)URL.revokeObjectURL(urlRef.current);const blob=preview||(tab==="train"?saved?.audio:null);if(blob){const url=URL.createObjectURL(blob);urlRef.current=url;setPlayUrl(url);}else{setPlayUrl("");urlRef.current=null;}return()=>{if(urlRef.current){URL.revokeObjectURL(urlRef.current);urlRef.current=null;}};},[preview,index,saved?.audio,tab]);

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
  async function save(){if(!preview)return;setWorking(true);setError("");try{await saveRecording(activeId,index,preview);await refresh(activeId);setPreview(null);setIndex(i=>Math.min(19,i+1));setInfo("Recording saved on this device.");}catch{setError("Unable to save recording.");}finally{setWorking(false);}}
  async function remove(){setWorking(true);try{await eraseRecording(activeId,index);await refresh(activeId);setPreview(null);}catch{setError("Could not delete recording.");}finally{setWorking(false);}}
  async function clearAll(){if(!window.confirm("Delete all 20 recordings for this speaker from this device?"))return;await eraseAll(activeId);await refresh(activeId);setPreview(null);setInfo("All local recordings deleted.");}
  async function translate(){
    if(!preview){setError("Record a new sentence first.");return;}
    if(!confirmConsent){setError("Confirm that the speaker consents to sending audio to OpenAI.");return;}
    setWorking(true);setError("");setInfo("");setUsage(null);
    try{
      const references=mode==="personalized"?[...items].sort((a,b)=>a.index-b.index).slice(0,referenceCount):[];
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
  if(!ready)return <main className="wrap"><p className="muted">Opening Llama…</p></main>;
  return <main className="wrap">
    <header className="header"><span className="logo">Llama</span><button className="outline small" disabled={working||recording||processing} onClick={()=>setShowProfiles(x=>!x)}>{showProfiles?"Done":"Profiles"}</button></header>
    <p className="eyebrow">Voice Lab</p><p className="muted">Your words, understood.</p>
    <section className="card stack" style={{marginTop:12}}>
      <div className="row"><label htmlFor="speaker" className="muted">Speaking as</label><select id="speaker" className="field" style={{maxWidth:"65%"}} disabled={working||recording||processing} value={activeId} onChange={e=>switchProfile(e.target.value)}>{profiles.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
      {showProfiles&&<><div className="row"><button className="outline" onClick={addProfile}>+ Add speaker</button><button className="outline" onClick={editProfile}>Rename</button></div><button className="outline" disabled={profiles.length<=1} onClick={removeProfile}>Delete selected speaker</button><p className="note">Profiles and recordings stay only in this browser, not in an online account.</p></>}
    </section>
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
      <section className="card stack"><div className="row"><label htmlFor="mode">Recognition mode</label><select id="mode" className="field" style={{width:"auto",maxWidth:"65%"}} value={mode} onChange={e=>setMode(e.target.value as typeof mode)}><option value="baseline">Baseline</option><option value="personalized">Personalized</option></select></div>{mode==="personalized"?<><div className="row"><label htmlFor="refCount">Reference recordings</label><select className="field" id="refCount" style={{width:"auto"}} value={referenceCount} onChange={e=>setReferenceCount(Number(e.target.value))}><option value={5}>Up to 5 (lower cost)</option><option value={10}>Up to 10</option><option value={20}>Up to 20</option></select></div><p className="note">Uses the first {Math.min(items.length,referenceCount)} saved reference recordings in sentence order. Compare accuracy before increasing this number. The current audio model does not have a confirmed discounted cached-input rate.</p></>:<p className="note">Only the new recording is sent.</p>}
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
