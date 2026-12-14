// Optional descriptors in the existing asset manifest. No second registry or executor.
import {describeGameModule} from '../registry/module-description.mjs';import {newestVersion} from '../registry/version-order.mjs';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {packageResource} from './package-animation.mjs';import {projectFile,requiredEngineVersion} from './access.mjs';
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
const fail=code=>{throw Object.assign(Error(code),{code});};
const safe=ref=>typeof ref==='string'&&ref.length>0&&!/[\\:\x00]/.test(ref)&&!ref.startsWith('/')&&ref.split('/').every(x=>x&&x!=='.'&&x!=='..');
export function readGameModule(record,entry){
 if(!entry.moduleDescriptorRef)return null;
 const raw=fs.readFileSync(path.join(record.folder,'integrity.json'));if(sha(raw)!==record.receipt.integrityHash)fail('GAME_MODULE_SOURCE_CHANGED');
 const index=JSON.parse(raw);
 if(!safe(entry.moduleDescriptorRef))fail('GAME_MODULE_DESCRIPTOR_INVALID');
 const file=packageResource(record,entry.moduleDescriptorRef,index),descriptor=JSON.parse(file.bytes);
 return describeGameModule(record.manifest,entry,descriptor,file.sha256,ref=>{const f=packageResource(record,ref,index);return {sha256:f.sha256,bytes:f.bytes.length};},requiredEngineVersion);
}
export async function listGameModules(packages,project){
 const modules=[],issues=[];
 const installed=await packages.list({metadataOnly:true}),newest=new Map();
 for(const p of installed)newest.set(p.packageId,newestVersion(installed.filter(x=>x.packageId===p.packageId).map(x=>x.version)));
 for(const pack of installed){
  if(pack.version!==newest.get(pack.packageId))continue;   // an older installed version of the same package (left after a built-in upgrade) does not list its modules again
  const record=packages.record(pack.packageId,pack.version);
  for(const entry of record.manifest.assets||[])if(entry.moduleDescriptorRef){try{const module=readGameModule(record,entry);if(!['USER_ACCEPTED_V1_PROTOTYPE','USER_REVIEW_PENDING'].includes(module.validation.userReview)||!module.validation.technical?.includes('PASS'))continue;modules.push({...module,installedFileState:project?gameModuleState(project,module):{status:'NOT_IMPORTED',entryRef:null}});}catch(error){issues.push({moduleId:entry.assetKey||entry.id,code:error.code||'GAME_MODULE_UNAVAILABLE'});}}
 }
 const counts=new Map();for(const m of modules)counts.set(m.moduleId,(counts.get(m.moduleId)||0)+1);
 return {modules:modules.map(m=>({...m,available:m.engineCompatible&&counts.get(m.moduleId)===1,availability:counts.get(m.moduleId)>1?'AMBIGUOUS_SOURCE':m.engineCompatible?'AVAILABLE':'ENGINE_INCOMPATIBLE'})),issues};
}
export function gameModuleMedia(packages,packageId,version,moduleId,kind){
 const record=packages.record(packageId,version),entry=record.manifest.assets.find(e=>(e.assetKey||e.id)===moduleId);
 if(!entry?.moduleDescriptorRef)fail('GAME_MODULE_MEDIA_UNAVAILABLE');
 const module=readGameModule(record,entry),ref=kind==='cover'||kind==='video'?module.preview[kind]:/^icon-\d+$/.test(kind)?module.preview.icons?.[Number(kind.slice(5))]:null;
 if(!ref)fail('GAME_MODULE_MEDIA_UNAVAILABLE');return packageResource(record,ref).file;
}
export function gameModuleState(project,module){
 let imports=[];try{imports=JSON.parse(fs.readFileSync(projectFile(project.rootPath,'.kokora/assets.json'),'utf8')).imports||[];}catch(e){if(e.code!=='ENOENT')throw e;}
 const related=imports.filter(r=>r.module?.moduleId===module.moduleId||r.assetId===module.packageId+':'+module.moduleId);
 if(!related.length)return {status:'NOT_IMPORTED',entryRef:null};
 const version=related.filter(r=>r.module?.moduleVersion===module.moduleVersion);
 if(!version.length)return {status:'VERSION_MISMATCH',installedVersions:related.map(r=>r.module?.moduleVersion||r.source?.packageVersion),entryRef:null};
 // The module is the same when its descriptor is the same AND every runtime source file has the hash the import recorded. A newer PACKAGE version that carries an unchanged module (a built-in pack upgrade) is therefore still "imported";
 // a changed descriptor or changed file still shows as a different source. Older records without per-file hashes keep the strict rule (same package version).
 const sameFiles=r=>Array.isArray(r.files)&&r.files.length>0&&Array.isArray(module.sourceFiles)&&module.sourceFiles.length>0&&module.sourceFiles.every(f=>r.files.some(x=>x.sourceRef===f.ref&&x.sourceSha256===f.sha256))&&r.files.every(x=>!x.sourceRef||x.sourceSha256);
 const exact=version.find(r=>r.module?.descriptorSha256===module.descriptorSha256&&r.source?.packageId===module.packageId&&(r.source?.packageVersion===module.packageVersion||sameFiles(r)));
 if(!exact)return {status:'SOURCE_MISMATCH',entryRef:null};
 if(exact.complete!==true||!Array.isArray(exact.files)||!exact.files.length)return {status:'IMPORT_INCOMPLETE',entryRef:null};
 const changed=[];for(const f of exact.files){const target=projectFile(project.rootPath,f.path);if(!fs.existsSync(target)||sha(fs.readFileSync(target))!==f.sha256)changed.push('res://'+f.path);}
 const primary=exact.files.find(f=>f.role==='primary');
 return {status:changed.length?'MODIFIED':'IMPORTED',entryRef:primary?'res://'+primary.path:null,changedFiles:changed};
}
export function assertGameModuleImport(project,module){
 if(!module)return;
 if(!module.engineCompatible)fail('GAME_MODULE_ENGINE_INCOMPATIBLE');
 if(module.dependencies.length)fail('GAME_MODULE_DEPENDENCY_UNSUPPORTED');
 const state=gameModuleState(project,module);
 if(!['NOT_IMPORTED','IMPORTED'].includes(state.status))fail('GAME_MODULE_'+state.status);
}
