// ScenePlan is a review envelope around the existing P4/R7 edit operations.
// Validation never persists a Draft, calls a model, or writes a Godot file.
import {mutateDraft, validateDraft} from './draft-contract.mjs';
export const planVersion='kokora.scene-plan/1';
const fail=message=>{throw Error(message);};
const keys=(value,allowed)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>allowed.includes(k));
const identity=value=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(value);
export function checkFrozenDraft(frozen,draft,facts){
  if(frozen.projectId!==draft.projectId||frozen.projectId!==facts.projectId||frozen.canvasId!==draft.canvasId||frozen.sceneId!==draft.sceneRef||frozen.coordinateSpaceId!==draft.coordinateSpaceId)fail('方案目标与当前项目或场景不一致；原草稿保留，请返回原目标。');
  if(frozen.draftRevision!==draft.revision)fail('草稿已在请求后变化；旧方案未采纳，请基于当前草稿重新规划。');
  if(frozen.engineFingerprint!==draft.baseEngineFingerprint||frozen.engineFingerprint!==facts.baseFingerprint)fail('场景来源发生外部变化；没有覆盖工程，请先核对来源。');
}
export function validatePlan(plan,frozen,draft,facts){
  checkFrozenDraft(frozen,draft,facts);
  if(!keys(plan,['version','planId','projectId','sceneId','draftRevision','engineFingerprint','scope','operations','warnings'])||plan.version!==planVersion||!identity(plan.planId))fail('ScenePlan版本或结构无效。');
  if(plan.projectId!==frozen.projectId||plan.sceneId!==frozen.sceneId||plan.draftRevision!==frozen.draftRevision||plan.engineFingerprint!==frozen.engineFingerprint)fail('ScenePlan项目、场景或版本不匹配。');
  if(!keys(plan.scope,['canvasId','sessionId','coordinateSpaceId'])||plan.scope.canvasId!==frozen.canvasId||plan.scope.sessionId!==frozen.sessionId||plan.scope.coordinateSpaceId!==frozen.coordinateSpaceId)fail('ScenePlan会话或坐标空间不匹配。');
  if(!Array.isArray(plan.operations)||!plan.operations.length||plan.operations.length>Math.min(32,frozen.operationBudget))fail('方案必须包含1–32项受支持的视觉编辑。');
  if(!Array.isArray(plan.warnings)||plan.warnings.length>8||plan.warnings.some(v=>typeof v!=='string'||v.length>240))fail('方案提示无效。');
  let projected=structuredClone(draft);const seen=new Set(),diff=[];
  for(const op of plan.operations){
    if(!keys(op,['id','operation','args','reason','dependencies'])||!identity(op.id)||seen.has(op.id)||typeof op.reason!=='string'||op.reason.length>240||!Array.isArray(op.dependencies)||op.dependencies.some(id=>!seen.has(id)))fail('操作身份、顺序依赖或简短说明无效。');
    const allowed=['ADD_INSTANCE','MOVE_INSTANCE','DUPLICATE_INSTANCE','REMOVE_INSTANCE','APPEARANCE'];
    if(!allowed.includes(op.operation)||!keys(op.args,['placementId','moduleId','x','y','newPlacementId','scale']))fail('只允许已登记的场景视觉操作。');
    const before=projected.placements.find(p=>p.placementId===op.args.placementId);
    if((frozen.lockedPlacementIds||[]).includes(op.args.placementId)&&op.operation!=='DUPLICATE_INSTANCE')fail('此对象已锁定；AI不得改变或移除它。');
    const moduleId=op.operation==='ADD_INSTANCE'?op.args.moduleId:before?.moduleId;
    if(!frozen.allowedModuleIds.includes(moduleId)||!facts.modules.some(m=>m.moduleId===moduleId&&m.allowedScenes.includes(draft.sceneRef)))fail('素材未注册或不适用于当前场景。');
    if(op.operation==='ADD_INSTANCE'&&op.args.scale!==undefined)fail('新增采用模块默认尺寸；调整外观请使用明确的外观操作。');
    projected=mutateDraft(projected,facts.modules,{operation:op.operation,args:op.args},plan.planId+'_'+op.id);
    const targetId=op.operation==='DUPLICATE_INSTANCE'?op.args.newPlacementId:op.args.placementId;
    const after=projected.placements.find(p=>p.placementId===targetId)||null;
    diff.push({id:op.id,operation:op.operation,moduleId,before:op.operation==='DUPLICATE_INSTANCE'?null:before||null,after,reason:op.reason});seen.add(op.id);
  }
  validateDraft(projected,facts.modules);
  return {plan:structuredClone(plan),projected,diff,summary:{add:diff.filter(x=>!x.before).length,move:diff.filter(x=>x.before&&x.after).length,remove:diff.filter(x=>!x.after).length},moduleIds:[...new Set(diff.map(x=>x.moduleId))]};
}
