import {revertDraft} from '../canvas/draft-revert.mjs';
import fs from 'node:fs';
import {runtimeComponentMatches,enemyParameterUpgrade} from '../canvas/enemy-parameters.mjs';
import {containerDelta} from '../canvas/containers.mjs';
import {semanticDelta,placementApplyIds} from '../canvas/semantic-contract.mjs';
import {originalSceneHash,semanticScript,semanticScriptMatches} from '../canvas/semantic-scene.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {config,hash} from '../../godot/config.mjs';
import {assertIdle} from '../../platformer/adapter/service.mjs';
import {atomicJson,readJson} from '../../../settings/ownership.mjs';
import {pending,recordEdit,historyEdit,same} from '../../platformer/model.mjs';
import {profile,validate,entities,creatorFacts,applyOperations,delta,digest,fail,orderOperations} from './contract.mjs';
import {readbackObservations,appliedReadbackMatches,worldLayoutReadbackMatches,confirmedWorldDraft} from './readback.mjs';
import {serializeDefinition,confirmedBaseline} from './baseline-confirmation.mjs';
const exec=promisify(execFile);
const work=new URL('../../../../work/p8-metroidvania-adapter-r1/jobs/',import.meta.url);
function target(p){
 if(!p||!path.isAbsolute(p.rootPath||'')||!fs.existsSync(p.rootPath))fail('PROJECT_IDENTITY_MISMATCH');
 const root=fs.realpathSync(p.rootPath),file=path.join(root,'metroidvania-adapter.json');
 const scoped=rel=>{if(typeof rel!=='string'||rel.includes('..')||path.isAbsolute(rel))fail('PROJECT_IDENTITY_MISMATCH');const f=path.join(root,rel);if(fs.realpathSync(f).toLowerCase()!==f.toLowerCase())fail('PROJECT_IDENTITY_MISMATCH');return f;};
 const marker=readJson(scoped('metroidvania-adapter.json'));
 if(marker.project_id!==p.projectId||marker.profile_id!==profile.profile_id||marker.root_path.toLowerCase()!==root.toLowerCase())fail('PROJECT_IDENTITY_MISMATCH');
 for(const [rel,pin]of Object.entries(marker.immutable_files))if(!runtimeComponentMatches(rel,pin,scoped(rel))&&!(rel.startsWith('rooms/')&&originalSceneHash(scoped(rel))===pin))fail('STALE_STATE','Pinned Runtime/Room/MetSys identity changed: '+rel);
 if(fs.existsSync(path.join(root,'kokora-semantic-layer.gd'))&&!semanticScriptMatches(scoped('kokora-semantic-layer.gd')))fail('STALE_STATE','Semantic presentation component changed');
 scoped('content.json');scoped('MapData.txt');
 return {root,marker,file};
}
async function idle(){
 const {stdout}=await exec('powershell.exe',['-NoProfile','-Command',"[Console]::Write((ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'Godot*' } | Select-Object ProcessId,Name) -Compress))"],{windowsHide:true,timeout:10000});
 let processes;try{processes=JSON.parse(stdout.trim());}catch{fail('PROCESS_STATE_UNKNOWN');}
 assertIdle(processes);
}
export async function engine(p,job){
 const c=config();const {stdout:version}=await exec(c.consoleExecutable,['--version'],{windowsHide:true,timeout:10000});
 if(version.trim()!==profile.engine||c.expectedVersion!==profile.engine)fail('ENGINE_VERSION_MISMATCH');
 fs.mkdirSync(work,{recursive:true});const name=crypto.randomUUID(),file=new URL(name+'.json',work);
 fs.writeFileSync(file,JSON.stringify({...job,...(job.mode==='write'&&Object.values(job.definition.rooms).some(r=>r.enemies.some(e=>['health','damage','speed'].some(k=>e[k]!==undefined)))?{runtime_parameters:enemyParameterUpgrade(p.rootPath)}:{}),...(job.mode==='write'&&job.definition?.creator.semantic?{semantic_script:semanticScript()}:{}),project_root:p.rootPath,project_id:p.projectId,profile_id:profile.profile_id}));
 let stdout,stderr;
 try{({stdout,stderr}=await exec(c.consoleExecutable,['--headless','--path',p.rootPath,'--script',fileURLToPath(new URL('./engine.gd',import.meta.url)),'--',fileURLToPath(file)],{windowsHide:true,timeout:30000,maxBuffer:4*1024*1024}));}
 catch(e){fs.writeFileSync(new URL(name+'.log',work),String(e.stdout||'')+'\n'+String(e.stderr||''));fail('UNKNOWN','Native execution ended without confirmed result; read before any retry');}
 fs.writeFileSync(new URL(name+'.log',work),stdout+'\n'+stderr);
 if(/SCRIPT ERROR:|ERROR:/m.test(stdout+'\n'+stderr))fail('UNKNOWN','Godot error; retained job/log');
 const line=stdout.split(/\r?\n/).find(x=>x.startsWith('METROIDVANIA_ADAPTER_JSON:'));if(!line)fail('UNKNOWN');
 const value=JSON.parse(line.slice('METROIDVANIA_ADAPTER_JSON:'.length));if(value.error)fail(value.error);return value;
}
export async function readProject(project,currentRoom){
 const p=structuredClone(project);
 target(p);const n=await engine(p,{mode:'read'});validate(n.definition);
 if(n.project_id!==p.projectId||n.player_save_read!==false)fail('PROJECT_IDENTITY_MISMATCH');
 const obs=readbackObservations(n);
 if(obs.some(x=>!x.pass))throw Object.assign(Error('READBACK_MISMATCH'),{code:'READBACK_MISMATCH',
  readback:{stage:'METROIDVANIA_ENGINE_OBSERVATIONS',expectedSource:'content.json',actualSource:'Godot offline scene instances',mismatches:obs.flatMap(x=>x.mismatches||[])}});
 return {...n,modules:entities(n.definition),revision:n.definition.creator.revision,fingerprint:digest({content:n.content_hash,map:n.map_hash,...(n.definition.creator.world_layout?{rooms:n.room_hashes}:{})}),observations:obs,sceneFacts:creatorFacts(n.definition,currentRoom||n.definition.start.room_id)};
}
export function freezeChangeSet(p,n,{id='mv-'+crypto.randomUUID(),room_id=n.definition.start.room_id,operations,preserve=[]}){
 const next=applyOperations(n.definition,operations,preserve),before=entities(n.definition),after=entities(next);
 return {id,project_id:p.projectId,profile_id:profile.profile_id,room_id,revision:n.revision,source_fingerprint:n.fingerprint,mapping_mode:'GODOT_2D_LOCAL',operations,preserve,
  changes:operations.map(op=>({room_id:op.room_id||before.find(m=>m.instance_id===op.object_id)?.room_id||after.find(m=>m.instance_id===op.object_id)?.room_id,object_id:op.object_id,operation:op.operation,before:before.find(m=>m.instance_id===op.object_id)||null,after:after.find(m=>m.instance_id===op.object_id)||null,reason:op.reason||'Explicit creator change',source:op.source||'KOKORA'}))};
}
export async function applyChangeSet(project,requestedChange,onProgress=()=>{}){
 const p=structuredClone(project),change=structuredClone(requestedChange);
 const {root}=target(p);
 onProgress('PROJECT_CHECK');
 if(!change||change.project_id!==p.projectId||change.profile_id!==profile.profile_id||!/^mv-[a-zA-Z0-9-]{1,80}$/.test(change.id||'')||change.mapping_mode!=='GODOT_2D_LOCAL')fail('PROJECT_IDENTITY_MISMATCH');
 await idle();fs.mkdirSync(path.join(root,'.godot'),{recursive:true});const lock=path.join(root,'.godot/metroidvania-adapter-write.lock');
 let handle;try{handle=fs.openSync(lock,'wx');}catch{fail('APPLY_BUSY_OR_UNKNOWN');}
 try{
  const current=await readProject(p),intent=digest({operations:change.operations,preserve:change.preserve||[]});
  const receipt=current.definition.creator.receipts[change.id];
  if(receipt){if(receipt.intent_hash!==intent)fail('CHANGESET_ID_REUSED');if(digest(entities(current.definition))!==receipt.result_hash)fail('STALE_STATE');return {status:'APPLIED',idempotent:true,disk_written:false,readback:current};}
  if(change.revision!==current.revision||change.source_fingerprint!==current.fingerprint)fail('STALE_STATE');
  onProgress('VALIDATION');
  const next=applyOperations(current.definition,change.operations,change.preserve||[]);
  if(Object.keys(current.definition.creator.receipts).length>=64)fail('RECEIPTS_FULL');
  next.creator={...next.creator,revision:current.revision+1,receipts:{...current.definition.creator.receipts,[change.id]:{intent_hash:intent,result_hash:digest(entities(next))}}};
  await idle();target(p);
  let result;
  try{onProgress('GODOT_WRITE');await engine(p,{mode:'write',definition:next,content_hash:current.content_hash,map_hash:current.map_hash,room_hashes:current.room_hashes,semantic_hash:fs.existsSync(path.join(root,'kokora-semantic-layer.gd'))?hash(path.join(root,'kokora-semantic-layer.gd')):null});
   if(Object.keys(next.rooms).some(id=>!current.definition.rooms[id])){await idle();const c=config(),indexed=await exec(c.consoleExecutable,['--headless','--editor','--import','--quit','--path',p.rootPath],{windowsHide:true,timeout:60000,maxBuffer:4*1024*1024});fs.writeFileSync(new URL(change.id+'-room-index.log',work),indexed.stdout+'\n'+indexed.stderr);if(/SCRIPT ERROR:|ERROR:/m.test(indexed.stdout+'\n'+indexed.stderr))fail('UNKNOWN');}
  }
  catch(e){return {status:e.code==='NOT_APPLIED'||e.code==='STALE_STATE'?'NOT_APPLIED':'UNKNOWN',error_class:e.code,no_retry:true};}
  try{onProgress('READBACK');result=await readProject(p);}catch(e){return {status:'UNKNOWN',error_class:e.code,no_retry:true};}
  let matched=same(result.definition,next);
  if(!matched&&next.creator.world_layout){try{const serialized=await serializeDefinition(next);
   matched=serialized.contentHash===result.content_hash&&worldLayoutReadbackMatches(next,result.definition,serialized.definition);
  }catch{/* No confirmed native representation: retain UNKNOWN, never repeat the write. */}}
  return {status:matched?'APPLIED':'UNKNOWN',disk_written:true,readback:result,no_retry:true};
 }finally{fs.closeSync(handle);fs.unlinkSync(lock);}
}
// Family extension of the same KOKORA Draft/recordEdit/pending/history/atomic storage seam.
export function createMetroidvania({reader=readProject,writer=applyChangeSet,serializer=serializeDefinition}={}){
 function filename(p){target(p);const dir=path.join(p.rootPath,'.kokora');if(fs.existsSync(dir)&&fs.realpathSync(dir).toLowerCase()!==dir.toLowerCase())fail('PROJECT_IDENTITY_MISMATCH');return path.join(dir,'metroidvania-draft.json');}
 function load(p){const d=readJson(filename(p));if(d.projectId!==p.projectId||d.canvasId!==(p.canvasId||null)||d.profileId!==profile.profile_id)fail('PROJECT_IDENTITY_MISMATCH');return d;}
 function persist(p,d,prior=null){const f=filename(p);fs.mkdirSync(path.dirname(f),{recursive:true});atomicJson(f,d,{expectedBase:prior});return {draft:d,pending:pending(d)};}
 function check(d,revision){if(revision!==d.revision)fail('STALE_STATE');if(['UNKNOWN','APPLYING','CONFLICT'].includes(d.application.state))fail('READBACK_REQUIRED');}
 return {
  async activate(project){const p=structuredClone(project),f=filename(p);if(fs.existsSync(f)){const d=load(p);return d.application.state==='APPLYING'?persist(p,{...d,application:{...d.application,state:'UNKNOWN'}},d):{draft:d,pending:pending(d)};}
   const n=await reader(p);return persist(p,{projectId:p.projectId,canvasId:p.canvasId||null,profileId:profile.profile_id,mappingMode:'GODOT_2D_LOCAL',revision:0,engineRevision:n.revision,baseFingerprint:n.fingerprint,applied:n.modules,modules:n.modules,appliedDefinition:n.definition,definition:n.definition,undo:[],redo:[],application:{state:'SYNCED'}});},
  state(p){const d=load(p);return {draft:d,pending:pending(d)};},
  save(p,{revision,operations,preserve=[],history,revert}){const d=load(p);if(revision!==d.revision)fail('STALE_STATE');let next;const warnings=[];
   if(revert){if(['UNKNOWN','APPLYING','CONFLICT'].includes(d.application.state))fail('READBACK_REQUIRED');next=revertDraft(d,revert);}
   else if(history){if(!['UNDO','REDO'].includes(history))fail('UNSUPPORTED_OPERATION');next=historyEdit(d,history);
    // Restore the authoritative creator snapshot corresponding to the generic module history.
    const edits=deltaFromModules(d.modules,next.modules);
    next.definition=edits.length?applyOperations(d.definition,edits,preserve,warnings):structuredClone(d.definition);
   }else{const definition=applyOperations(d.definition,operations,preserve,warnings);next=recordEdit(d,entities(definition));next.definition=definition;}
   next.revision++;next.validationWarnings=warnings;next.application=['UNKNOWN','APPLYING','CONFLICT'].includes(d.application.state)?structuredClone(d.application):{state:pending(next).length?'PENDING':'SYNCED'};return persist(p,next,d);},
  async apply(project,body,onProgress=()=>{}){
   const p=structuredClone(project),{revision,room_id,mode='all',ids,preserve=[]}=structuredClone(body);
   const d=load(p);check(d,revision);
   if(!['current','selected','all'].includes(mode))fail('APPLY_SCOPE_INVALID');
   const selected=mode==='all'?null:ids;if(selected&&(!selected.length||selected.some(id=>!pending(d).includes(id))||mode==='current'&&selected.length!==1))fail('APPLY_SCOPE_INVALID');
   const operations=delta(d.appliedDefinition,d.definition,placementApplyIds(d,selected));if(!operations.length)fail('NO_PENDING_CHANGES');
   const change=freezeChangeSet(p,{definition:d.appliedDefinition,revision:d.engineRevision,fingerprint:d.baseFingerprint},{room_id,operations,preserve});
   const applying=persist(p,{...d,application:{state:'APPLYING',change}},d).draft;
   let r;try{r=await writer(p,change,onProgress);}catch(e){return persist(p,{...d,application:{state:'NOT_APPLIED',error:e.code||e.message,detail:e.message}},applying);}
   if(r.status!=='APPLIED')return persist(p,{...d,application:{state:r.status,change,result:r}},applying);
   const n=r.readback,current=confirmedWorldDraft(d,applyOperations(d.appliedDefinition,change.operations,preserve),n.definition);return persist(p,{...current,revision:d.revision+1,engineRevision:n.revision,baseFingerprint:n.fingerprint,applied:n.modules,appliedDefinition:n.definition,undo:[],redo:[],application:{state:pending({...current,applied:n.modules}).length?'PENDING':'SYNCED',result:{status:r.status,changes:change.changes,readback:{confirmed:n.observations?.filter(o=>o.pass).length??null,total:n.observations?.length??null}}}},applying);
  },
  async reconcile(project,{revision}){const p=structuredClone(project),d=load(p);if(d.revision!==revision)fail('STALE_STATE');const n=await reader(p);
   if(d.lastConfirmedApplied&&n.fingerprint===d.baseFingerprint&&appliedReadbackMatches(d,n))return {draft:d,pending:pending(d)};
   // A receipt can exist even when the final baseline replacement itself failed.
   // Explicit Reconcile still proves the full native intent/result below; it never writes Godot.
   if((d.application.state==='UNKNOWN'&&d.application.result?.disk_written===true||['UNKNOWN','APPLYING'].includes(d.application.state)&&!d.application.result)&&d.application.change?.operations?.length){
    if(fs.existsSync(path.join(p.rootPath,'.godot/metroidvania-adapter-write.lock')))fail('APPLY_BUSY_OR_UNKNOWN');
    const change=d.application.change;
    if(change.project_id!==p.projectId||change.profile_id!==profile.profile_id||change.revision!==d.engineRevision||change.source_fingerprint!==d.baseFingerprint||change.mapping_mode!=='GODOT_2D_LOCAL'||n.project_id!==p.projectId||n.player_save_read!==false)fail('PROJECT_IDENTITY_MISMATCH');
    if(n.revision!==d.engineRevision+1||!n.observations?.length||n.observations.some(o=>!o.pass))fail('APPLIED_RESULT_NOT_PROVEN');
    const intended=applyOperations(d.appliedDefinition,change.operations,change.preserve||[]),intentHash=digest({operations:change.operations,preserve:change.preserve||[]}),resultHash=digest(entities(intended)),receipt=n.definition.creator.receipts[change.id];
    if(!receipt||receipt.intent_hash!==intentHash||receipt.result_hash!==resultHash)fail('APPLY_RECEIPT_MISMATCH');
    intended.creator={...intended.creator,revision:n.revision,receipts:{...intended.creator.receipts,[change.id]:receipt}};
    const serialized=await serializer(intended);
    if(serialized.contentHash!==n.content_hash||!worldLayoutReadbackMatches(intended,n.definition,serialized.definition))fail('APPLIED_RESULT_NOT_PROVEN');
    const intent={definition:n.definition,modules:n.modules,intentHash,resultHash,items:change.operations.map(o=>({id:o.object_id,roomId:o.room_id,operation:o.operation}))},next=confirmedBaseline(p,d,n,intent,{serializedContentHash:serialized.contentHash,confirmedAt:new Date().toISOString(),originalDraftMtime:fs.statSync(filename(p)).mtime.toISOString()}),current=confirmedWorldDraft(d,intended,n.definition);
    next.definition=current.definition;next.modules=current.modules;next.application.state=pending(next).length?'PENDING':'SYNCED';
    if(hash(path.join(p.rootPath,'content.json'))!==n.content_hash||hash(path.join(p.rootPath,'MapData.txt'))!==n.map_hash||Object.entries(n.room_hashes||{}).some(([file,pin])=>hash(path.join(p.rootPath,file.replace(/^res:\/\//,'')))!==pin))fail('STALE_STATE');
    const value=persist(p,next,d);if(!same(load(p),next))fail('BASELINE_WRITE_UNCONFIRMED');return value;
   }
   if(same(n.modules,d.applied))return persist(p,{...d,engineRevision:n.revision,baseFingerprint:n.fingerprint,application:{state:pending(d).length?'PENDING':'SYNCED',readback:'NOT_APPLIED'}},d);
   if(same(n.modules,d.modules))return persist(p,{...d,revision:d.revision+1,engineRevision:n.revision,baseFingerprint:n.fingerprint,applied:n.modules,appliedDefinition:n.definition,application:{state:'SYNCED',readback:'APPLIED'}},d);
   return persist(p,{...d,application:{state:'CONFLICT',readback:'EXTERNAL_CHANGE'}},d);
  }
 };
}
function deltaFromModules(a,b){
 // Reuse the family delta mapper without creating a second undo log or task system.
 const index=items=>Object.fromEntries(items.map(m=>[m.instance_id,m]));const before=index(a),after=index(b),operations=[];
 for(const key of new Set([...Object.keys(before),...Object.keys(after)])){
  const x=before[key],y=after[key];if(same(x,y))continue;const m=y||x,base={room_id:m.room_id,object_id:key};
  const semantic=semanticDelta(x,y);if(semantic){operations.push(...semantic);continue;}
  if(m.module_type==='CONTAINER')operations.push(...containerDelta(x,y));
  else if(m.module_type==='CONNECTION')operations.push({...base,operation:!x?'add_connection':!y?'remove_connection':'update_connection',...(y?{connection:y.properties}:{})});
  else if(!x)operations.push({...base,operation:'add_module',module:y});
  else if(!y)operations.push({...base,operation:'remove_module'});
  else{if(!same(x.position,y.position))operations.push({...base,operation:'move_module',position:y.position});if(!same(x.properties,y.properties))operations.push({...base,operation:'set_module_properties',properties:y.properties});}
 }
 return orderOperations(operations);
}
