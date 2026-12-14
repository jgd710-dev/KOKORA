// Thin review contract over the unchanged Metroidvania creator validator.
import {profile,entities,applyOperations,digest,fail,jumpHeightLimits} from './adapter/contract.mjs';
export const planVersion='kokora.metroidvania-scene-plan/1';
export const toolName='godot_metroidvania_propose_plan';
const strict=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
export function checkPlanScope(f,p,d){
 if(f.projectId!==p.projectId||f.rootPath!==p.rootPath||f.canvasId!==p.canvasId||f.sessionId!==p.executorSessionId||d.projectId!==p.projectId||d.canvasId!==p.canvasId||d.profileId!==profile.profile_id||f.profileVersion!==profile.version||d.mappingMode!=='GODOT_2D_LOCAL'||!d.definition.rooms[f.roomId])fail('PLAN_IDENTITY_MISMATCH');
 if(d.revision!==f.revision||d.baseFingerprint!==f.fingerprint||digest(d.definition)!==f.definitionHash)fail('STALE_REVISION');
 // Engine outcome is not a prerequisite for editing an un-applied design.
 // The Adapter retains UNKNOWN / APPLYING / CONFLICT at its write boundary.
}
export function validatePlan(plan,record,p,d){
 const f=record.frozen,c=record.dispatch;checkPlanScope(f,p,d);
 if(!strict(plan,['intent','summary','target_room','preserve','operations','assumptions','needs_clarification'])||Object.keys(plan).length!==7||!['SCENE_EDIT','CLARIFY','REFUSE'].includes(plan.intent)||plan.target_room!==f.roomId||typeof plan.summary!=='string'||!plan.summary.trim()||plan.summary.length>180||typeof plan.needs_clarification!=='boolean'||!Array.isArray(plan.operations)||plan.operations.length>12||!Array.isArray(plan.assumptions)||plan.assumptions.length>3||plan.assumptions.some(s=>typeof s!=='string'||s.length>180))fail('PLAN_SCHEMA_INVALID');
 const ids=entities(d.definition).map(m=>m.instance_id);
 if(!Array.isArray(plan.preserve)||new Set(plan.preserve).size!==plan.preserve.length||plan.preserve.some(id=>!ids.includes(id))||f.preserve.some(id=>!plan.preserve.includes(id)))fail('PRESERVE_VIOLATION');
 if(plan.intent!=='SCENE_EDIT'){
  if(plan.operations.length||plan.needs_clarification!==(plan.intent==='CLARIFY')||plan.intent==='CLARIFY'&&(/[?？].*[?？]/.test(plan.summary)||plan.summary.length>180))fail('PLAN_SCHEMA_INVALID');
  return {plan:structuredClone(plan),planId:'mv_plan_'+digest(f.turn).slice(0,20),operations:[],diff:[],status:plan.intent==='CLARIFY'?'NEEDS_CLARIFICATION':'NOT_APPLIED',summary:[plan.summary]};
 }
 if(plan.needs_clarification||!plan.operations.length)fail('PLAN_SCHEMA_INVALID');
 for(const op of plan.operations){
  if(!c.allowed_operations.includes(op.operation)||op.room_id&&op.room_id!==f.roomId||op.operation.endsWith('_connection')&&!c.connection_scope)fail('PLAN_SCOPE_INVALID');
  if(op.module&&!c.allowed_modules.includes(op.module.module_type))fail('UNSUPPORTED_MODULE_TYPE');
  if(op.operation.endsWith('_connection')&&op.connection?.source.room_id!==f.roomId&&op.operation!=='remove_connection')fail('PLAN_SCOPE_INVALID');
 }
 const warnings=[],next=applyOperations(d.definition,plan.operations,plan.preserve,warnings),before=entities(d.definition),after=entities(next);
 if(c.connection_scope===false&&digest(next.connections)!==digest(d.definition.connections))fail('PRESERVE_VIOLATION');
 for(const [id,r]of Object.entries(d.definition.rooms))if(id!==f.roomId&&digest(r)!==digest(next.rooms[id]))fail('PLAN_SCOPE_INVALID');
 const diff=[...new Set([...before,...after].map(m=>m.instance_id))].map(id=>({instanceId:id,before:before.find(m=>m.instance_id===id)||null,after:after.find(m=>m.instance_id===id)||null})).filter(v=>digest(v.before)!==digest(v.after));
 if(!diff.length)fail('PLAN_NO_CHANGE');
 // Only for a request explicitly requiring a double-jump ledge: check local height evidence, not route playability.
 if(c.rules.double_jump_ledge){
  const added=diff.filter(v=>!v.before&&v.after?.module_type==='PLATFORM').map(v=>v.after);
  const rewards=diff.filter(v=>!v.before&&v.after?.module_type==='ONE_TIME_REWARD').map(v=>v.after);
  const {single_jump_height:single,double_jump_height:maximum}=jumpHeightLimits();
  // Apply the same height rule to the final proposal, including added/moved/removed supports.
  if(!added.some(m=>rewards.some(o=>Math.abs(o.position[1]+38-m.position[1])<.2&&o.position[0]-14>=m.position[0]&&o.position[0]+14<=m.position[0]+m.properties.size[0])&&next.rooms[f.roomId].solids.some(s=>s.position[1]-m.position[1]>single&&s.position[1]-m.position[1]<=maximum)))fail('DOUBLE_JUMP_LEDGE_INVALID');
 }
 return {plan:structuredClone(plan),planId:'mv_plan_'+digest(f.turn).slice(0,20),operations:structuredClone(plan.operations),diff,warnings,status:'PREVIEW',summary:[plan.summary,...diff.map(v=>(v.after?v.before?'调整':'新增':'移除')+' · '+(v.after||v.before).module_type),'保护 '+plan.preserve.length+' 个稳定对象；尚未采纳或应用。',warnings.length?'路线设计尚未完成；允许继续编辑，应用时必须重新校验。':'局部空间校验通过；不保证任意关卡路线可达性。']};
}
