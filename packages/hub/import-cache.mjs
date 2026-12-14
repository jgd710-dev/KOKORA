// Optional pre-imported media only. The caller always performs Godot validation.
// Only the versioned resource filesystem index may travel under editor/.
// No window/layout state, background worker or permission/configuration changes.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {gameFiles,sourceVersion} from './scene-index.mjs';
const receiptName='.godot/kokora-import-cache.json',metadata=['uid_cache.bin','global_script_class_cache.cfg','editor/filesystem_cache10'];
const sha=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function file(root,rel){
 if(typeof rel!=='string'||!rel||rel.includes('\\')||rel.includes(':')||path.posix.isAbsolute(rel)||rel.split('/').some(s=>!s||s==='.'||s==='..'))throw Error('SEED_UNSAFE_PATH');
 const f=path.resolve(root,...rel.split('/')),base=path.resolve(root);
 if(!f.startsWith(base+path.sep)||fs.realpathSync(f)!==f||!fs.statSync(f).isFile())throw Error('SEED_UNSAFE_PATH');
 return f;
}
function engineIdentity(engine){
 return {version:engine.version,platform:process.platform,arch:process.arch,sha256:sha(engine.executable)};
}
function creationProjectIdentity(root){
 const text=fs.readFileSync(file(root,'project.godot'),'utf8').replaceAll('\r\n','\n').replace(/^config\/(?:use_custom_user_dir|custom_user_dir_name)=.*\r?\n/gm,'');
 return crypto.createHash('sha256').update(text).digest('hex');
}

