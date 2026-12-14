// Read-only PNG sequences from the installed manifest and its existing integrity index.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
export function packageResource(record,ref,index){
 const parts=typeof ref==='string'?ref.split('/'):[];
 if(!parts.length||parts.some(p=>!p||p==='.'||p==='..')||/[\\:]/.test(ref))throw Error('PATH_ESCAPE');
 const file=path.resolve(record.folder,ref),relative=path.relative(record.folder,file);
 if(relative.startsWith('..')||path.isAbsolute(relative)||fs.realpathSync(file).toLowerCase()!==file.toLowerCase())throw Error('PATH_ESCAPE');
 const expected=(index||JSON.parse(fs.readFileSync(path.join(record.folder,'integrity.json'),'utf8'))).files.find(f=>f.path===ref);
 const bytes=fs.readFileSync(file);
 if(!expected||expected.bytes!==bytes.length||sha(bytes)!==expected.sha256)throw Error('ASSET_SOURCE_CHANGED');
 return {file,bytes,sha256:expected.sha256};
}
export function packageAnimations(record,entry){
 const index=JSON.parse(fs.readFileSync(path.join(record.folder,'integrity.json'),'utf8'));
 const decoded=new Map();
 return (entry.animationStates||[]).map(clip=>{
  if(!clip.name||!Number.isFinite(clip.fps)||clip.fps<=0||clip.fps>240||typeof clip.loop!=='boolean'||!clip.frames?.length)throw Error('ANIMATION_METADATA_INVALID');
  return {...clip,playbackSource:'PACKAGE_MANIFEST',frames:clip.frames.map(f=>{
   const parts=typeof f.ref==='string'?f.ref.split('/'):[];
   if(!parts.length||parts.some(p=>!p||p==='.'||p==='..')||/[\\:]/.test(f.ref))throw Error('PATH_ESCAPE');
   // Older toolkit manifests used project-relative animation paths. Accept only
   // an exact entry in the same verified integrity index under its own starter.
   const ref=index.files.some(x=>x.path===f.ref)?f.ref:record.manifest.starter&&index.files.some(x=>x.path===record.manifest.starter+'/'+f.ref)?record.manifest.starter+'/'+f.ref:f.ref;
   let r=decoded.get(ref);if(!r){r=packageResource(record,ref,index);decoded.set(ref,r);}const b=r.bytes;
   if(b.length<24||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||f.sha256&&f.sha256!==r.sha256)throw Error('ANIMATION_FRAME_INVALID');
   const size=[b.readUInt32BE(16),b.readUInt32BE(20)],pivot=f.pivot||clip.pivot||entry.pivot;
   if(f.size&&JSON.stringify(size)!==JSON.stringify(f.size)||!Array.isArray(pivot)||pivot.length!==2||!pivot.every(Number.isFinite))throw Error('ANIMATION_METADATA_INVALID');
   if(f.duration!==undefined&&(!Number.isFinite(f.duration)||f.duration<=0))throw Error('ANIMATION_METADATA_INVALID');
   return {sha256:r.sha256,size,pivot,...(f.duration!==undefined?{duration:f.duration}:{})};
  }).reduce((frames,f)=>{const old=frames.at(-1);if(old&&old.sha256===f.sha256&&JSON.stringify(old.pivot)===JSON.stringify(f.pivot))old.duration=(old.duration||1)+(f.duration||1);else frames.push({...f});return frames;},[])};
 });
}
export function installedAnimationFrame(packages,key){
 if(!/^[a-f0-9]{64}$/.test(key))throw Error('ANIMATION_FRAME_NOT_REGISTERED');
 if(fs.existsSync(packages.home))for(const id of fs.readdirSync(packages.home)){
  const folder=path.join(packages.home,id);if(!fs.statSync(folder).isDirectory())continue;
  for(const version of fs.readdirSync(folder)){
   let r;try{r=packages.record(id,version);}catch{continue;}
   const index=JSON.parse(fs.readFileSync(path.join(r.folder,'integrity.json'),'utf8'));
   for(const a of r.manifest.assets||[])for(const c of a.animationStates||[])for(const f of c.frames||[]){
    const source=index.files.find(e=>e.sha256===key&&(e.path===f.ref||r.manifest.starter&&e.path===r.manifest.starter+'/'+f.ref));
    if(source)return packageResource(r,source.path,index).file;
   }
  }
 }
 throw Error('ANIMATION_FRAME_NOT_REGISTERED');
}
