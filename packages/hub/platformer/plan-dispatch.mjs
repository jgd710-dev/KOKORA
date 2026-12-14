// Bounded native request projection. History and the existing session remain untouched.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {modules,profile,solidBounds} from './adapter/contract.mjs';
const bytes=value=>Buffer.byteLength(typeof value==='string'?value:JSON.stringify(value));
const keys=(v,allowed)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
export const PATROL_SUPPORT_MARGIN=16;
export function patrolSupportBounds(m){
 const b=solidBounds(m);
 return {...b,patrol_min:b.x+PATROL_SUPPORT_MARGIN,patrol_max:b.x+b.w-PATROL_SUPPORT_MARGIN};
}
export function compactPlanContext(p,d,frozen,prompt){
 const bounds=d.spatial.room_bounds,selected=d.modules.filter(m=>frozen.selection.includes(m.instance_id));
 let area=null;
 if(/右边|右侧|右半/.test(prompt))area={min_x:bounds.x+bounds.width/2,max_x:bounds.x+bounds.width};
 else if(/左边|左侧|左半/.test(prompt))area={min_x:bounds.x,max_x:bounds.x+bounds.width/2};
 else if(selected.length)area={min_x:Math.max(bounds.x,Math.min(...selected.map(m=>m.transform.position.x))-320),max_x:Math.min(bounds.x+bounds.width,Math.max(...selected.map(m=>m.transform.position.x))+320)};
 const marker=kind=>d.modules.filter(m=>m.module_type===kind).map(m=>({instance_id:m.instance_id,position:m.transform.position}));
 const preserve=d.modules.filter(m=>frozen.preserve.includes(m.module_type)).map(m=>({instance_id:m.instance_id,module_type:m.module_type,position:m.transform.position}));
 const existing=area?d.modules.filter(m=>!modules[m.module_type].screen&&!preserve.some(v=>v.instance_id===m.instance_id)&&(m.module_type==='ENEMY_PATROL'||m.transform.position.x+(m.size.x||0)>=area.min_x&&m.transform.position.x-(m.size.x||0)<=area.max_x)):selected;
 const allowedAdd=area?['FLOATING_PLATFORM','SPIKE_HAZARD','DECORATION']:['DECORATION'];
 const enemyPatrolRelevant=!!area&&existing.some(m=>m.module_type==='ENEMY_PATROL');
 const context={project_id:p.projectId,toolkit:p.enabledToolkits.find(v=>v.startsWith('kokora.platformer.')),profile:profile.profile_id,target_room:d.sceneIdentity,coordinate_space:d.coordinateSpaceId,room_bounds:bounds,camera_view_size:d.spatial.camera_view_size,player_spawn:marker('PLAYER_SPAWN'),checkpoint:marker('CHECKPOINT'),goal:marker('GOAL'),kill_plane:{y:d.spatial.kill_plane_y,comparison:'>'},target_area:area||'UNRESOLVED_NO_SELECTION',preserve,selected_ids:frozen.selection,
  existing:existing.map(m=>({instance_id:m.instance_id,module_type:m.module_type,position:m.transform.position,size:m.size,...(Object.keys(m.runtime_properties).length?{properties:m.runtime_properties}:{}),...(modules[m.module_type].collision_role==='SOLID'?{solid:enemyPatrolRelevant?patrolSupportBounds(m):solidBounds(m)}:{})})),
  allowed_add:Object.fromEntries(allowedAdd.map(k=>[k,{size:modules[k].default_size,anchor:modules[k].placement_anchor,capability:modules[k].gameplay_capability}])),allowed_operations:area?['ADD_MODULE','MOVE_MODULE','SET_ENEMY_PATROL_RANGE']:['ADD_MODULE'],
  ...(enemyPatrolRelevant?{enemy_patrol_rule:{PATROL_SUPPORT_MARGIN,min_patrol_width:40,
   support:'Enemy feet Y equals the solid platform top. Use final support bounds after all planned operations.',
   inequalities:['patrol_min >= support_left + 16','patrol_max <= support_right - 16','patrol_max - patrol_min >= 40','patrol_min <= enemy_x <= patrol_max'],
   new_platform_bounds:'TOP_CENTER: support_left = x - width/2; support_right = x + width/2. Patrol endpoints must be INSIDE these edges, never equal to them.',
   insufficient_support:'If platform width < 72, choose another legal support, adjust the platform plan, or omit the Enemy placement; never relax the margin.',
   singleton:'Move the existing Enemy and SET_ENEMY_PATROL_RANGE together; never add a second Enemy.'}}:{}),
  rules:['Only registered capabilities; no files, scripts, Apply or generated gameplay.','Platform TOP_CENTER; spike BOTTOM_CENTER. Hazard feet Y matches a solid top.','Exactly one Goal; protected identities/positions cannot change.','New platform width64..400 and height18; other added sizes use defaults. Positions and complete bounds stay inside Room.','UNRESOLVED_NO_SELECTION requires one essential clarification with zero operations. No reachability guarantee.']};
 if(bytes(context)>6500)throw Error('规划事实超过本轮安全派发上限；未调用模型。');
 return context;
}
const vector={type:'object',properties:{x:{type:'number'},y:{type:'number'}},required:['x','y'],additionalProperties:false};
export const modelPlanSchema={type:'object',properties:{
 intent:{type:'string',enum:['SCENE_EDIT','CLARIFY','REFUSE']},summary:{type:'string',minLength:1,maxLength:140},target_room:{type:'string'},preserve:{type:'array',items:{type:'string'},maxItems:8},
 operations:{type:'array',maxItems:12,items:{type:'object',properties:{operation_type:{type:'string',enum:profile.supported_operations},module_type:{type:'string',enum:Object.keys(modules)},target_instance_id:{type:'string'},position:vector,size:vector,properties:{type:'object',properties:{range:{type:'object',properties:{left:{type:'number'},right:{type:'number'}},required:['left','right'],additionalProperties:false}},additionalProperties:false}},required:['operation_type','module_type','target_instance_id'],additionalProperties:false}},
 assumptions:{type:'array',items:{type:'string',maxLength:140},maxItems:3},needs_clarification:{type:'boolean'}},required:['intent','summary','target_room','preserve','operations','assumptions','needs_clarification'],additionalProperties:false};
