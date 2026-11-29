/** Local voice profiles and per-speaker recordings; no cloud storage. */
export type Recording={index:number;audio:Blob};
export type VoiceProfile={id:string;name:string;createdAt:number};
const DB="llama-voice-profiles-v1",PROFILES="profiles",SAMPLES="samples",ACTIVE="llama-active-profile-v1";
const LEGACY_DB="voice-lab-local-v2",DEFAULT_ID="original";

function req<T>(r:IDBRequest<T>):Promise<T>{return new Promise((yes,no)=>{r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);});}
function done(t:IDBTransaction):Promise<void>{return new Promise((yes,no)=>{t.oncomplete=()=>yes();t.onerror=()=>no(t.error);t.onabort=()=>no(t.error);});}
async function openDb():Promise<IDBDatabase>{
 return new Promise((yes,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{const db=r.result;if(!db.objectStoreNames.contains(PROFILES))db.createObjectStore(PROFILES,{keyPath:"id"});if(!db.objectStoreNames.contains(SAMPLES))db.createObjectStore(SAMPLES,{keyPath:["profileId","index"]});};r.onsuccess=()=>yes(r.result);r.onerror=()=>no(r.error);});
}
async function legacyRecords():Promise<Recording[]>{
 return new Promise(resolve=>{const open=indexedDB.open(LEGACY_DB);let newlyCreated=false;
 open.onupgradeneeded=()=>{newlyCreated=true;};
 open.onerror=()=>resolve([]);
 open.onsuccess=()=>{const db=open.result;if(newlyCreated||!db.objectStoreNames.contains("samples")){db.close();resolve([]);return;}const tx=db.transaction("samples","readonly");req(tx.objectStore("samples").getAll()).then(v=>resolve(v as Recording[])).catch(()=>resolve([])).finally(()=>db.close());};});
}
export async function initializeProfiles():Promise<VoiceProfile[]>{
 const db=await openDb();try{
  let profiles=await req<VoiceProfile[]>(db.transaction(PROFILES,"readonly").objectStore(PROFILES).getAll());
  if(!profiles.length){
   const past=await legacyRecords();
   const tx=db.transaction([PROFILES,SAMPLES],"readwrite");const profile:VoiceProfile={id:DEFAULT_ID,name:"My voice",createdAt:Date.now()};
   tx.objectStore(PROFILES).put(profile);
   for(const item of past)if(Number.isInteger(item.index)&&item.audio instanceof Blob)tx.objectStore(SAMPLES).put({profileId:DEFAULT_ID,index:item.index,audio:item.audio});
   await done(tx);profiles=[profile];
  }
  return profiles.sort((a,b)=>a.createdAt-b.createdAt);
 }finally{db.close();}
}
export async function listProfiles(){return initializeProfiles();}
export async function createProfile(name:string):Promise<VoiceProfile>{
 const trimmed=name.trim().slice(0,50);if(!trimmed)throw Error("Enter a profile name.");
 const db=await openDb();const profile={id:crypto.randomUUID(),name:trimmed,createdAt:Date.now()};
 try{const tx=db.transaction(PROFILES,"readwrite");tx.objectStore(PROFILES).add(profile);await done(tx);return profile;}finally{db.close();}
}
export async function renameProfile(id:string,name:string):Promise<void>{
 const trimmed=name.trim().slice(0,50);if(!trimmed)throw Error("Enter a profile name.");
 const db=await openDb();try{const tx=db.transaction(PROFILES,"readwrite");const store=tx.objectStore(PROFILES);const profile=await req<VoiceProfile|undefined>(store.get(id));if(!profile)throw Error("Profile not found.");store.put({...profile,name:trimmed});await done(tx);}finally{db.close();}
}
export async function deleteProfile(id:string):Promise<void>{
 const db=await openDb();try{
  const all=await req<VoiceProfile[]>(db.transaction(PROFILES,"readonly").objectStore(PROFILES).getAll());
  if(all.length<=1)throw Error("Keep at least one profile. You can delete its recordings instead.");
  const tx=db.transaction([PROFILES,SAMPLES],"readwrite");tx.objectStore(PROFILES).delete(id);
  const range=IDBKeyRange.bound([id,0],[id,19]);tx.objectStore(SAMPLES).delete(range);await done(tx);
 }finally{db.close();}
}
export function getActiveProfileId():string|null{try{return localStorage.getItem(ACTIVE);}catch{return null;}}
export function setActiveProfileId(id:string){try{localStorage.setItem(ACTIVE,id);}catch{/* optional preference */}}
export async function allRecordings(profileId:string):Promise<Recording[]>{
 const db=await openDb();try{const data=await req<{profileId:string;index:number;audio:Blob}[]>(db.transaction(SAMPLES,"readonly").objectStore(SAMPLES).getAll(IDBKeyRange.bound([profileId,0],[profileId,19])));return data.map(({index,audio})=>({index,audio}));}finally{db.close();}
}
export async function saveRecording(profileId:string,index:number,audio:Blob):Promise<void>{
 const db=await openDb();try{const tx=db.transaction(SAMPLES,"readwrite");tx.objectStore(SAMPLES).put({profileId,index,audio});await done(tx);}finally{db.close();}
}
export async function eraseRecording(profileId:string,index:number):Promise<void>{
 const db=await openDb();try{const tx=db.transaction(SAMPLES,"readwrite");tx.objectStore(SAMPLES).delete([profileId,index]);await done(tx);}finally{db.close();}
}
export async function eraseAll(profileId:string):Promise<void>{
 const db=await openDb();try{const tx=db.transaction(SAMPLES,"readwrite");tx.objectStore(SAMPLES).delete(IDBKeyRange.bound([profileId,0],[profileId,19]));await done(tx);}finally{db.close();}
}
