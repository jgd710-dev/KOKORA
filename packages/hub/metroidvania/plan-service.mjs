import fs from 'node:fs';import path from 'node:path';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
import {digest,fail,profile} from './adapter/contract.mjs';
import {validatePlan,checkPlanScope,toolName} from './plan-contract.mjs';
import {readPlanningEvidence} from '../platformer/plan-review.mjs';
import {compactPlanContext,moduleParameterContract} from './plan-dispatch.mjs';
import {creatorPayload} from './runtime-context.mjs';
import {feedbackCodes,planSignature} from './agent-continuation.mjs';
import {taskFailureView,nativeTaskDiagnostic} from '../../../apps/web/src/ui/task-errors.mjs';
import {workingContext,registerPreview,validPreview} from '../../executor-opencode/working-context.mjs';
export function createMetroidvaniaPlans({family,bindings,locations,nativeReader=readPlanningEvidence}){
 function scope(id,active=false){const p=bindings.get(id),file=path.join(locations(id).dir,'godot-task.json'),task=readJson(file),result=readJson(path.join(locations(id).dir,'result.json')),record=task?.metroidvaniaPlan,state=family.state(id);
  if(!record||task.cancelled||result?.turn!==record.frozen.turn||active&&result.status!=='running')fail('PLAN_INACTIVE');if(record.creatorContextError)fail(record.creatorContextError);checkPlanScope(record.frozen,p,state.draft);return {p,file,task,result,record,state};}
 function narrationCandidate(s){return s.result.status==='failed'&&s.result.error==='MODEL_OUTPUT_LIMIT'&&s.record.attempts===1&&s.record.stage==='READY'&&s.record.proposal?.status==='PREVIEW';}
 const matches=s=>narrationCandidate(s)&&s.record.review?.proposalHash===digest(s.record.proposal.plan)&&s.record.review.resultHash===digest(s.result)&&s.record.review.frozenHash===digest(s.record.frozen);
 async function proof(s){
  const evidence=await nativeReader(s.p,locations(s.p.projectId)),f=s.record.frozen,start=evidence.history.findIndex(m=>m.info.id===f.turn),tail=evidence.history.slice(start);
  const lazy=s.record.contextRequests===1;
  if(!narrationCandidate(s)||start<0||tail.length!==(lazy?4:3)||!evidence.status||Object.values(evidence.status).some(v=>v.type!=='idle')||s.result.changes?.length||s.result.godotOperation!==null)fail('NARRATION_PROOF_INVALID');
  const user=tail[0],a=tail.at(-2),b=tail.at(-1),tools=a.parts.filter(x=>x.type==='tool');
  if(lazy){const context=tail[1],calls=context.parts.filter(x=>x.type==='tool');if(context.info.finish!=='tool-calls'||calls.length!==1||calls[0].tool!==toolName||calls[0].state.status!=='completed'||calls[0].state.input.context!==true||Object.hasOwn(calls[0].state.input,'plan')||digest(JSON.parse(calls[0].state.output))!==digest(creatorPayload(s.record).payload))fail('NARRATION_PROOF_INVALID');}
  if(user.info.sessionID!==f.sessionId||user.info.role!=='user'||a.info.finish!=='tool-calls'||b.info.finish!=='length'||tools.length!==1||tools[0].tool!==toolName||tools[0].state.status!=='completed'||b.parts.some(x=>!['text','step-start','step-finish'].includes(x.type))||!b.parts.some(x=>x.type==='text'&&x.text))fail('NARRATION_PROOF_INVALID');
  for(const m of tail.slice(1))if(m.info.role!=='assistant'||m.info.parentID!==f.turn||m.info.sessionID!==f.sessionId||m.info.error||!Number.isFinite(m.info.time?.completed)||m.info.providerID!==f.model.providerID||m.info.modelID!==f.model.modelID||path.resolve(m.info.path?.cwd||'')!==path.resolve(s.p.rootPath))fail('NARRATION_PROOF_INVALID');
  const output=JSON.parse(tools[0].state.output),raw=tools[0].state.input.plan;
  if(output.status!=='PREVIEW'||output.draftWrites!==0||output.engineWrites!==0||digest(raw)!==digest(s.record.proposal.plan))fail('NARRATION_PROOF_INVALID');
  validatePlan(raw,s.record,s.p,s.state.draft);
  return {proposalHash:digest(raw),resultHash:digest(s.result),frozenHash:digest(f),nativeHistoryHash:digest(tail)};
 }
 return {
  async status(id){const p=structuredClone(bindings.get(id)),task=readJson(path.join(locations(id).dir,'godot-task.json')),r=task?.metroidvaniaPlan,f=r?.frozen;
   if(!f||task.cancelled||f.projectId!==p.projectId||f.rootPath!==p.rootPath||f.canvasId!==p.canvasId||f.sessionId!==p.executorSessionId)fail('PLAN_IDENTITY_MISMATCH');
   const state=family.state(id),d=structuredClone(state.draft),confirmation=d.lastConfirmedApplied;
   if(d.projectId!==p.projectId||d.canvasId!==p.canvasId)fail('PLAN_IDENTITY_MISMATCH');
   const verified=confirmation&&confirmation.sourceFingerprint===d.baseFingerprint&&confirmation.appliedDefinitionHash===digest(d.appliedDefinition);
   const previous=r.continuity?.last_preview,b=previous?.baseline,validPrevious=b&&digest(previous.plan)===previous.rawHash&&previous.plan.target_room===f.roomId&&b.revision===d.revision&&b.fingerprint===d.baseFingerprint&&b.definitionHash===digest(d.definition);
   const readback=d.application.result?.readback,applied={revision:d.appliedRevision??d.engineRevision,source_fingerprint:d.baseFingerprint,last_confirmed_change_count:verified?confirmation.identities.length:null,last_apply_receipt:d.application.result?{status:d.application.result.status,readback:{confirmed:readback?.confirmed??null,total:readback?.total??null}}:null},confirmedApply=d.application.result?.status==='APPLIED'&&Number.isInteger(readback?.total)&&readback.total>0&&readback.confirmed===readback.total;
   const value={...workingContext({...r,workingState:{draft:{revision:d.revision,pending_count:state.pending?.length??null,state:d.application.state},applied},frozen:{...f,revision:d.revision,fingerprint:d.baseFingerprint,definitionHash:digest(d.definition)}}),CURRENT_PROJECT:{id:p.projectId,name:p.name,toolkit:'Metroidvania Basic',available_module_types:profile.supported_modules},CURRENT_SCOPE:{roomId:f.roomId,name:d.definition.rooms[f.roomId]?.name},CURRENT_SELECTION:f.selection||[],LAST_TASK:structuredClone(r.continuity?.last_task||null),LAST_FAILURE:r.continuity?.last_failure?{...r.continuity.last_failure,reasoning_status:validPrevious?'SUPERSEDED_FOR_CURRENT_REASONING':'HISTORICAL_NOT_CURRENT_STATE'}:null,DRAFT:{revision:d.revision,pending_count:state.pending?.length??null,state:d.application.state},APPLIED:applied,ENGINE:{revision:d.engineRevision,readback_state:verified||confirmedApply?'PREVIOUSLY_INDEPENDENTLY_CONFIRMED':d.application.readback||'NOT_FRESHLY_VERIFIED',fresh_readback_performed:false},PREVIEW:previous?{status:validPrevious?'PREVIEW_NOT_ADOPTED':'STALE_PREVIEW',summary:previous.plan.summary,...(validPrevious?{operations:previous.plan.operations}:{}),applied:false}:null,policy:'UNKNOWN/APPLYING results must be reconciled before another write. Reading this summary never adopts or applies.',draftWrites:0,engineWrites:0};
   try{const native=await nativeReader(p,locations(id)),messages=native.history.filter(m=>m.info.sessionID===f.sessionId&&m.info.role==='assistant');
    const last=messages.filter(m=>m.info.parentID===value.LAST_TASK?.turn);if(value.LAST_TASK){value.LAST_TASK.native_cost=last.length&&last.every(m=>Number.isFinite(m.info.cost))?last.reduce((n,m)=>n+m.info.cost,0):'UNKNOWN';value.LAST_TASK.native_usage=last.map(m=>m.info.tokens||null);value.LAST_TASK.native_model_turns=last.length;value.LAST_TASK.billing_settlement='UNKNOWN';}
    for(const summary of [value.LAST_TASK,value.LAST_FAILURE])if(summary?.turn){const parts=messages.filter(m=>m.info.parentID===summary.turn).flatMap(m=>m.parts.filter(p=>p.type==='tool'));summary.tool_results=parts.map(p=>{let code;try{code=JSON.parse(p.state.error||'{}').error;}catch{}return {tool:p.tool===toolName?'受控规划工具':'原生工具',purpose:p.state.input?.runtime_status?'只读任务摘要':p.state.input?.context?'只读场景事实':'提案校验',status:p.state.status,...(p.state.status==='error'?{safe_failure_reason:code==='CONFIG_BUSY'?'只读查询与另一项受控操作发生配置锁竞争；该查询未完成。':code==='PLAN_SCOPE_INVALID'?'读取请求超过当前冻结范围；需要按当前范围重新读取。':'工具未完成，请查看已有技术记录。'}:{})};});}
    const failure=messages.findLast(m=>m.info.error);if(failure&&!value.LAST_FAILURE)value.LAST_FAILURE={intent:'PREVIOUS_AI_REQUEST',stage:'NATIVE_TASK',final_status:'failed',safe_failure_reason:taskFailureView({error:failure.info.error.name,safeDiagnostic:nativeTaskDiagnostic(failure.info)}).what};
   }catch{value.native_history_state='UNAVAILABLE';}
   const current=readJson(path.join(locations(id).dir,'godot-task.json')),now=family.state(id).draft,bound=bindings.get(id);
   if(current.turn!==f.turn||current.cancelled||bound.projectId!==p.projectId||bound.canvasId!==p.canvasId||bound.executorSessionId!==p.executorSessionId||now.revision!==d.revision||now.baseFingerprint!==d.baseFingerprint)fail('PLAN_IDENTITY_MISMATCH');
   if(d.application.error)value.safe_application_error=taskFailureView({error:d.application.error,status:d.application.state.toLowerCase()}).what;
   return value;},
  async context(id,request={}){const s=scope(id,true);if((s.record.contextRead||s.record.contextRequests||s.record.attempts)&&!s.record.agentLoop)fail('CONTEXT_ALREADY_REQUESTED');
   const previous=s.record.continuity?.last_preview,prior=previous?.baseline,f=s.record.frozen,priorPreview=!!prior&&digest(previous.plan)===previous.rawHash&&previous.plan.target_room===f.roomId&&prior.revision===f.revision&&prior.fingerprint===f.fingerprint&&prior.definitionHash===f.definitionHash;
   s.record.dispatch={...compactPlanContext(s.p,s.state.draft,f,s.record.request,{priorPreview}),fact_source:'CURRENT_DRAFT_NOT_ENGINE_READBACK'};
   // The model requests relevant contracts through the existing tool, never through keyword routing.
   const c=s.record.dispatch,invalidModules=request.modules!==undefined&&(!Array.isArray(request.modules)||!request.modules.length||new Set(request.modules).size!==request.modules.length||request.modules.some(k=>!c.allowed_modules.includes(k))),invalidOperations=request.operations!==undefined&&(!Array.isArray(request.operations)||!request.operations.length||new Set(request.operations).size!==request.operations.length||request.operations.some(k=>!c.allowed_operations.includes(k)));
   if(invalidModules||invalidOperations){if(!s.record.agentLoop)fail('PLAN_SCOPE_INVALID');return {status:'CONTEXT_REQUEST_REJECTED',code:'PLAN_SCOPE_INVALID',allowed_modules:c.allowed_modules,allowed_operations:c.allowed_operations,feedback:'The read request exceeded this frozen scope. Request only these listed module/operation contracts, or omit filters to read the current scope. Reading is not permission to change it.',draftWrites:0,engineWrites:0};}
   if(request.modules!==undefined){c.allowed_modules=request.modules;c.module_property_keys=Object.fromEntries(request.modules.map(k=>[k,c.module_property_keys[k]]));}
   if(request.operations!==undefined)c.allowed_operations=request.operations;
   if(!c.allowed_operations.some(k=>k.endsWith('_connection'))){delete c.connections;delete c.adjacent_rooms;delete c.rules.connection;c.connection_scope=false;}
   if(!c.allowed_modules.includes('ABILITY_GATE'))delete c.rules.ability;
   if(!c.allowed_modules.includes('ONE_TIME_REWARD'))delete c.rules.reward;
   delete c.rules.visual;
   c.parameter_contract=moduleParameterContract(c);
   const projected=creatorPayload(s.record),now=scope(id,true);if(digest(now.record.frozen)!==digest(s.record.frozen))fail('PLAN_IDENTITY_MISMATCH');if(!now.record.agentLoop&&(now.record.contextRead||now.record.contextRequests||now.record.attempts))fail('CONTEXT_ALREADY_REQUESTED');
   now.record.dispatch=s.record.dispatch;now.record.contextRead=true;now.record.contextRequests=(now.record.contextRequests||0)+1;now.record.stage='CONTEXT_READY';now.record.contextBudget={bytes:projected.bytes,sections:projected.sections};atomicJson(now.file,now.task);return projected.payload;},
  async propose(id,raw){if(scope(id,true).record.contextRead===false)await this.context(id);const s=scope(id,true);if(s.record.attempts&&!s.record.agentLoop)fail('PLAN_ALREADY_SUBMITTED');
   const signature=planSignature(raw);if(s.record.agentLoop&&s.record.attemptHistory?.some(a=>a.signature===signature))fail('LOOP_GUARD');
   let draftWritten=false;
   s.record.attempts=(s.record.attempts||0)+1;s.record.stage='CHECKING';atomicJson(s.file,s.task);
   try{const proposal=validatePlan(raw,s.record,s.p,s.state.draft);s.record.proposal={...proposal,rawHash:digest(raw)};if(proposal.status==='PREVIEW')s.record.proposal.preview=registerPreview(s.record,s.record.proposal);
    if(proposal.status==='PREVIEW'&&s.record.directDraft){
     atomicJson(s.file,s.task); // Preserve the exact validated plan before the Draft transaction.
     const saved=family.save(id,{revision:s.state.draft.revision,operations:proposal.operations,preserve:raw.preserve});
     draftWritten=true;
     s.record.proposal.status=proposal.status='ACCEPTED';s.record.proposal.acceptedRevision=saved.draft.revision;
     s.record.proposal.summary=[raw.summary,'已更新画布草稿；尚未应用到游戏。',...proposal.warnings.map(w=>'设计提示：'+w.code)];
     s.record.frozen={...s.record.frozen,revision:saved.draft.revision,definitionHash:digest(saved.draft.definition)};
     s.record.workingState={...s.record.workingState,draft:{revision:saved.draft.revision,pending_count:saved.pending?.length??null,state:saved.draft.application.state}};
    }
    s.record.stage='READY';delete s.record.error;
    if(s.record.agentLoop)s.record.attemptHistory=[...(s.record.attemptHistory||[]),{signature,raw:structuredClone(raw),status:proposal.status,at:new Date().toISOString()}];
    atomicJson(s.file,s.task);return {status:proposal.status,summary:s.record.proposal.summary,warnings:proposal.warnings||[],previewVersion:s.record.proposal.preview?.version,previousPreviewDiff:s.record.proposal.preview?.diff,draftWrites:s.record.proposal.acceptedRevision?1:0,engineWrites:0};}
   catch(e){if(draftWritten)throw e;const code=e.code||e.message,correctable=s.record.agentLoop&&feedbackCodes.has(code);s.record.stage=correctable?'VALIDATION_REJECTED':'VALIDATION_FAILED';s.record.error=code;s.record.proposal={status:'NOT_APPLIED',operations:[],diff:[],summary:[code]};
    if(s.record.agentLoop)s.record.attemptHistory=[...(s.record.attemptHistory||[]),{signature,raw:structuredClone(raw),status:'REJECTED',code,at:new Date().toISOString()}];
    atomicJson(s.file,s.task);if(correctable)return {status:'VALIDATION_REJECTED',severity:'HARD_ERROR',code,feedback:'Revise the original plan materially using the scoped parameter contract and Validator rules. Keep frozen identities, preserve and scope. Do not repeat an unchanged plan.',draftWrites:0,engineWrites:0};throw e;}},
  preview(id){try{const s=scope(id),current=s.record.proposal,prior=s.record.continuity?.last_preview,inherited=(!current||!['PREVIEW','ACCEPTED','DISCARDED'].includes(current.status))&&validPreview(prior,s.record.frozen),proposal=inherited?{status:'PREVIEW',planId:prior.planId,plan:prior.plan,rawHash:prior.rawHash,preview:prior,summary:[prior.plan.summary,'仍为未采纳方案；当前会话未修改游戏。']}:current,warning=matches(s);return {turn:s.record.frozen.turn,taskStatus:s.result.status,stage:s.record.stage,revision:s.state.draft.revision,proposal,inheritedPreview:inherited,canAdopt:!inherited&&proposal?.status==='PREVIEW'&&(s.result.status==='completed'||warning),revalidationAvailable:narrationCandidate(s)&&!warning,narrationWarning:warning?'系统状态：方案已校验；附加说明未完整生成，历史任务仍为失败。尚未采纳或应用。':null};}catch{return {proposal:null};}},
  async revalidate(id){const s=scope(id),r=await proof(s),now=scope(id);if(digest(now.record.proposal.plan)!==r.proposalHash||digest(now.result)!==r.resultHash)fail('STALE_STATE');now.record.review=r;atomicJson(now.file,now.task);return this.preview(id);},
  async decide(id,{turn,planId,decision,revision}){const s=scope(id),v=s.record.proposal;if(v?.status!=='PREVIEW'||v.planId!==planId||turn!==s.record.frozen.turn||!['accept','discard'].includes(decision)||revision!==s.state.draft.revision)fail('PLAN_STALE_OR_ALREADY_DECIDED');
   if(decision==='discard'){v.status='DISCARDED';atomicJson(s.file,s.task);return s.state;}
   if(s.result.status!=='completed'){if(!matches(s)||digest(await proof(s))!==digest(s.record.review))fail('NARRATION_PROOF_INVALID');}else{const e=await nativeReader(s.p,locations(id));if(!e.status||Object.values(e.status).some(v=>v.type!=='idle'))fail('PLAN_EXECUTOR_NOT_IDLE');}
   const now=scope(id);if(now.record.proposal.status!=='PREVIEW'||digest(now.result)!==digest(s.result)||digest(now.record.proposal.plan)!==digest(v.plan))fail('PLAN_STALE_OR_ALREADY_DECIDED');
   const validated=validatePlan(v.plan,now.record,now.p,now.state.draft),saved=family.save(id,{revision,operations:validated.operations,preserve:v.plan.preserve});v.status='ACCEPTED';v.acceptedRevision=saved.draft.revision;atomicJson(s.file,s.task);return saved;}
 };
}
