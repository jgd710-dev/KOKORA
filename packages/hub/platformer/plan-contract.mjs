// A bounded review envelope over the existing Platformer Adapter. No persistence or engine writes.
import crypto from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {profile,modules,applyOperations} from './adapter/contract.mjs';
import {names} from './model.mjs';
export const planVersion='kokora.platformer-scene-plan/1';
export const contentHash=value=>crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');
const fail=message=>{throw Error('方案校验失败：'+message);};
const object=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k));
const strings=(values,max)=>Array.isArray(values)&&values.length<=max&&values.every(s=>typeof s==='string'&&s.length>0&&s.length<=180);
const id=value=>typeof value==='string'&&/^[a-z][a-z0-9_]{2,63}$/.test(value);
export function explicitPreserve(prompt){
 const phrases=prompt.split(/[。！!？?；;\n]/).filter(s=>/不要动|不要改|别动|别改|保持.*不变|不修改/.test(s));
 return [['CHECKPOINT','检查点'],['GOAL','终点'],['PLAYER_SPAWN','出生点']].filter(([,word])=>phrases.some(s=>s.includes(word))).map(([kind])=>kind);
}
export function checkPlanScope(frozen,p,d){
 if(frozen.projectId!==p.projectId||frozen.canvasId!==p.canvasId||frozen.sessionId!==p.executorSessionId||frozen.rootPath!==p.rootPath||d.projectId!==p.projectId||d.canvasId!==p.canvasId||d.sceneIdentity!==frozen.roomId||d.coordinateSpaceId!==frozen.coordinateSpaceId||d.mappingMode!=='GODOT_2D_LOCAL')fail('工程、会话或房间身份已变化，请返回原目标。');
 if(d.revision!==frozen.revision||d.baseFingerprint!==frozen.fingerprint||contentHash(d.modules)!==frozen.moduleHash)fail('草稿或来源已变化；旧方案不会覆盖新修改，请重新规划。');
 if(!d.spatial||d.spatial.room_id!==frozen.roomId||d.spatial.source.scene_fingerprint!==frozen.fingerprint||['UNKNOWN','APPLYING','EXTERNAL_CHANGE'].includes(d.application.state))fail('场景状态待核实；请先重新读取。');
}
export function validatePlatformerPlan(plan,frozen,p,d){
 checkPlanScope(frozen,p,d);
 if(!object(plan,['version','planId','target_room','intent','preserve','operations','constraints','assumptions','needs_clarification','question'])||plan.version!==planVersion||!id(plan.planId)||plan.target_room!==frozen.roomId||!['SCENE_EDIT','CLARIFY','REFUSE'].includes(plan.intent)||typeof plan.needs_clarification!=='boolean')fail('版本、目标房间或必需字段无效。');
 if(!Array.isArray(plan.preserve)||new Set(plan.preserve).size!==plan.preserve.length||plan.preserve.some(k=>!Object.hasOwn(modules,k))||frozen.preserve.some(k=>!plan.preserve.includes(k)))fail('未保留用户明确保护的对象。');
 if(!strings(plan.constraints,8)||!strings(plan.assumptions,4)||!Array.isArray(plan.operations)||plan.operations.length>12)fail('约束、假设或操作数量无效。');
 if(plan.intent!=='SCENE_EDIT'){
  if(plan.operations.length||plan.needs_clarification!==(plan.intent==='CLARIFY')||plan.intent==='CLARIFY'&&(typeof plan.question!=='string'||!plan.question.length||plan.question.length>180||/[?？].*[?？]/.test(plan.question))||plan.intent==='REFUSE'&&plan.question!==null)fail('澄清或拒绝不得携带修改；只允许一个必要问题。');
  return {plan:structuredClone(plan),operations:[],diff:[],status:plan.intent==='CLARIFY'?'NEEDS_CLARIFICATION':'NOT_APPLIED',summary:[plan.intent==='CLARIFY'?'需要先明确范围：'+plan.question:'当前请求不适用于此关卡；未修改草稿或游戏。']};
 }
 if(plan.needs_clarification||plan.question!==null||!plan.operations.length)fail('可采纳方案需有受支持操作，且不能同时等待澄清。');
 const native=[],seen=new Set(),lookup=new Map(d.modules.map(m=>[m.instance_id,m]));
 for(const op of plan.operations){
  if(!object(op,['operation_type','module_type','target_instance_id','position','properties','size','reason'])||!profile.supported_operations.includes(op.operation_type)||!Object.hasOwn(modules,op.module_type)||!id(op.target_instance_id)||typeof op.reason!=='string'||!op.reason.trim()||op.reason.length>180)fail('未知操作、模块、目标或说明。');
  const kind=op.module_type,def=modules[kind],existing=lookup.get(op.target_instance_id),type=op.operation_type;
  if(plan.preserve.includes(kind)||existing&&plan.preserve.includes(existing.module_type))fail('操作触及保护对象：'+names[kind]);
  if(type==='ADD_MODULE'){
   if(existing||seen.has(op.target_instance_id)||!op.position)fail('新增身份已存在或位置缺失。');
   const module={instance_id:op.target_instance_id,module_type:kind,transform:{position:op.position,scale:{x:1,y:1},flip_x:false,space:def.screen?'SCREEN_SPACE':'GODOT_2D_LOCAL'},size:op.size||{x:def.default_size[0],y:def.default_size[1]},visual_ref:def.visual_ref,runtime_properties:op.properties||{}};
   native.push({type,instance_id:op.target_instance_id,module});lookup.set(module.instance_id,module);seen.add(module.instance_id);
  }else{
   if(!existing||existing.module_type!==kind||op.size!==undefined)fail('目标身份/类别不匹配，不能按同名对象猜测。');
   if(type==='REMOVE_MODULE'){
    if(op.position!==undefined||op.properties!==undefined)fail('移除不能携带其他修改。');
    native.push({type,instance_id:op.target_instance_id});lookup.delete(op.target_instance_id);
   }else{
    const position=['MOVE_MODULE','SET_POSITION','SET_CHECKPOINT_POSITION','SET_GOAL_POSITION'].includes(type);
    const key={SET_SCALE:'scale',SET_FLIP_X:'flip_x',SET_PLATFORM_ENDPOINTS:'endpoints',SET_PLATFORM_SPEED:'speed',SET_FALL_DELAY:'delay',SET_BOUNCE_VELOCITY:'velocity',SET_ENEMY_PATROL_RANGE:'range'}[type];
    if(position?(op.position===undefined||op.properties!==undefined):(op.position!==undefined||!object(op.properties,[key])||Object.keys(op.properties).length!==1))fail('该操作的字段不适用。');
    native.push({type,instance_id:op.target_instance_id,value:position?op.position:op.properties[key]});
   }
  }
 }
 let projected;try{projected=applyOperations(d.modules,native);}catch(e){fail(e.message);}
 for(const kind of plan.preserve)if(!isDeepStrictEqual(d.modules.filter(m=>m.module_type===kind),projected.filter(m=>m.module_type===kind)))fail('保护对象实际发生变化。');
 const ids=new Set([...d.modules.map(m=>m.instance_id),...projected.map(m=>m.instance_id)]);
 const diff=[...ids].map(id=>({instanceId:id,before:d.modules.find(m=>m.instance_id===id)||null,after:projected.find(m=>m.instance_id===id)||null})).filter(v=>!isDeepStrictEqual(v.before,v.after));
 if(!diff.length)fail('没有实际变化。');
 const summary=diff.map(v=>(v.after?(v.before?'调整':'新增'):'移除')+' · '+names[(v.after||v.before).module_type]);
 if(plan.preserve.length)summary.push('保持'+plan.preserve.map(k=>names[k]).join('、')+'不变');
 summary.push('所有对象已通过房间与局部支撑校验；完整路线可达性未证明');
 return {plan:structuredClone(plan),operations:native,diff,status:'PREVIEW',summary};
}
