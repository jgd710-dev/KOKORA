import fs from 'node:fs';import path from 'node:path';
import {supported} from './canvas/service.mjs';
import {profile,digest,entities,fail} from './adapter/contract.mjs';
import {chatFacts} from './runtime-context.mjs';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
import {pending} from '../platformer/model.mjs';
export async function freezeMetroidvaniaPlan(p,canvas,selection,dir,turn,model,prompt,continuity={}){
 if(!supported(p))return null;
 if(canvas.projectId!==p.canvasId||!canvas.nodes.some(n=>n.id==='metroidvania-magic'&&n.metadata?.projectId===p.projectId))fail('PLAN_IDENTITY_MISMATCH');
 // Conversation needs the canonical session, not a working Godot engine.
 // Freeze cached identity only. Professional facts are read on the conditional tool path.
 let frozen={projectId:p.projectId,rootPath:p.rootPath,canvasId:p.canvasId,sessionId:p.executorSessionId,model,turn},dispatch,workingState,creatorContextError=null;
 try{
  const d=JSON.parse(fs.readFileSync(path.join(p.rootPath,'.kokora/metroidvania-draft.json'))),v=JSON.parse(fs.readFileSync(path.join(p.rootPath,'.kokora/metroidvania-view.json')));
  workingState={draft:{revision:d.revision,pending_count:pending(d).length,state:d.application.state},applied:{revision:d.appliedRevision??d.engineRevision??0,source_fingerprint:d.baseFingerprint,last_apply_receipt:d.application.result?{status:d.application.result.status,readback:{confirmed:d.application.result.readback?.confirmed??null,total:d.application.result.readback?.total??null}}:null}};
  const all=entities(d.definition),preserve=all.filter(m=>/不要|不.*改变|保持/.test(prompt)&&(['CHECKPOINT','ENTRANCE','ABILITY_PICKUP'].includes(m.module_type)||m.module_type==='CONNECTION'&&/连接/.test(prompt))).map(m=>m.instance_id);
  frozen={...frozen,profileVersion:profile.version,roomId:v.roomId,coordinateSpaceId:'mv:'+p.projectId+':'+v.roomId,revision:d.revision,fingerprint:d.baseFingerprint,definitionHash:digest(d.definition),preserve,selection:selection.filter(n=>n.id.startsWith('mv_')).map(n=>n.id.slice(3))};
  const previous=continuity.last_preview,b=previous?.baseline;
  if(previous&&digest(previous.plan)===previous.rawHash&&previous.plan.target_room===v.roomId&&b?.revision===d.revision&&b.fingerprint===d.baseFingerprint&&b.definitionHash===frozen.definitionHash)frozen.preserve=[...new Set([...previous.plan.preserve,...frozen.preserve])];
  dispatch={fact_source:'NOT_REQUESTED'};
 }catch{
  creatorContextError='CREATOR_CONTEXT_UNAVAILABLE';
  dispatch={project_id:p.projectId,fact_source:'UNAVAILABLE',creator_context_available:false,rule:'Conversation is allowed. Scene proposals are blocked until the current Creator facts are available. Do not invent facts.'};
 }
 const file=path.join(dir,'godot-task.json'),task=readJson(file);task.metroidvaniaPlan={route:'CONVERSATION_OR_CREATOR',agentLoop:true,directDraft:true,previewContextEnabled:true,frozen,chat:chatFacts(p,frozen),continuity,workingState,request:prompt,dispatch,creatorContextError,contextRead:false,contextRequests:0,stage:'CONVERSATION_READY',proposal:null,attempts:0};atomicJson(file,task);return frozen;
}
