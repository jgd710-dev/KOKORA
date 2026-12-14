// Policy for the existing native loop. It does not execute, adopt, or apply a plan.
import {digest} from './adapter/contract.mjs';
import {taskFailureView,taskDiagnostic} from '../../../apps/web/src/ui/task-errors.mjs';
import {registerPreview,workingContext} from '../../executor-opencode/working-context.mjs';
import {taskResult,internalFeedback} from '../../executor-opencode/task-effect.mjs';
export const feedbackCodes=new Set(['PLAN_SCOPE_INVALID','PLAN_SCHEMA_INVALID','PLAN_NO_CHANGE','PRESERVE_VIOLATION','DOUBLE_JUMP_LEDGE_INVALID','PLATFORM_DIMENSIONS_INVALID','ENEMY_SUPPORT_INVALID','MODULE_OUTSIDE_ROOM','GATE_SPATIAL_INVALID','INVALID_STABLE_ID','DUPLICATE_STABLE_ID','INVALID_ENTRANCE','UNKNOWN_OBJECT','CHECKPOINT_INVALID','CONNECTION_TARGET_INVALID','CONNECTION_GUARD_INVALID','CONNECTION_PAIR_INVALID','CONNECTION_MODE_INVALID','UNSAFE_SPAWN','IDENTITY_MISMATCH']);
feedbackCodes.add('CREATOR_CONTEXT_REQUIRED');
for(const code of ['STATE_MUTATION_FORBIDDEN','UNSUPPORTED_MODULE_TYPE','UNSUPPORTED_OPERATION','UNKNOWN_ABILITY','UNKNOWN_REWARD','PICKUP_OR_CHECKPOINT_UNSAFE','ABILITY_SELF_LOCK','MAIN_ROUTE_BROKEN'])feedbackCodes.add(code);
export function planSignature(plan){
 if(!plan||typeof plan!=='object')return digest(plan);
 const value=structuredClone(plan);delete value.summary;delete value.assumptions;
 if(Array.isArray(value.operations))for(const op of value.operations)if(op&&typeof op==='object')delete op.reason;
 return digest(value);
}
export function conversationHistory(messages,record){
 const index=messages.findIndex(m=>m.info.id===record.frozen.turn&&m.info.sessionID===record.frozen.sessionId&&m.info.role==='user');
 if(index<0)throw Error('PLAN_IDENTITY_MISMATCH');
 const current=structuredClone(messages.slice(index));
 // This is an outbound projection, never a native history edit or user message.
 // Place the source-backed current object next to the latest request, after old prose.
 const active=workingContext(record).ACTIVE_PREVIEW,lastUser=current.findLast(m=>m.info.role==='user');
 if((record.previewContextEnabled||record.taskEffectEnabled)&&active&&lastUser)lastUser.parts.push({type:'text',synthetic:true,text:'KOKORA current verified Preview (executor facts; older assistant coordinates are not receipts): '+JSON.stringify({previewId:active.previewId,revision:active.revision,scopeId:active.scopeId,operations:active.operations,draftChanged:false,gameChanged:false})});
 const groups=[];let group;
 for(const m of messages.slice(0,index)){
  if(m.info.sessionID!==record.frozen.sessionId)continue;
  if(m.info.role==='user'){group=m.parts.some(internalFeedback)?null:[structuredClone(m)];}
  else if(group&&m.info.role==='assistant'&&m.info.parentID===group[0].info.id){
   group.push(structuredClone(m));
   if(m.info.finish==='stop'&&!m.info.error){
    // Preserve native tool calls/results together with their final explanation.
    // Never manufacture a text-only successful history from an executed turn.
    if(group.every(x=>x.parts.every(p=>p.type!=='tool'||p.tool==='godot_metroidvania_propose_plan'))){
     for(const x of group)x.parts=x.parts.filter(p=>!p.synthetic).map(p=>p.type==='text'&&x.info.role==='assistant'?{...p,text:taskResult(p.text).text}:p);
     groups.push(group);
    }group=null;
   }
  }
 }
 return [...groups.flat(),...current];
}
export function priorConversation(task,result,p){
 const record=task?.metroidvaniaPlan,f=record?.frozen;
 if(!f||f.projectId!==p.projectId||f.rootPath!==p.rootPath||f.canvasId!==p.canvasId||f.sessionId!==p.executorSessionId)return {};
 const prior=record.continuity||{},last_task={turn:f.turn,intent:'CONVERSATION_OR_CREATOR',user_request:taskDiagnostic({message:record.request||''}).message.slice(0,400),produced_kind:record.attempts?'CREATOR_PREVIEW':record.contextRead?'READ_ONLY_FACTS':'CONVERSATION',stage:record.stage,final_status:result?.turn===f.turn?result.status:'UNKNOWN',tool_results:(record.attemptHistory||[]).map(a=>({status:a.status,reason:a.code||null})),file_changes:result?.changes?.length||0,godot_write:!!result?.godotOperation,proposal_status:record.proposal?.status||null};
 if(result?.error)last_task.safe_failure_reason=taskFailureView(result).what;
 const complete=result?.turn===f.turn&&result.status==='completed',reviewed=!!record.review&&record.review.proposalHash===digest(record.proposal?.plan)&&record.review.resultHash===digest(result);
 const next=record.proposal?.status==='PREVIEW'&&(complete||reviewed)?record.proposal.preview||registerPreview(record,record.proposal):null;
 const last_preview=next||(['ACCEPTED','DISCARDED'].includes(record.proposal?.status)?null:prior.last_preview||null);
 const preview_history=[...(prior.preview_history||[])];if(prior.last_preview&&!preview_history.some(v=>v.rawHash===prior.last_preview.rawHash&&v.turn===prior.last_preview.turn))preview_history.push(structuredClone({...prior.last_preview,version:prior.last_preview.version||0}));if(next&&!preview_history.some(v=>v.planId===next.planId&&v.rawHash===next.rawHash))preview_history.push(next);
 if(['ACCEPTED','DISCARDED'].includes(record.proposal?.status))for(const v of preview_history)if(v.planId===record.proposal.planId)v.status=record.proposal.status;
 const last_draft_change=record.proposal?.status==='ACCEPTED'&&record.directDraft?{revision:record.proposal.acceptedRevision,objects:record.proposal.diff.map(d=>({id:d.instanceId,before:d.before,after:d.after}))}:prior.last_draft_change||null;
 return {last_task,last_preview,preview_history,last_draft_change,last_failure:result?.status==='failed'?last_task:prior.last_failure||null};
}
