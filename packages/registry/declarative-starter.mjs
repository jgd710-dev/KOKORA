// Declarative recipes over exact reviewed artifacts. Shares the existing Core copier/worker.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {safePackagePath} from './tools/validate-manifest.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const profiles=JSON.parse(fs.readFileSync(new URL('./core/profiles.json',import.meta.url)));
export function declarativeProfile(r){return profiles.find(p=>p.source.packageId===r.manifest.packageId&&p.source.packageVersion===r.manifest.packageVersion&&p.source.zipSha256===r.receipt.zipHash&&p.source.manifestSha256===sha(fs.readFileSync(path.join(r.folder,'manifest.json'))))||null;}
export function validateAssembly(m,a){
 if(m.packageType!=='demo'||m.godotVersion!=='4.7.2'||!m.requires.length||m.requires.some(r=>r.version.startsWith('>='))||a?.schemaVersion!==1||!Array.isArray(a.files)||!a.files.length||a.files.length>5000||!Array.isArray(a.entries)||!a.entries.includes(m.assembly?.scene))throw Error('DEMO_ASSEMBLY_INVALID');
 const seen=new Set(),used=new Set(),allowed=new Set([m.packageId+'@'+m.packageVersion,...m.requires.map(r=>r.packageId+'@'+r.version)]);
 for(const f of a.files){if(!safePackagePath(f.projectRef)||!safePackagePath(f.ref)||!allowed.has(f.packageId+'@'+f.version)||!Number.isSafeInteger(f.bytes)||f.bytes<0||!(/^[a-f0-9]{64}$/).test(f.sha256)||seen.has(f.projectRef.toLowerCase()))throw Error('DEMO_ASSEMBLY_INVALID');seen.add(f.projectRef.toLowerCase());used.add(f.packageId+'@'+f.version);}
 if(m.requires.some(r=>!used.has(r.packageId+'@'+r.version))||!seen.has('project.godot')||a.entries.some(e=>!e.startsWith('res://')||!safePackagePath(e.slice(6))||!seen.has(e.slice(6).toLowerCase())))throw Error('DEMO_ASSEMBLY_INVALID');
 return a;
}
async function index(r){
 if(await fs.promises.realpath(r.folder)!==path.resolve(r.folder))throw Error('CORE_PATH_UNSAFE');
 const b=await fs.promises.readFile(path.join(r.folder,'integrity.json'));if(sha(b)!==r.receipt.integrityHash)throw Error('CORE_SOURCE_CHANGED');
 const files=JSON.parse(b).files,manifest=files.find(f=>f.path==='manifest.json');if(!manifest||manifest.sha256!==sha(await fs.promises.readFile(path.join(r.folder,'manifest.json'))))throw Error('CORE_SOURCE_CHANGED');return new Map(files.map(f=>[f.path,f]));
}
export async function declarativePlan(r,projectId,p){
 const records=[r,...(r.creationDependencies||[])],indices=new Map();for(const item of records)indices.set(item.manifest.packageId+'@'+item.manifest.packageVersion,{record:item,files:await index(item)});
 let copied;
 if(p.kind==='closure'){
  const prefix=r.manifest.starter.root==='.'?'':r.manifest.starter.root+'/',files=indices.get(r.manifest.packageId+'@'+r.manifest.packageVersion).files;
  copied=[...files.values()].filter(f=>f.path.startsWith(prefix)).map(f=>({...f,relative:f.path.slice(prefix.length),sourceFolder:r.folder}));
 }else{
  const own=indices.get(r.manifest.packageId+'@'+r.manifest.packageVersion),ref=r.manifest.assembly.ref,b=await fs.promises.readFile(path.join(r.folder,ref));if(own.files.get(ref)?.sha256!==sha(b))throw Error('CORE_SOURCE_CHANGED');
  const a=validateAssembly(r.manifest,JSON.parse(b));
  copied=a.files.map(f=>{const source=indices.get(f.packageId+'@'+f.version),entry=source?.files.get(f.ref);if(!entry||entry.sha256!==f.sha256||entry.bytes!==f.bytes)throw Error('DEMO_DEPENDENCY_CHANGED_OR_MISSING');return {...entry,relative:f.projectRef,sourceFolder:source.record.folder};});
 }
 const project=copied.find(f=>f.relative==='project.godot');if(!project)throw Error('CORE_DEPENDENCY_MISSING');
 const config=await fs.promises.readFile(path.join(project.sourceFolder,project.path),'utf8');if(sha(config)!==project.sha256||!/^\[application\]\s*$/m.test(config))throw Error('CORE_SOURCE_CHANGED');
 const entry=p.scene;
 const generated={'project.godot':Buffer.from(config.replace(/^config\/(?:use_custom_user_dir|custom_user_dir_name)=.*\r?\n/gm,'').replace(/^run\/main_scene=.*$/m,'run/main_scene='+JSON.stringify(entry)).replace(/^\[application\][ \t]*\r?$/m,'[application]\nconfig/use_custom_user_dir=true\nconfig/custom_user_dir_name='+JSON.stringify('KOKORAHubGames/'+projectId)))};
 const recipeFingerprint=sha(JSON.stringify({profile:p,files:copied.map(f=>[f.relative,f.sha256]),dependencies:records.map(r=>[r.manifest.packageId,r.manifest.packageVersion,r.receipt.zipHash])}));
 copied=copied.filter(f=>f.relative!=='project.godot');
 generated['.kokora/core-source.json']=Buffer.from(JSON.stringify({schemaVersion:1,profileId:p.profileId,recipeFingerprint,projectId,entry,source:p.source,dependencies:records.slice(1).map(r=>({packageId:r.manifest.packageId,version:r.manifest.packageVersion,zipHash:r.receipt.zipHash})),files:copied.map(f=>({path:f.relative,sourceRef:f.path,sha256:f.sha256,bytes:f.bytes}))},null,2));
 return {profile:p,recipeFingerprint,copied,generated,bytes:copied.reduce((n,f)=>n+f.bytes,0)+Object.values(generated).reduce((n,b)=>n+b.length,0)};
}
