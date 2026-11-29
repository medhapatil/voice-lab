export type Recording = { index:number; audio:Blob };
const DB="voice-lab-local-v1";const STORE="samples";
async function openDb():Promise<IDBDatabase>{
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>{if(!req.result.objectStoreNames.contains(STORE))req.result.createObjectStore(STORE,{keyPath:"index"});};
    req.onsuccess=()=>resolve(req.result); req.onerror=()=>reject(req.error);
  });
}
async function transaction<T>(mode:IDBTransactionMode,work:(store:IDBObjectStore,resolve:(v:T)=>void,reject:(e:unknown)=>void)=>void):Promise<T>{
  const db=await openDb();
  return new Promise((resolve,reject)=>{const tx=db.transaction(STORE,mode);let result:T;let ready=false;
    tx.oncomplete=()=>{db.close();resolve(result);};tx.onerror=()=>{db.close();reject(tx.error);};tx.onabort=()=>{db.close();reject(tx.error);};
    work(tx.objectStore(STORE),(v)=>{result=v;ready=true;},(e)=>{db.close();reject(e);});
  });
}
export const allRecordings=()=>transaction<Recording[]>("readonly",(s,ok,no)=>{const r=s.getAll();r.onsuccess=()=>ok(r.result as Recording[]);r.onerror=()=>no(r.error);});
export const saveRecording=(index:number,audio:Blob)=>transaction<void>("readwrite",(s,ok,no)=>{const r=s.put({index,audio});r.onsuccess=()=>ok();r.onerror=()=>no(r.error);});
export const eraseRecording=(index:number)=>transaction<void>("readwrite",(s,ok,no)=>{const r=s.delete(index);r.onsuccess=()=>ok();r.onerror=()=>no(r.error);});
export const eraseAll=()=>transaction<void>("readwrite",(s,ok,no)=>{const r=s.clear();r.onsuccess=()=>ok();r.onerror=()=>no(r.error);});
