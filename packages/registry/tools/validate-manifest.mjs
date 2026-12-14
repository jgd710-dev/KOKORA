// P2 contract only. Not wired into the 0.1 installer, AI, or runtime authorization.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import {fileURLToPath} from 'node:url';
const obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}$/.test(v);
const version=v=>typeof v==='string'&&/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/.test(v)&&(!v.includes('-')||v.slice(v.indexOf('-')+1).split('.').every(s=>!/^\d+$/.test(s)||s==='0'||!s.startsWith('0')));
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const text=v=>typeof v==='string'&&v.trim().length>0;
export const contractVersion='0.2.0';
export function safePackagePath(v){
 return text(v)&&!/[\\:<>"|?*\x00-\x1f]/.test(v)&&!v.startsWith('/')&&v.split('/').every(s=>s&&s!=='.'&&s!=='..'&&!/[. ]$/.test(s)&&! /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(s));
}
const assetKey=v=>safePackagePath(v)&&v.split('/').every(s=>/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(s));
function check(){const errors=[];return {errors,need(ok,at,code){if(!ok)errors.push({path:at,code});},result(){return {ok:errors.length===0,errors};}};}
function paths(c,values,at){c.need(Array.isArray(values),at,'ARRAY_REQUIRED');if(!Array.isArray(values))return;const seen=new Set();for(const [i,v] of values.entries()){c.need(safePackagePath(v),`${at}/${i}`,'UNSAFE_PATH');c.need(!seen.has(v),`${at}/${i}`,'DUPLICATE_PATH');seen.add(v);}}
function identity(c,m){c.need(id(m.packageId),'packageId','PACKAGE_ID_INVALID');c.need(version(m.packageVersion),'packageVersion','VERSION_INVALID');}
export function validateManifest(m){
 const c=check();if(!obj(m))return {ok:false,errors:[{path:'$',code:'OBJECT_REQUIRED'}]};
 c.need(m.schemaVersion===contractVersion,'schemaVersion','SCHEMA_UNSUPPORTED');identity(c,m);
 c.need(text(m.displayName),'displayName','NAME_REQUIRED');
 c.need(['toolkit','asset_pack','demo','vfx_recipes'].includes(m.packageType),'packageType','PACKAGE_TYPE_INVALID');
 const grouped=m.seriesId!==undefined||m.seriesRole!==undefined||m.basePackId!==undefined;
 if(grouped)c.need(id(m.seriesId),'seriesId','SERIES_ID_INVALID');
 if(m.packageType==='asset_pack'&&grouped)c.need(['base','expansion'].includes(m.seriesRole),'seriesRole','SERIES_ROLE_INVALID');
 if(m.packageType!=='asset_pack')c.need(m.seriesRole===undefined&&m.basePackId===undefined,'seriesRole','ROLE_ONLY_FOR_ASSET_PACK');
 if(m.seriesRole==='expansion'){c.need(id(m.basePackId)&&m.basePackId!==m.packageId,'basePackId','BASE_PACK_INVALID');}
 else c.need(m.basePackId===undefined,'basePackId','BASE_PACK_ONLY_FOR_EXPANSION');
 c.need(Array.isArray(m.requires),'requires','ARRAY_REQUIRED');const requirements=new Set();
 for(const [i,r] of (Array.isArray(m.requires)?m.requires:[]).entries()){
  const at=`requires/${i}`;c.need(obj(r)&&id(r.packageId)&&r.packageId!==m.packageId,at,'DEPENDENCY_ID_INVALID');
  c.need(obj(r)&&typeof r.version==='string'&&(version(r.version)||r.version.startsWith('>=')&&version(r.version.slice(2))),at+'/version','RANGE_UNSUPPORTED');
  c.need(!requirements.has(r?.packageId),at,'DEPENDENCY_DUPLICATE');requirements.add(r?.packageId);
 }
 c.need(Array.isArray(m.assets),'assets','ARRAY_REQUIRED');const keys=new Set(),aliases=new Set();
 for(const [i,a] of (Array.isArray(m.assets)?m.assets:[]).entries()){
  const at=`assets/${i}`;if(!obj(a)){c.need(false,at,'OBJECT_REQUIRED');continue;}
  c.need(assetKey(a.assetKey),at+'/assetKey','ASSET_KEY_INVALID');c.need(!keys.has(a.assetKey),at+'/assetKey','ASSET_KEY_DUPLICATE');keys.add(a.assetKey);
  c.need(safePackagePath(a.ref),at+'/ref','UNSAFE_PATH');c.need(hash(a.sha256),at+'/sha256','HASH_INVALID');c.need(Number.isSafeInteger(a.bytes)&&a.bytes>=0,at+'/bytes','BYTES_INVALID');
  paths(c,a.dependsOn,at+'/dependsOn');c.need(text(a.semanticType),at+'/semanticType','SEMANTIC_TYPE_REQUIRED');c.need(typeof a.placeable==='boolean',at+'/placeable','BOOLEAN_REQUIRED');
  if(a.moduleDescriptorRef!==undefined)c.need(safePackagePath(a.moduleDescriptorRef)&&a.moduleDescriptorRef.endsWith('.json'),at+'/moduleDescriptorRef','MODULE_DESCRIPTOR_PATH_INVALID');
  if(a.aliases!==undefined){c.need(Array.isArray(a.aliases),at+'/aliases','ARRAY_REQUIRED');for(const alias of Array.isArray(a.aliases)?a.aliases:[]){c.need(typeof alias==='string'&&/^pack:[a-f0-9]{24}$/.test(alias),at+'/aliases','ALIAS_INVALID');c.need(!aliases.has(alias),at+'/aliases','ALIAS_AMBIGUOUS');aliases.add(alias);}}
 }
 if(m.packageType==='toolkit'){
  c.need(obj(m.starter),'starter','STARTER_REQUIRED');if(obj(m.starter)){
   c.need(m.starter.root==='.'||safePackagePath(m.starter.root),'starter/root','UNSAFE_PATH');
   c.need(typeof m.starter.scene==='string'&&m.starter.scene.startsWith('res://')&&safePackagePath(m.starter.scene.slice(6))&&m.starter.scene.endsWith('.tscn'),'starter/scene','SCENE_INVALID');
   c.need(safePackagePath(m.starter.closure),'starter/closure','UNSAFE_PATH');
  }
 }else c.need(m.starter===undefined,'starter','STARTER_ONLY_FOR_TOOLKIT');
 for(const field of ['skills','licenses','provenance'])if(m[field]!==undefined){c.need(Array.isArray(m[field]),field,'ARRAY_REQUIRED');for(const [i,v] of (Array.isArray(m[field])?m[field]:[]).entries())c.need(obj(v)&&id(v.id)&&safePackagePath(v.ref),`${field}/${i}`,'DECLARATION_INVALID');}
 return c.result();
}
export function validateProjectAssets(m){
 const c=check();if(!obj(m))return {ok:false,errors:[{path:'$',code:'OBJECT_REQUIRED'}]};
 c.need(m.schemaVersion===contractVersion,'schemaVersion','SCHEMA_UNSUPPORTED');c.need(id(m.projectId),'projectId','PROJECT_ID_INVALID');c.need(Number.isSafeInteger(m.revision)&&m.revision>0,'revision','REVISION_INVALID');c.need(Array.isArray(m.assets),'assets','LEGACY_ASSETS_ARRAY_REQUIRED');c.need(Array.isArray(m.imports),'imports','ARRAY_REQUIRED');const entries=new Set();
 for(const [i,a] of (Array.isArray(m.imports)?m.imports:[]).entries()){
  const at=`imports/${i}`;if(!obj(a)){c.need(false,at,'OBJECT_REQUIRED');continue;}
  c.need(['user','ai','migration'].includes(a.by),at+'/by','ORIGIN_INVALID');c.need(typeof a.complete==='boolean',at+'/complete','BOOLEAN_REQUIRED');c.need(typeof a.observedAt==='string'&&/^\d{4}-\d\d-\d\dT/.test(a.observedAt)&&Number.isFinite(Date.parse(a.observedAt)),at+'/observedAt','TIME_INVALID');
  const known=a.source!==null;
  if(known){c.need(obj(a.source)&&id(a.source.packageId)&&version(a.source.packageVersion)&&hash(a.source.sha256),at+'/source','SOURCE_INVALID');c.need(assetKey(a.assetKey)&&a.assetId===a.source?.packageId+':'+a.assetKey,at+'/assetId','ASSET_ID_MISMATCH');}
  else c.need(a.assetId===null&&a.assetKey===null&&a.complete===false,at,'UNKNOWN_SOURCE_MUST_REMAIN_INCOMPLETE');
  c.need(Array.isArray(a.files)&&a.files.length>0,at+'/files','FILES_REQUIRED');const seen=new Set();let primary=0;
  for(const [j,f] of (Array.isArray(a.files)?a.files:[]).entries()){
   const fp=`${at}/files/${j}`;if(!obj(f)){c.need(false,fp,'OBJECT_REQUIRED');continue;}
   c.need(safePackagePath(f.path),fp+'/path','UNSAFE_PATH');c.need(!seen.has(f.path),fp,'DUPLICATE_PATH');seen.add(f.path);
   c.need(hash(f.sha256)&&Number.isSafeInteger(f.bytes)&&f.bytes>=0,fp,'FILE_FACTS_INVALID');c.need(['primary','dependency'].includes(f.role),fp+'/role','FILE_ROLE_INVALID');
   if(known)c.need(safePackagePath(f.sourceRef)&&hash(f.sourceSha256),fp,'SOURCE_FILE_INVALID');else c.need(f.sourceRef===null&&f.sourceSha256===null,fp,'UNKNOWN_SOURCE_FILE_INVALID');
   if(f.role==='primary'){primary++;if(known)c.need(f.sourceSha256===a.source?.sha256,fp,'PRIMARY_SOURCE_HASH_MISMATCH');}
  }
  c.need(primary===1,at+'/files','PRIMARY_REQUIRED');const key=(a.assetId||'unknown')+':'+(a.source?.packageVersion||'')+':'+(a.source?.sha256||'')+':'+((Array.isArray(a.files)?a.files:[]).find(f=>f?.role==='primary')?.path||'');c.need(!entries.has(key),at,'RECORD_DUPLICATE');entries.add(key);
 }
 return c.result();
}
export function validateImportRequest(r){
 const c=check();if(!obj(r))return {ok:false,errors:[{path:'$',code:'OBJECT_REQUIRED'}]};identity(c,r);c.need(id(r.projectId)&&id(r.operationId),'$','REQUEST_ID_INVALID');c.need(['user','ai'].includes(r.by),'by','ORIGIN_INVALID');c.need(Array.isArray(r.assetIds)&&r.assetIds.length>0,'assetIds','ASSETS_REQUIRED');const seen=new Set();
 for(const [i,v] of (Array.isArray(r.assetIds)?r.assetIds:[]).entries()){c.need(typeof v==='string'&&v.startsWith(r.packageId+':')&&assetKey(v.slice(r.packageId.length+1)),`assetIds/${i}`,'ASSET_ID_MISMATCH');c.need(!seen.has(v),`assetIds/${i}`,'ASSET_ID_DUPLICATE');seen.add(v);}
 return c.result();
}
export function validateImportResult(r,{request}={}){
 const c=check();if(!obj(r))return {ok:false,errors:[{path:'$',code:'OBJECT_REQUIRED'}]};identity(c,r);c.need(id(r.projectId)&&id(r.operationId),'$','REQUEST_ID_INVALID');c.need(['completed','partial','failed','cancelled'].includes(r.status),'status','STATUS_INVALID');c.need(text(r.phase)&&text(r.code)&&text(r.message),'$','ERROR_CONTEXT_REQUIRED');c.need(typeof r.retryable==='boolean'&&typeof r.complete==='boolean','$','BOOLEAN_REQUIRED');c.need(['NOT_RUN','PASS','FAIL','CANCELLED','TIMEOUT'].includes(r.engineValidation),'engineValidation','ENGINE_STATE_INVALID');
 if(r.complete){c.need(obj(r.record)&&r.record.projectId===r.projectId,'record','RECORD_PROJECT_MISMATCH');const result=validateProjectAssets(r.record);c.errors.push(...result.errors.map(e=>({...e,path:'record/'+e.path})));c.need(Array.isArray(r.record?.imports)&&r.record.imports.length>0&&r.record.imports.every(a=>a.complete===true&&a.source?.packageId===r.packageId&&a.source?.packageVersion===r.packageVersion),'record','IMPORT_RECORD_INCOMPLETE');c.need(r.status==='completed','status','COMMIT_STATE_MISMATCH');}
 if(r.status==='completed')c.need(r.complete===true,'complete','COMMIT_STATE_MISMATCH');
 if(request){c.need(validateImportRequest(request).ok,'request','REQUEST_INVALID');for(const field of ['projectId','operationId','packageId','packageVersion'])c.need(r[field]===request[field],field,'REQUEST_RESULT_MISMATCH');if(r.complete)c.need(Array.isArray(r.record?.imports)&&request.assetIds?.every(id=>r.record.imports.some(a=>a.assetId===id))&&r.record.imports.every(a=>request.assetIds?.includes(a.assetId)),'record','REQUEST_ASSET_MISMATCH');}
 return c.result();
}
export function validateUninstallRequest(r){
 const c=check();if(!obj(r))return {ok:false,errors:[{path:'$',code:'OBJECT_REQUIRED'}]};identity(c,r);c.need(id(r.operationId),'operationId','REQUEST_ID_INVALID');c.need(['inspect','remove'].includes(r.mode),'mode','MODE_INVALID');c.need(hash(r.installIntegritySha256),'installIntegritySha256','HASH_INVALID');if(r.mode==='remove')c.need(id(r.inspectionId),'inspectionId','INSPECTION_REQUIRED');return c.result();
}
export function validateUninstallResult(r){
 const c=check();if(!obj(r))return {ok:false,errors:[{path:'$',code:'OBJECT_REQUIRED'}]};identity(c,r);c.need(id(r.operationId),'operationId','REQUEST_ID_INVALID');c.need(['allow','blocked','unknown'].includes(r.decision),'decision','DECISION_INVALID');c.need(text(r.code)&&text(r.message),'$','ERROR_CONTEXT_REQUIRED');c.need(typeof r.retryable==='boolean'&&typeof r.referenceScanComplete==='boolean','$','BOOLEAN_REQUIRED');c.need(r.projectFilesRemoved===false,'projectFilesRemoved','PROJECT_REMOVAL_FORBIDDEN');c.need(Array.isArray(r.projectChecks)&&Array.isArray(r.requiredBy),'$','ARRAY_REQUIRED');
 for(const [i,p] of (Array.isArray(r.projectChecks)?r.projectChecks:[]).entries()){
  c.need(obj(p)&&id(p.projectId),`projectChecks/${i}`,'PROJECT_ID_INVALID');
  c.need(obj(p)&&['known','unknown'].includes(p.record)&&['match','changed','missing','unknown'].includes(p.files)&&['present','missing','unknown'].includes(p.criticalDependencies)&&typeof p.independent==='boolean',`projectChecks/${i}`,'PROOF_INVALID');
  if(p?.independenceRevalidated!==undefined)c.need(typeof p.independenceRevalidated==='boolean',`projectChecks/${i}/independenceRevalidated`,'BOOLEAN_REQUIRED');
  if(p?.installationReferences!==null)paths(c,p?.installationReferences,`projectChecks/${i}/installationReferences`);
 }
 for(const [i,d] of (Array.isArray(r.requiredBy)?r.requiredBy:[]).entries())c.need(obj(d)&&id(d.packageId)&&version(d.packageVersion),`requiredBy/${i}`,'DEPENDENCY_ID_INVALID');
 if(r.decision==='allow'){
  c.need(r.referenceScanComplete===true,'referenceScanComplete','REFERENCE_UNKNOWN');c.need(r.requiredBy?.length===0,'requiredBy','PACKAGE_REQUIRED');
  c.need(Array.isArray(r.projectChecks)&&r.projectChecks.every(p=>p?.record==='known'&&(p.files==='match'||p.files==='changed'&&p.independenceRevalidated===true)&&p.criticalDependencies==='present'&&p.independent===true&&Array.isArray(p.installationReferences)&&p.installationReferences.length===0),'projectChecks','PROJECT_STILL_DEPENDENT');
 }
 return c.result();
}
export function validateSeriesMap(map){
 const c=check();if(!obj(map))return {ok:false,errors:[{path:'$',code:'OBJECT_REQUIRED'}]};c.need(map.schemaVersion==='1'&&['draft','approved'].includes(map.status),'$','MAPPING_VERSION_INVALID');c.need(Array.isArray(map.entries),'entries','ARRAY_REQUIRED');const seen=new Set();
 for(const [i,e] of (Array.isArray(map.entries)?map.entries:[]).entries()){
  const k=e?.packageId+'@'+e?.packageVersion;c.need(obj(e)&&id(e.packageId)&&version(e.packageVersion),`entries/${i}`,'PACKAGE_ID_INVALID');c.need(!seen.has(k),`entries/${i}`,'MAPPING_DUPLICATE');seen.add(k);
  c.need(['supported','uncertain'].includes(e?.evidenceStatus)&&Array.isArray(e?.evidence)&&e.evidence.length>0&&e.evidence.every(text),`entries/${i}`,'MAPPING_EVIDENCE_REQUIRED');
  c.need(['toolkit','asset_pack','demo','vfx_recipes'].includes(e?.packageType),`entries/${i}/packageType`,'PACKAGE_TYPE_INVALID');
  if(e?.evidenceStatus==='supported'){c.need(id(e.seriesId),`entries/${i}`,'SERIES_ID_INVALID');if(e.packageType==='asset_pack')c.need(['base','expansion'].includes(e.seriesRole),`entries/${i}`,'SERIES_ROLE_INVALID');else c.need(e.seriesRole===undefined&&e.basePackId===undefined,`entries/${i}`,'ROLE_ONLY_FOR_ASSET_PACK');if(e.seriesRole==='expansion')c.need(id(e.basePackId)&&e.basePackId!==e.packageId,`entries/${i}`,'BASE_PACK_INVALID');else c.need(e.basePackId===undefined,`entries/${i}`,'BASE_PACK_ONLY_FOR_EXPANSION');}
  else c.need(e.seriesId===undefined&&e.seriesRole===undefined&&e.basePackId===undefined,`entries/${i}`,'UNCERTAIN_MAPPING_MUST_NOT_GROUP');
 }
 return c.result();
}
// A draft or an untrusted table never groups a legacy package. No prefix/name guessing.
export function legacySeries(m,map,{trusted=false}={}){
 if(!trusted||map?.status!=='approved'||!validateSeriesMap(map).ok)return null;
 const e=map.entries.find(e=>e.packageId===m.packageId&&e.packageVersion===m.packageVersion&&e.evidenceStatus==='supported');
 return e?{seriesId:e.seriesId,...(e.seriesRole?{seriesRole:e.seriesRole}:{}),...(e.basePackId?{basePackId:e.basePackId}:{})}:null;
}
async function contained(root,ref){
 if(!safePackagePath(ref))throw Error('UNSAFE_PATH');const base=await fs.realpath(root),target=path.resolve(base,...ref.split('/')),real=await fs.realpath(target);if(real.toLowerCase()!==target.toLowerCase()||path.relative(base,real).startsWith('..')||!(await fs.stat(real)).isFile())throw Error('UNSAFE_FILE');
 // Reject reparse/symlink components, even if they point inside the root.
 let cursor=base;for(const part of ref.split('/')){cursor=path.join(cursor,part);if((await fs.lstat(cursor)).isSymbolicLink())throw Error('UNSAFE_LINK');}return real;
}
export async function validateManifestFiles(m,{packageRoot,closureRoot=packageRoot}={}){
 const shape=validateManifest(m);if(!shape.ok)return shape;const c=check();if(!packageRoot)return {ok:false,errors:[{path:'$',code:'PACKAGE_ROOT_REQUIRED'}]};
 for(const [i,a] of m.assets.entries()){
  try{const file=await contained(packageRoot,a.ref),bytes=await fs.readFile(file);c.need(bytes.length===a.bytes&&crypto.createHash('sha256').update(bytes).digest('hex')===a.sha256,`assets/${i}`,'RESOURCE_CHANGED');for(const ref of a.dependsOn)await contained(packageRoot,ref);}catch(error){c.need(false,`assets/${i}`,error.code==='ENOENT'?'RESOURCE_MISSING':error.message);}
 }
 for(const field of ['skills','licenses','provenance'])for(const [i,e] of (m[field]||[]).entries())try{await contained(packageRoot,e.ref);}catch{c.need(false,`${field}/${i}`,'DECLARED_FILE_MISSING');}
 if(m.starter){try{
  const file=await contained(closureRoot,m.starter.closure),raw=await fs.readFile(file,'utf8'),lines=raw.split(/\r?\n/).filter(l=>l&&!l.startsWith('#'));paths(c,lines,'starter/closure');
  const prefix=m.starter.root==='.'?'':m.starter.root+'/';const required=[prefix+'project.godot',prefix+m.starter.scene.slice(6)];for(const r of required)c.need(lines.includes(r),'starter/closure','ENTRY_NOT_IN_CLOSURE');
  for(const r of lines)await contained(packageRoot,r);
 }catch(error){c.need(false,'starter/closure',error.code==='ENOENT'?'CLOSURE_FILE_MISSING':'CLOSURE_INVALID');}}
 return {...c.result(),signature:'NOT_CHECKED',runtimeDependencies:'NOT_PROVEN'};
}
async function cli(){
 const args=process.argv.slice(2),file=args.shift(),options={};if(!file)throw Error('Usage: node tools/packages/validate-manifest.mjs manifest.json [--package-root DIR] [--closure-root DIR]');
 while(args.length){const name=args.shift(),value=args.shift();if(!value||!['--package-root','--closure-root'].includes(name))throw Error('CLI_ARGUMENT_INVALID');options[name==='--package-root'?'packageRoot':'closureRoot']=value;}
 const m=JSON.parse(await fs.readFile(file,'utf8'));const result=options.packageRoot?await validateManifestFiles(m,options):validateManifest(m);console.log(JSON.stringify(result,null,2));process.exitCode=result.ok?0:1;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))cli().catch(()=>{console.error(JSON.stringify({ok:false,errors:[{path:'$',code:'MANIFEST_READ_OR_ARGUMENT_FAILED'}]}));process.exitCode=1;});