function creationCodeIdentity(root){
 const entries=[];
 function walk(dir){for(const item of fs.readdirSync(dir,{withFileTypes:true})){
  if(item.name.startsWith('.')||item.name==='node_modules'||item.isSymbolicLink())continue;
  const full=path.join(dir,item.name);
  // P0: the creator-tour runtime (KokoraCreatorTour/ at the project root, product files with no @tool script) cannot change how any resource
  // imports. Counting it made every product update (new tour runtime version) disqualify every existing project as a seed source.
  if(item.isDirectory()&&dir===root&&item.name==='KokoraCreatorTour')continue;
  if(item.isDirectory())walk(full);
  else if(/\.(gd|cs|cfg|tscn|tres|gdshader|gdshaderinc|gdextension)$/i.test(item.name)){const rel=path.relative(root,full);entries.push([rel,sha(file(root,rel.replaceAll('\\','/')))]);}
 }}walk(root);entries.sort((a,b)=>a[0].localeCompare(b[0]));
 return crypto.createHash('sha256').update(JSON.stringify(entries)).digest('hex');
}
function outputs(text){
 const refs=[...text.matchAll(/res:\/\/\.godot\/imported\/([^"\r\n]+)/g)].map(m=>m[1]),names=new Set();
 for(const ref of refs){if(ref.includes('/')||ref.includes('\\')||ref.includes(':')||ref.startsWith('.'))throw Error('SEED_UNSAFE_PATH');names.add(ref);const stem=ref.match(/^(.*-[0-9a-f]{32})(?:\..+)?$/i)?.[1];if(!stem)throw Error('SEED_UNSUPPORTED_IMPORT');names.add(stem+'.md5');}
 return [...names].sort();
}
const describe=(root,rel)=>{const f=file(root,rel);return {path:rel,bytes:fs.statSync(f).size,sha256:sha(f)};};
function matches(root,entry){const f=file(root,entry.path);return Number.isSafeInteger(entry.bytes)&&entry.bytes>=0&&/^[a-f0-9]{64}$/.test(entry.sha256)&&fs.statSync(f).size===entry.bytes&&sha(f)===entry.sha256;}
// Called by preparation tooling only after successful real Godot import.
export function recordImportCache({source,engine}){
 const version=sourceVersion(source),resources=[];
 for(const f of gameFiles(source).filter(f=>f.endsWith('.import'))){
  const rel=path.relative(source,f).replaceAll('\\','/'),text=fs.readFileSync(f,'utf8'),input=text.match(/source_file="res:\/\/([^"\r\n]+)"/)?.[1];
  if(!input||rel!==input+'.import')continue;
  const names=outputs(text);if(!names.length)continue;
  resources.push({input:describe(source,input),settings:describe(source,rel),outputs:names.map(n=>describe(source,'.godot/imported/'+n))});
 }
 if(!resources.length)throw Error('SEED_NO_IMPORTED_RESOURCES');
 const extra=metadata.filter(n=>fs.existsSync(path.join(source,'.godot',n))).map(n=>describe(source,'.godot/'+n));
 if(sourceVersion(source)!==version)throw Error('SEED_SOURCE_CHANGED');
 const receipt={schema:1,engine:engineIdentity(engine),sourceVersion:version,project:describe(source,'project.godot'),resources,metadata:extra};
 fs.writeFileSync(path.join(source,receiptName),JSON.stringify(receipt));return {resources:resources.length,files:new Set(resources.flatMap(r=>r.outputs.map(f=>f.path))).size+extra.length,bytes:resources.reduce((n,r)=>n+r.outputs.reduce((a,f)=>a+f.bytes,0),0)+extra.reduce((n,f)=>n+f.bytes,0)};
}
export async function copyImportCache({source,target,engine,version,purpose}){
 const started=performance.now(),result={status:'ABSENT',copiedFiles:0,copiedBytes:0,changedResources:0};let staging,stageOwned=false;const sidecars=new Map(),createdSidecars=[];
 try{
  if(!fs.existsSync(path.join(source,receiptName)))return result;
  const receipt=JSON.parse(fs.readFileSync(file(source,receiptName),'utf8'));
  if(receipt.schema!==1||JSON.stringify(receipt.engine)!==JSON.stringify(engineIdentity(engine))){result.status='INCOMPATIBLE_ENGINE';return result;}
  if(receipt.project?.path!=='project.godot'||!matches(source,receipt.project)){result.status='INCOMPATIBLE_SETTINGS';return result;}
  if(!Array.isArray(receipt.resources)||!Array.isArray(receipt.metadata))throw Error('SEED_INVALID_RECEIPT');
  if((purpose==='creation'||purpose==='capture')&&(creationProjectIdentity(source)!==creationProjectIdentity(target)||creationCodeIdentity(source)!==creationCodeIdentity(target))){result.status='INCOMPATIBLE_PROJECT';return result;}
  const selected=new Map();let matched=0;
  for(const resource of receipt.resources){
   if(resource.settings?.path!==resource.input?.path+'.import')throw Error('SEED_INVALID_RECEIPT');
   if(!fs.existsSync(path.join(source,resource.input.path))||!fs.existsSync(path.join(source,resource.settings.path))||!matches(source,resource.input)||!matches(source,resource.settings)){result.changedResources++;continue;}
   if(purpose==='creation'||purpose==='capture'){
    if(!matches(target,resource.input)){result.changedResources++;continue;}
    if(fs.existsSync(path.join(target,resource.settings.path))){if(!matches(target,resource.settings)){result.changedResources++;continue;}}
    else sidecars.set(resource.settings.path,resource.settings);
   }
   const text=fs.readFileSync(file(source,resource.settings.path),'utf8'),allowed=outputs(text).map(n=>'.godot/imported/'+n);
   if(text.match(/source_file="res:\/\/([^"\r\n]+)"/)?.[1]!==resource.input.path||!Array.isArray(resource.outputs)||resource.outputs.length!==allowed.length||new Set(resource.outputs.map(f=>f.path)).size!==allowed.length)throw Error('SEED_INVALID_RECEIPT');
   for(const entry of resource.outputs){
    if(!allowed.includes(entry.path)||!matches(source,entry))throw Error('SEED_CACHE_INVALID');
    if(selected.has(entry.path)&&selected.get(entry.path).sha256!==entry.sha256)throw Error('SEED_INVALID_RECEIPT');selected.set(entry.path,entry);
   }matched++;
  }
  if(!matched){result.status='NO_MATCHING_RESOURCES';return result;}
  if(receipt.sourceVersion===version)for(const entry of receipt.metadata){
   if(!metadata.map(n=>'.godot/'+n).includes(entry.path)||!matches(source,entry))throw Error('SEED_CACHE_INVALID');selected.set(entry.path,entry);
  }
  // New disposable preview only. Commit the fully verified copy atomically.
  if(fs.existsSync(path.join(target,'.godot')))throw Error('SEED_TARGET_NOT_EMPTY');
  const imported=purpose==='capture'?gameFiles(source).filter(f=>f.endsWith('.import')).map(f=>path.relative(source,f).replaceAll('\\','/')):[];
  result.skipEditorImportSafe=purpose==='capture'&&receipt.sourceVersion===version&&result.changedResources===0&&matched===receipt.resources.length&&matched===imported.length&&imported.every(p=>receipt.resources.some(r=>r.settings.path===p))&&receipt.metadata.some(m=>m.path==='.godot/global_script_class_cache.cfg');
  result.validationMs=Number((performance.now()-started).toFixed(3));const parent=path.dirname(path.resolve(target));if(fs.realpathSync(parent)!==parent||fs.realpathSync(target)!==path.resolve(target))throw Error('SEED_UNSAFE_PATH');
  staging=path.join(parent,'import-seed-'+crypto.randomUUID());fs.mkdirSync(staging);stageOwned=true;
  const entries=[...selected.values()],folders=new Set(entries.map(entry=>path.dirname(path.join(staging,...entry.path.slice('.godot/'.length).split('/')))));
  for(const folder of folders)fs.mkdirSync(folder,{recursive:true});
  // Bounded file I/O within this one request; all checks still complete before
  // publication. Wait for every worker before cleaning unpublished staging.
  let cursor=0,failure;
  const worker=async()=>{while(!failure&&cursor<entries.length){const entry=entries[cursor++];try{const from=file(source,entry.path),to=path.join(staging,...entry.path.slice('.godot/'.length).split('/'));await fs.promises.copyFile(from,to,fs.constants.COPYFILE_EXCL);const bytes=await fs.promises.readFile(to);if(bytes.length!==entry.bytes||crypto.createHash('sha256').update(bytes).digest('hex')!==entry.sha256)throw Error('SEED_COPY_CHANGED');}catch(error){failure=error;}}};
  await Promise.all(Array.from({length:4},worker));if(failure)throw failure;
  // These absent files are Godot-generated descriptions for the exact same
  // inputs/settings/engine, never replacements for existing project settings.
  for(const entry of sidecars.values()){
   const dest=path.join(target,entry.path);if(fs.realpathSync(path.dirname(dest))!==path.dirname(dest))throw Error('SEED_UNSAFE_PATH');
   await fs.promises.copyFile(file(source,entry.path),dest,fs.constants.COPYFILE_EXCL);createdSidecars.push(entry);
   if(!matches(target,entry))throw Error('SEED_COPY_CHANGED');
  }
  fs.writeFileSync(path.join(staging,'.gdignore'),'');fs.renameSync(staging,path.join(target,'.godot'));staging=null;
  result.generatedSidecars=createdSidecars.length;
  result.copyMs=Number((performance.now()-started-result.validationMs).toFixed(3));result.status='COPIED';result.matchedResources=matched;result.copiedFiles=selected.size;result.copiedBytes=[...selected.values()].reduce((n,f)=>n+f.bytes,0);result.metadataCopied=receipt.sourceVersion===version;
 }catch(error){result.status='REJECTED';result.reason=/^SEED_[A-Z_]+$/.test(error.message)?error.message:(error.code||'SEED_INVALID_RECEIPT');}
 finally{
  if(result.status!=='COPIED')for(const entry of createdSidecars){try{if(matches(target,entry))fs.unlinkSync(path.join(target,entry.path));}catch{}}
  // Only our unique, unpublished staging directory is removed on failure.
  if(stageOwned&&staging&&fs.existsSync(staging)&&path.dirname(staging)===path.dirname(path.resolve(target))&&/^import-seed-[0-9a-f-]{36}$/.test(path.basename(staging))&&fs.realpathSync(staging)===staging)fs.rmSync(staging,{recursive:true,force:true});
  result.ms=Math.round(performance.now()-started);
 }
 return result;
}
// Existing preview reuse receipts can cheaply detect removed/replaced cache files.
export function importCacheState(target){
 const folder=path.join(target,'.godot/imported');if(!fs.existsSync(folder))return null;
 const paths=fs.readdirSync(folder).map(n=>'.godot/imported/'+n).concat(metadata.filter(n=>fs.existsSync(path.join(target,'.godot',n))).map(n=>'.godot/'+n));
 return paths.map(rel=>{const f=file(target,rel),stat=fs.statSync(f);return {path:rel,bytes:stat.size,mtimeMs:stat.mtimeMs,sha256:sha(f)};});
}
export function validImportCacheState(target,state){
 try{
  if(!Array.isArray(state)||!state.length)return false;
  for(const entry of state){
   if(!/^\.godot\/imported\/[^/\\:]+$/.test(entry.path)&&!metadata.map(n=>'.godot/'+n).includes(entry.path))return false;
   const f=file(target,entry.path),stat=fs.statSync(f);
   if(stat.size!==entry.bytes||sha(f)!==entry.sha256)return false;
   entry.bytes=stat.size;entry.mtimeMs=stat.mtimeMs;
  }return true;
 }catch{return false;}
}
