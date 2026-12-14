// Later confirmation of one already-written UNKNOWN result. Never apply a Delta.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {config,hash} from '../../godot/config.mjs';
import {withTaskReadback} from '../../godot/task-state.mjs';
import {atomicJson,readJson} from '../../../settings/ownership.mjs';
import {pending,same} from '../../platformer/model.mjs';
import {profile,applyOperations,entities,digest,fail} from './contract.mjs';
import {readProject} from './service.mjs';
const exec=promisify(execFile);

export function unknownAppliedIntent(p,d,n,expectedRevision) {
  if(d.revision!==expectedRevision)fail('STALE_REVISION');
  const change=d.application?.change;
  if(d.application?.state!=='UNKNOWN'||d.application.result?.status!=='UNKNOWN'||
    d.application.result.error_class!=='READBACK_MISMATCH'||!change)fail('UNKNOWN_CONFIRMATION_NOT_ELIGIBLE');
  if(d.projectId!==p.projectId||d.canvasId!==p.canvasId||change.project_id!==p.projectId||
    change.profile_id!==profile.profile_id||d.profileId!==profile.profile_id||
    change.mapping_mode!=='GODOT_2D_LOCAL'||change.revision!==d.engineRevision||
    change.source_fingerprint!==d.baseFingerprint||n.project_id!==p.projectId||n.player_save_read!==false)
    fail('PROJECT_IDENTITY_MISMATCH');
  if(n.revision!==d.engineRevision+1||!n.observations.length||n.observations.some(o=>!o.pass))fail('APPLIED_RESULT_NOT_PROVEN');
  // The authorized historical case is ADD_MODULE only, not generic recovery.
  if(!change.operations.length||change.operations.some(o=>o.operation!=='add_module'))fail('UNKNOWN_CONFIRMATION_NOT_ELIGIBLE');
  const intended=applyOperations(d.appliedDefinition,change.operations,change.preserve||[]);
  const modules=entities(intended),intentHash=digest({operations:change.operations,preserve:change.preserve||[]}),resultHash=digest(modules);
  const receipt=n.definition.creator.receipts[change.id];
  if(!receipt||receipt.intent_hash!==intentHash||receipt.result_hash!==resultHash)fail('APPLY_RECEIPT_MISMATCH');
  intended.creator={...d.appliedDefinition.creator,revision:n.revision,receipts:{
    ...d.appliedDefinition.creator.receipts,[change.id]:{intent_hash:intentHash,result_hash:resultHash},
  }};
  const items=change.operations.map(o=>{
    const expected=modules.find(m=>m.instance_id===o.object_id),actual=n.modules.find(m=>m.instance_id===o.object_id);
    const observation=n.observations.find(x=>x.id===o.object_id&&x.facet==='NATIVE_ID_POSITION_SHAPE_RUNTIME_BINDING');
    if(!expected||!actual||actual.room_id!==o.room_id||actual.module_type!==expected.module_type||!observation?.pass)
      fail('APPLIED_ITEM_NOT_PROVEN');
    return {id:o.object_id,operation:o.operation,roomId:o.room_id,expected,actual,engineObservation:observation};
  });
  return {definition:intended,modules,items,intentHash,resultHash};
}
export function confirmedBaseline(p,d,n,intent,{serializedContentHash,confirmedAt,originalDraftMtime}) {
  if(serializedContentHash!==n.content_hash)fail('EXACT_SERIALIZATION_MISMATCH');
  const confirmation={fact:'UNKNOWN_RESULT_LATER_CONFIRMED_AS_APPLIED',confirmedAt,
    projectId:p.projectId,canvasId:p.canvasId,sessionId:p.executorSessionId,changeId:d.application.change.id,
    creatorRevision:n.revision,sourceFingerprint:n.fingerprint,contentHash:n.content_hash,mapHash:n.map_hash,
    nativeDefinitionHash:digest(n.definition),nativeEntitiesHash:digest(n.modules),
    appliedDefinitionHash:digest(intent.definition),appliedEntitiesHash:digest(intent.modules),
    intentHash:intent.intentHash,resultHash:intent.resultHash,
    identities:intent.items.map(i=>({id:i.id,roomId:i.roomId,operation:i.operation})),
    originalDraftRevision:d.revision,originalEngineRevision:d.engineRevision,originalDraftMtime,
    originalApplication:structuredClone(d.application),
  };
  const next={...d,revision:d.revision+1,engineRevision:n.revision,appliedRevision:n.revision,
    creatorRevisionReference:n.revision,baseFingerprint:n.fingerprint,applied:intent.modules,
    appliedDefinition:intent.definition,lastConfirmedApplied:confirmation,
    appliedConfirmationHistory:[...(d.appliedConfirmationHistory||[]),confirmation]};
  next.application={...d.application,state:pending(next).length?'PENDING':'SYNCED',
    readback:'APPLIED',confirmation:confirmation.fact};
  return next;
}
export async function confirmUnknownApplied(p,{revision,taskFile,getBinding},
  {reader=readProject,serialize=serializeIntent}={}) {
  const binding=structuredClone(p),task=readJson(taskFile);
  if(task.projectId!==p.projectId||task.sessionId!==p.executorSessionId)fail('TASK_IDENTITY_MISMATCH');
  const file=path.join(p.rootPath,'.kokora/metroidvania-draft.json');
  if(fs.realpathSync(file).toLowerCase()!==path.resolve(file).toLowerCase())fail('PROJECT_IDENTITY_MISMATCH');
  const d=readJson(file),mtime=fs.statSync(file).mtime.toISOString(),n=await reader(p,d.application?.change?.room_id);
  const intent=unknownAppliedIntent(p,d,n,revision),serializedContentHash=await serialize(intent.definition);
  const next=confirmedBaseline(p,d,n,intent,{serializedContentHash,confirmedAt:new Date().toISOString(),originalDraftMtime:mtime});
  return withTaskReadback(taskFile,task,()=>{
    const current=getBinding();
    for(const key of ['projectId','rootPath','canvasId','executorSessionId','enabledToolkits'])
      if(!same(current[key],binding[key]))fail('PROJECT_IDENTITY_MISMATCH');
    if(hash(path.join(p.rootPath,'content.json'))!==n.content_hash||hash(path.join(p.rootPath,'MapData.txt'))!==n.map_hash)
      fail('STALE_STATE');
    // All existing family Draft writers use the same metadata lock and read CAS.
    atomicJson(file,next,{expectedBase:d});
    const actual=readJson(file);
    if(!same(actual,next))fail('BASELINE_WRITE_UNCONFIRMED');
    return {draft:actual,pending:pending(actual),items:intent.items,confirmation:actual.lastConfirmedApplied};
  });
}
async function serializeIntent(definition) {
  return (await serializeDefinition(definition)).contentHash;
}
export async function serializeDefinition(definition) {
  const home=fileURLToPath(new URL('../../../../work/task-state-eperm-r1/applied-reconciliation-r1/serialization/',import.meta.url));
  fs.mkdirSync(home,{recursive:true});const id=crypto.randomUUID(),input=path.join(home,id+'.input.json'),output=path.join(home,id+'.output.json');
  fs.writeFileSync(input,JSON.stringify(definition),{flag:'wx'});
  const {stdout}=await exec(config().consoleExecutable,['--headless','--path',home,'--script',
    fileURLToPath(new URL('./confirm-serialize.gd',import.meta.url)),'--',input,output],{windowsHide:true,timeout:30000});
  if(!stdout.includes('CONFIRMED_SERIALIZATION_SHA:')||!fs.existsSync(output))fail('SERIALIZATION_UNCONFIRMED');
  return {definition:JSON.parse(fs.readFileSync(output,'utf8')),contentHash:hash(output)};
}
