import fs from 'node:fs';import path from 'node:path';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
import {profile,modules} from './adapter/contract.mjs';
import {readLevel} from './adapter/service.mjs';
import {checkPlanScope,validatePlatformerPlan,planVersion,contentHash} from './plan-contract.mjs';
import {capturedPlan} from './plan-dispatch.mjs';
import {readPlanningEvidence,narrationCandidate,verifyNarrationProof,reviewReceiptMatches} from './plan-review.mjs';
export function createPlatformerPlans({platformer,bindings,locations,reader=readLevel,nativeReader=readPlanningEvidence}){
 function scope(id,active=false){
  const p=bindings.get(id),file=path.join(locations(id).dir,'godot-task.json'),task=readJson(file),result=readJson(path.join(locations(id).dir,'result.json')),record=task?.platformerPlan;
  if(!record||task.cancelled||result?.turn!==record.frozen.turn||active&&result.status!=='running')throw Error('当前规划已停止或目标失效；没有修改草稿。');
  const state=platformer.state(id);checkPlanScope(record.frozen,p,state.draft);return {p,file,task,result,record,state};
 }
 async function fresh(s){const native=await reader(s.p);if(native.fingerprint!==s.record.frozen.fingerprint||native.observations.some(o=>o.result!=='APPLIED'))throw Error('场景来源发生外部变化，未采纳旧方案。');}
 async function review(s){
  const proof=verifyNarrationProof(s,await nativeReader(s.p,locations(s.p.projectId)));
  await fresh(s);const current=scope(s.p.projectId);
  if(contentHash(current.result)!==proof.resultHash||contentHash(current.record.proposal.plan)!==proof.proposalHash||contentHash(current.record.frozen)!==proof.frozenHash)throw Error('核验期间任务或方案发生变化。');
  const validated=validatePlatformerPlan(current.record.proposal.plan,current.record.frozen,current.p,current.state.draft);
  if(contentHash(validated.operations)!==contentHash(current.record.proposal.operations)||contentHash(validated.diff)!==contentHash(current.record.proposal.diff))throw Error('方案校验结果不一致。');
  return {current,proof};
 }
 return {
  async context(id){const s=scope(id,true);await fresh(s);s.record.contextRead=true;s.record.stage='SCENE_ANALYZED';atomicJson(s.file,s.task);
   if(s.record.dispatch)return s.record.dispatch;
   return {version:planVersion,room_id:s.record.frozen.roomId,profile:{id:profile.profile_id,toolkit:'Platformer Basic',coordinate_space_id:profile.coordinate_system.id},facts:s.state.sceneFacts,existing:s.state.draft.modules.map(m=>({...m,visual_ref:undefined})),allowed_modules:modules,placement_rules:profile.placement_rules,constraints:profile.scene_constraints,forbidden:profile.forbidden_operations,required_preserve:s.record.frozen.preserve,selected_instance_ids:s.record.frozen.selection,plan_fields:['version','planId','intent','target_room','preserve','operations','constraints','assumptions','needs_clarification','question'],operations:profile.supported_operations,operation_fields:['operation_type','module_type','target_instance_id','position','properties','size','reason'],rules:['12 operations maximum; IDs: lowercase letter then lowercase letters/digits/underscores, 3-64 chars','ADD uses registered default size and properties; no arbitrary visual ref, file, property or capability','MOVE uses position; SET uses properties with exactly its own key: scale/flip_x/endpoints/speed/delay/velocity/range','Existing singleton Enemy: MOVE it plus SET_ENEMY_PATROL_RANGE if needed, never add a second','Spike and Enemy feet Y must equal supporting platform surface Y; Enemy patrol interval plus 16px per side must fit support','Preserve cannot be weakened; plan is preview only. CLARIFY/REFUSE: no operations; CLARIFY one question, REFUSE question=null','SCENE_EDIT: needs_clarification=false, question=null; do not assert route reachability']};
  },
  async propose(id,plan){const s=scope(id,true);if(!s.record.contextRead)throw Error('请先读取冻结房间事实。');if(s.record.attempts)throw Error('本请求已提交过方案；不自动重试。');s.record.attempts=1;s.record.stage='CHECKING';atomicJson(s.file,s.task);
   try{await fresh(s);if(s.record.dispatch)plan=capturedPlan(plan,s.record,s.state.draft);const v=validatePlatformerPlan(plan,s.record.frozen,s.p,s.state.draft);s.record.proposal={...v,createdAt:new Date().toISOString()};s.record.stage='READY';atomicJson(s.file,s.task);return {status:v.status,summary:v.summary,draftWrites:0,engineWrites:0,message:'方案校验已完成；只有用户采纳才进入草稿，未应用游戏。'};}
   catch(e){s.record.stage='VALIDATION_FAILED';s.record.error=e.message;s.record.proposal={status:'NOT_APPLIED',summary:[e.message],operations:[],diff:[]};atomicJson(s.file,s.task);throw e;}
  },
  preview(id){try{const s=scope(id);let proposal=s.record.proposal;
   if(!proposal&&s.result.status!=='running')proposal={status:'NOT_APPLIED',summary:[s.result.error==='MODEL_OUTPUT_LIMIT'?'模型输出上限已用尽，未形成可采纳方案；草稿和游戏未修改。':'本次没有提交受限场景方案；可见回复保留在同一会话，草稿和游戏未修改。'],operations:[],diff:[]};
   const warning=reviewReceiptMatches(s);
   return {turn:s.record.frozen.turn,taskStatus:s.result.status,stage:s.record.stage,proposal,canAdopt:s.result.status==='completed'||warning,revalidationAvailable:narrationCandidate(s)&&!warning,narrationWarning:warning?'系统状态：方案已校验；附加说明未完整生成。历史任务仍为失败，尚未采纳、尚未应用到游戏。':null};}catch{return {proposal:null};}},
  async revalidate(id){const {current,proof}=await review(scope(id));current.record.review={...proof,checkedAt:new Date().toISOString()};atomicJson(current.file,current.task);return this.preview(id);},
  async decide(id,{turn,planId,decision,revision}){const s=scope(id),proposal=s.record.proposal;if(turn!==s.record.frozen.turn||proposal?.plan?.planId!==planId||proposal.status!=='PREVIEW'||!['accept','discard'].includes(decision))throw Error('当前方案失效或已经处理。');
   if(decision==='discard'){proposal.status='DISCARDED';atomicJson(s.file,s.task);return platformer.state(id);}
   if(revision!==s.state.draft.revision)throw Error('请核对最新草稿。');
   if(s.result.status!=='completed'){if(!reviewReceiptMatches(s))throw Error('请等待任务完成并核对最新草稿。');const {proof}=await review(s);if(proof.nativeHistoryHash!==s.record.review.nativeHistoryHash||proof.rawProposalHash!==s.record.review.rawProposalHash)throw Error('原生提案证据发生变化。');}
   else await fresh(s);
   const current=scope(id);if(current.record.proposal.status!=='PREVIEW'||contentHash(current.record.proposal.plan)!==contentHash(proposal.plan)||contentHash(current.result)!==contentHash(s.result))throw Error('当前方案已经处理或任务已变化。');
   const v=validatePlatformerPlan(proposal.plan,s.record.frozen,s.p,current.state.draft);
   const saved=platformer.save(id,{revision,operations:v.operations});proposal.status='ACCEPTED';proposal.acceptedRevision=saved.draft.revision;atomicJson(s.file,s.task);return saved;
  }
 };
}
