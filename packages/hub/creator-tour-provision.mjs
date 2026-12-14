import fs from 'node:fs/promises';import path from 'node:path';import {createHash,randomUUID} from 'node:crypto';import {projectFile} from './access.mjs';
// Standard creation owns a project runtime, independent of package/scene identities.
// compatibility.json remains reserved for separately reviewed legacy source migration.
const hash=v=>createHash('sha256').update(v).digest('hex'),pending=new Map();
const runtimeFiles=['launcher.gd','core.gd','automatic-adapter.gd','game-actions.gd','viewer.gd','editor.gd','tray.gd'];
export function ensureCreatorTour(project,{reason='preview'}={}){
 const key=path.resolve(project.rootPath).toLowerCase();if(pending.has(key))return pending.get(key);
 const task=provision(project,reason).finally(()=>pending.delete(key));pending.set(key,task);return task;
}
async function provision(project,reason){
 const root=project.rootPath,base='KokoraCreatorTour',receiptRel='.kokora/creator-tour-runtime-v2.json';
 const read=async rel=>{try{return await fs.readFile(projectFile(root,rel))}catch(e){if(e.code==='ENOENT')return null;throw e}};
 let prior;const raw=await read(receiptRel);if(raw){try{prior=JSON.parse(raw)}catch{throw Error('CREATOR_TOUR_PRODUCT_REPAIR_CONFLICT')}}
 const plans=[];for(const name of runtimeFiles){const bytes=await fs.readFile(new URL('./godot-tour/'+name,import.meta.url)),rel=base+'/'+name,current=await read(rel);if(current&&hash(current)!==hash(bytes)&&hash(current)!==prior?.files?.[name]&&hash(current)!==prior?.previous?.[name])throw Error('CREATOR_TOUR_PRODUCT_REPAIR_CONFLICT');plans.push({name,rel,bytes,current,sha256:hash(bytes)});}
 if(prior?.state==='READY'&&prior.projectId===(project.projectId||null)&&plans.every(p=>p.current&&hash(p.current)===p.sha256))return {status:'READY',schemaVersion:2,profile:'project-runtime',changedFiles:0,runtime:'res://'+base+'/launcher.gd',adapter:'@project',gameSourceModified:false}; // Existing per-project pending Map joins requests in the single owned Hub.
 // Atomic writes + before-byte checks protect files without a durable crash-stale lock.
 const save=async(rel,bytes)=>{const f=projectFile(root,rel);await fs.mkdir(path.dirname(f),{recursive:true});const tmp=f+'.'+randomUUID()+'.tmp';try{await fs.writeFile(tmp,bytes,{flag:'wx'});await fs.rename(tmp,f)}finally{await fs.rm(tmp,{force:true}).catch(()=>{})}};
 const applying={schemaVersion:2,runtimeVersion:'1.1-r56',state:'APPLYING',projectId:project.projectId||null,files:Object.fromEntries(plans.map(p=>[p.name,p.sha256])),previous:Object.fromEntries(plans.map(p=>[p.name,p.current?hash(p.current):null])),gameSourceModified:false};await save(receiptRel,JSON.stringify(applying,null,2));
 let changed=0;for(const p of plans){if(p.current&&hash(p.current)===p.sha256)continue;const now=await read(p.rel);if((now?hash(now):null)!==(p.current?hash(p.current):null))throw Error('CREATOR_TOUR_PRODUCT_REPAIR_CONFLICT');await save(p.rel,p.bytes);changed++;}
 const record={schemaVersion:2,runtimeVersion:'1.1-r56',state:'READY',projectId:project.projectId||null,reason,files:Object.fromEntries(plans.map(p=>[p.name,p.sha256])),gameSourceModified:false};await save(receiptRel,JSON.stringify(record,null,2));
 return {status:'READY',schemaVersion:2,profile:'project-runtime',changedFiles:changed,runtime:'res://'+base+'/launcher.gd',adapter:'@project',gameSourceModified:false};

}
