/** Decode a browser MediaRecorder blob and encode a compact mono 16kHz PCM WAV. */
export async function toWav(recorded: Blob): Promise<Blob> {
  const ctx = new AudioContext();
  try {
    const decoded = await ctx.decodeAudioData(await recorded.arrayBuffer());
    const length = Math.ceil(decoded.duration * 16000);
    const offline = new OfflineAudioContext(1, length, 16000);
    const mix = offline.createBuffer(1, decoded.length, decoded.sampleRate);
    const dst = mix.getChannelData(0);
    for(let c=0;c<decoded.numberOfChannels;c++){
      const src=decoded.getChannelData(c);
      for(let i=0;i<src.length;i++) dst[i]+=src[i]/decoded.numberOfChannels;
    }
    const node = offline.createBufferSource(); node.buffer = mix; node.connect(offline.destination); node.start(0);
    const output = await offline.startRendering(); const samples=output.getChannelData(0);
    const raw=new ArrayBuffer(44+samples.length*2); const view=new DataView(raw);
    function str(offset:number,value:string){for(let i=0;i<value.length;i++)view.setUint8(offset+i,value.charCodeAt(i));}
    str(0,"RIFF");view.setUint32(4,36+samples.length*2,true);str(8,"WAVE");str(12,"fmt ");
    view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,1,true);
    view.setUint32(24,16000,true);view.setUint32(28,32000,true);view.setUint16(32,2,true);view.setUint16(34,16,true);
    str(36,"data");view.setUint32(40,samples.length*2,true);
    for(let i=0;i<samples.length;i++){const s=Math.max(-1,Math.min(1,samples[i]));view.setInt16(44+2*i, s<0?s*0x8000:s*0x7fff,true);}
    return new Blob([raw],{type:"audio/wav"});
  } finally {await ctx.close();}
}
export async function asBase64(blob:Blob):Promise<string>{
  const bytes=new Uint8Array(await blob.arrayBuffer());let str="";
  // Avoid spreading large arrays into function arguments.
  for(let i=0;i<bytes.length;i+=8192) str+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(str);
}
