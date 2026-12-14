import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {config,hash} from '../../godot/config.mjs';
import {profile,modules,validateInstances,applyOperations,error} from './contract.mjs';
import {spatialFacts} from '../spatial.mjs';
import {levelScope} from '../basic/scope.mjs';
const exec=promisify(execFile),here=fileURLToPath(new URL('./',import.meta.url));
const work=fileURLToPath(new URL('../../../../work/p8-platformer-adapter-r1/',import.meta.url));
const canonical=v=>JSON.stringify(v&&typeof v==='object'?Array.isArray(v)?v.map(x=>JSON.parse(canonical(x))):Object.fromEntries(Object.keys(v).sort().map(k=>[k,JSON.parse(canonical(v[k]))])):v);
const digest=v=>{try{
 const check=x=>{if(x===null||typeof x==='string'||typeof x==='boolean')return;
  if(typeof x==='number'&&Number.isFinite(x))return;
  if(x&&typeof x==='object'){for(const y of Object.values(x))check(y);return;}
  throw Error('Non-JSON value');};check(v);
 return crypto.createHash('sha256').update(canonical(v)).digest('hex');
 }catch{throw error('VALIDATION_FAILED','Intent must contain finite JSON values');}};
export const RESOURCE='config/platformer-level.tres';
export function assertIdle(processes){
 if(!Array.isArray(processes)||processes.length)throw error('VALIDATION_FAILED','Godot editor/play/unknown process is present; offline Apply requires complete exit');
}
async function idle(){
 const {stdout}=await exec('powershell.exe',['-NoProfile','-Command',"[Console]::Write((ConvertTo-Json -InputObject @(Get-CimInstance Win32_Process | Where-Object { $_.Name -like 'Godot*' } | Select-Object ProcessId,Name) -Compress))"],{windowsHide:true,timeout:10000});
 let processes;try{processes=JSON.parse(stdout.trim());}catch{throw error('VALIDATION_FAILED','Godot process status unknown');}
 assertIdle(processes);
}
function target(p){
 if(!p||typeof p.projectId!=='string'||typeof p.rootPath!=='string'||!fs.existsSync(p.rootPath))throw error('VALIDATION_FAILED','Project/root absent');
 const root=fs.realpathSync(p.rootPath),file=path.join(root,'platformer-adapter.json');
 const scope=levelScope(p),resource=path.join(root,scope.resource);
 if(fs.existsSync(resource)&&!fs.realpathSync(resource).toLowerCase().startsWith((root+path.sep).toLowerCase()))throw error('VALIDATION_FAILED','Editable resource escapes project root');
 if(!fs.existsSync(file))throw error('VALIDATION_FAILED','Project is not prepared for this Platformer adapter');
 const id=JSON.parse(fs.readFileSync(file,'utf8'));
 if(id.project_id!==p.projectId||id.scene_identity!==(id.levels?undefined:profile.scene_identity)||id.levels&&!id.levels.some(v=>v.sceneIdentity===scope.sceneIdentity&&v.resource===scope.resource)||id.profile_id!==profile.profile_id||id.project_root.toLowerCase()!==root.toLowerCase())throw error('VALIDATION_FAILED','Project/root/profile/scene mismatch');
 for(const [rel,pin] of Object.entries(id.immutable_files)){
  const f=path.join(root,rel);
  if(!fs.existsSync(f))throw error(rel.startsWith('assets/')?'ASSET_NOT_FOUND':'VALIDATION_FAILED','Pinned file absent: '+rel);
  const real=fs.realpathSync(f);
  if(!real.toLowerCase().startsWith((root+path.sep).toLowerCase())||hash(f)!==pin)throw error('VALIDATION_FAILED','Immutable source/asset changed: '+rel);
 }
 return {root,id,scope};
}
async function engine(p,job){
 const c=config();if(c.expectedVersion!==profile.engine)throw error('VALIDATION_FAILED','Engine version pin mismatch');
 const {stdout:version}=await exec(c.consoleExecutable,['--version'],{windowsHide:true,timeout:10000});
 if(version.trim()!==profile.engine)throw error('VALIDATION_FAILED','Actual engine changed');
 fs.mkdirSync(work,{recursive:true});const name=crypto.randomUUID(),file=path.join(work,name+'.job.json');
 fs.writeFileSync(file,JSON.stringify({...job,project_root:p.rootPath,project_id:p.projectId,scene_identity:levelScope(p).sceneIdentity,coordinate_space_id:levelScope(p).coordinateSpaceId,resource_ref:levelScope(p).resource,scene_ref:levelScope(p).scene}));
 let stdout,stderr;
 try{({stdout,stderr}=await exec(c.consoleExecutable,['--headless','--path',p.rootPath,'--script',path.join(here,'engine.gd'),'--',file],{windowsHide:true,timeout:25000,maxBuffer:1024*1024}));}
 catch(e){fs.writeFileSync(path.join(work,name+'.log'),String(e.stdout||'')+'\n'+String(e.stderr||''));throw error('ENGINE_WRITE_FAILED','Godot execution failed; inspect retained job/log, do not retry automatically');}
 fs.writeFileSync(path.join(work,name+'.log'),stdout+'\n'+stderr);
 if(/SCRIPT ERROR:|ERROR:/m.test(stderr)||/SCRIPT ERROR:/m.test(stdout))throw error('ENGINE_WRITE_FAILED','Godot reported errors');
 const line=stdout.split(/\r?\n/).find(x=>x.startsWith('PLATFORMER_ADAPTER_JSON:'));
 if(!line)throw error('ENGINE_WRITE_FAILED','No native result; execution is unknown');
 const value=JSON.parse(line.slice('PLATFORMER_ADAPTER_JSON:'.length));
 if(value.error)throw error(value.error,value.message||value.error);
 return value;
}
function compare(value,expectations){
 const observations=[];
 for(const [id,expected] of Object.entries(expectations)){
  const f=value.facts.find(x=>x.instance_id===id),actual=value.modules.find(x=>x.instance_id===id);
  const exists=!!f?.exists;
  const add=(facet,ok)=>observations.push({instance_id:id,facet,result:ok===null?'UNKNOWN':ok?'APPLIED':'NOT_APPLIED'});
  add('EXISTS',exists===!!expected);
  if(!expected)continue;
  if(!f){for(const k of ['POSITION','MODULE_TYPE','CAPABILITY','KEY_PROPERTIES'])add(k,null);continue;}
  add('POSITION',Math.abs(f.position.x-expected.transform.position.x)<0.001&&Math.abs(f.position.y-expected.transform.position.y)<0.001);
  add('MODULE_TYPE',f.module_type===expected.module_type);
  add('CAPABILITY',f.capability===modules[expected.module_type].gameplay_capability);
  const def=modules[expected.module_type];
  const visuals=f.visuals||[];
  const refOK=visuals.some(v=>v.resource_ref==='res://assets/'+expected.visual_ref+'.png');
  const transformOK=(!def.scale||visuals.some(v=>Math.abs(v.scale.x-expected.transform.scale.x)<0.001&&Math.abs(v.scale.y-expected.transform.scale.y)<0.001))&&(!def.flip_x||visuals.every(v=>v.flip_x===expected.transform.flip_x));
  const collisionOK=!['SOLID','PLAYER_BODY'].includes(def.collision_role)||(f.collision_bounds||[]).some(c=>Math.abs(c.size.x-expected.size.x)<0.001&&Math.abs(c.size.y-expected.size.y)<0.001);
  add('KEY_PROPERTIES',canonical(f.runtime_properties)===canonical(expected.runtime_properties)&&canonical(actual)===canonical(expected)&&refOK&&transformOK&&collisionOK);
 }
 return observations;
}
export async function readLevel(p){
 target(p);const value=await engine(p,{mode:'read'});
 if(value.project_id!==p.projectId||value.scene_identity!==levelScope(p).sceneIdentity||value.coordinate_space_id!==levelScope(p).coordinateSpaceId)throw error('VALIDATION_FAILED','Native identity mismatch');
 validateInstances(value.modules);
 for(const m of value.modules)if(!fs.existsSync(path.join(p.rootPath,'assets',m.visual_ref+'.png')))throw error('ASSET_NOT_FOUND','Visual asset absent');
 const observations=compare(value,Object.fromEntries(value.modules.map(m=>[m.instance_id,m])));
 if(value.facts.length!==value.modules.length||new Set(value.facts.map(x=>x.instance_id)).size!==value.facts.length)throw error('READBACK_MISMATCH','Node count/IDs mismatch');
 const source=path.join(p.rootPath,'scripts/player.gd');
 return {...value,observations,spatial:spatialFacts(value,fs.readFileSync(source,'utf8'),hash(source),profile.scene_constraints.bounds)};
}
export async function initialize(p,instances){
 target(p);validateInstances(instances);await idle();
 if(fs.existsSync(path.join(p.rootPath,levelScope(p).resource)))throw error('VALIDATION_FAILED','Existing resource preserved');
 await engine(p,{mode:'initialize',expected_fingerprint:'',modules:instances,revision:0,receipts:{}});
 return readLevel(p);
}
export async function applyChangeSet(p,change){
 const {root}=target(p);
 if(!change||typeof change!=='object')throw error('VALIDATION_FAILED','ChangeSet absent');
 if(change.project_id!==p.projectId||change.scene_identity!==levelScope(p).sceneIdentity||change.coordinate_space_id!==levelScope(p).coordinateSpaceId||typeof change.id!=='string'||!/^[a-zA-Z0-9_-]{3,80}$/.test(change.id))throw error('VALIDATION_FAILED','Frozen scope invalid');
 await idle();
 const lock=path.join(root,'.godot','platformer-adapter-write.lock');fs.mkdirSync(path.dirname(lock),{recursive:true});
 let handle;try{handle=fs.openSync(lock,'wx');}catch{throw error('VALIDATION_FAILED','Another Apply or uncertain previous Apply lock exists');}
 try{
  const current=await readLevel(p);
  if(current.observations.some(o=>o.result!=='APPLIED'))return {status:'UNKNOWN',error_class:'READBACK_MISMATCH',disk_written:false,no_retry:true,observations:current.observations};
  const intent=digest({project_id:change.project_id,scene_identity:change.scene_identity,operations:change.operations});
  const receipt=current.receipts[change.id];
  if(receipt){
   if(receipt.intent_hash!==intent)throw error('VALIDATION_FAILED','ChangeSet ID reused for different intent');
   const observations=compare(current,receipt.expectations);
   if(observations.some(v=>v.result!=='APPLIED'))return {status:'UNKNOWN',error_class:'READBACK_MISMATCH',idempotent:true,disk_written:false,observations};
   return {status:'APPLIED',idempotent:true,disk_written:false,fingerprint:current.fingerprint,revision:current.revision,observations};
  }
  if(current.fingerprint!==change.source_fingerprint)throw error('VALIDATION_FAILED','Stale source fingerprint; refresh before Apply');
  if(Object.keys(current.receipts).length>=64)throw error('VALIDATION_FAILED','Bounded ChangeSet receipts full');
  const next=applyOperations(current.modules,change.operations);
  const ids=[...new Set(change.operations.map(o=>o.instance_id))];
  const expectations=Object.fromEntries(ids.map(id=>[id,next.find(m=>m.instance_id===id)||null]));
  const receipts={...current.receipts,[change.id]:{intent_hash:intent,expectations}};
  await idle();target(p);
  if(hash(path.join(root,levelScope(p).resource))!==current.fingerprint)throw error('VALIDATION_FAILED','Source changed before writer');
  try{await engine(p,{mode:'write',expected_fingerprint:current.fingerprint,modules:next,revision:current.revision+1,receipts});}
  catch(e){return {status:'UNKNOWN',error_class:'ENGINE_WRITE_FAILED',may_have_written:true,no_retry:true,message:e.message};}
  let after;try{after=await readLevel(p);}catch(e){return {status:'UNKNOWN',error_class:'READBACK_MISMATCH',disk_written:true,no_retry:true,message:e.message};}
  const observations=compare(after,expectations);
  return {status:observations.every(v=>v.result==='APPLIED')?'APPLIED':'UNKNOWN',
   error_class:observations.every(v=>v.result==='APPLIED')?null:'READBACK_MISMATCH',
   disk_written:true,fingerprint:after.fingerprint,revision:after.revision,observations};
 }finally{fs.closeSync(handle);fs.unlinkSync(lock);}
}