export function capturedPlan(value,record,d){
 if(!keys(value,Object.keys(modelPlanSchema.properties))||Object.keys(value).length!==7||typeof value.summary!=='string'||!value.summary.trim()||value.summary.length>140||!Array.isArray(value.preserve)||!Array.isArray(value.operations)||!Array.isArray(value.assumptions))throw Error('原生结构化方案字段无效；未应用。');
 const context=record.dispatch;
 if(context.target_area==='UNRESOLVED_NO_SELECTION'&&value.intent==='SCENE_EDIT')throw Error('当前区域不明确；请先提出一个必要问题，未修改草稿。');
 for(const id of value.preserve)if(!d.modules.some(m=>m.instance_id===id))throw Error('保护目标身份不存在。');
 for(const protectedObject of context.preserve)if(!value.preserve.includes(protectedObject.instance_id))throw Error('方案未保留用户明确保护的真实对象。');
 for(const op of value.operations)if(!context.allowed_operations.includes(op.operation_type)||op.operation_type==='ADD_MODULE'&&!Object.hasOwn(context.allowed_add,op.module_type))throw Error('操作超出本次派发的模块/操作范围。');
 return {version:'kokora.platformer-scene-plan/1',planId:'plan_'+crypto.createHash('sha256').update(record.frozen.turn).digest('hex').slice(0,20),intent:value.intent,target_room:value.target_room,preserve:[...new Set(value.preserve.map(id=>d.modules.find(m=>m.instance_id===id).module_type))],operations:value.operations.map(op=>({...op,reason:value.summary})),constraints:[],assumptions:value.assumptions,needs_clarification:value.needs_clarification,question:value.intent==='CLARIFY'?value.summary:null};
}
export const structuredPlanInstruction='Translate this user request by calling godot_platformer_propose_plan exactly once with {plan: ...}. Never print a JSON plan as text. No preface, analysis, scene-fact repetition or other tool calls. Facts/Skill below are authoritative. preserve contains existing instance IDs. For CLARIFY use summary as one necessary question, no operations. No files, code, Canvas or engine writes; user reviews/adopts/applies later. After the tool returns, give only one Chinese status sentence of at most 60 characters based on its result; do not repeat the plan or explain step limits. Never call another tool or retry.';
export function nativePlanSystem(record){
 const skill=fs.readFileSync(new URL('../../../godot/skills/platformer-scene-planning/SKILL.md',import.meta.url),'utf8');
 const text=structuredPlanInstruction+'\n'+skill+'\nCurrent scoped facts: '+JSON.stringify(record.dispatch);
 if(bytes(text)>10000)throw Error('模型上下文超过安全上限；未发送。');return text;
}
export function trimPlanningHistory(messages,record){
 const index=messages.findIndex(m=>m.info.id===record.frozen.turn&&m.info.sessionID===record.frozen.sessionId&&m.info.role==='user');
 if(index<0)throw Error('本次冻结消息不在原生session中；不派发。');
 return structuredClone(messages.slice(index));
}
