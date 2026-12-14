import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
export const profile=JSON.parse(fs.readFileSync(new URL('./profile.json',import.meta.url)));
const entry=(visual,capability,collision_role,anchor,size,properties=[],extras={})=>({visual_ref:visual,gameplay_capability:capability,collision_role,placement_anchor:anchor,default_size:size,properties,...extras});
export const modules={
 PLAYER_SPAWN:entry('player_idle','SPAWN','PLAYER_BODY','FEET',[28,84]),
 GROUND:entry('ground','SOLID','SOLID','TOP_LEFT',[256,80]),
 FLOATING_PLATFORM:entry('platform','SOLID','SOLID','TOP_CENTER',[150,18],[],{flip_x:true}),
 SPIKE_HAZARD:entry('spike','HAZARD_DEATH','HAZARD_AREA','BOTTOM_CENTER',[100,30]),
 MOVING_PLATFORM:entry('platform','FIXED_MOVING_CARRIER','SOLID','TOP_CENTER',[140,18],['endpoints','speed'],{flip_x:true}),
 FALLING_PLATFORM:entry('platform','DELAYED_DROP_RESET','SOLID','TOP_CENTER',[160,18],['delay'],{flip_x:true}),
 BOUNCE_PAD:entry('bounce','BOUNCE','BOUNCE_AREA','BOTTOM_CENTER',[112,18],['velocity']),
 ENEMY_PATROL:entry('enemy','PATROL_CONTACT_DEATH','CONTACT_HAZARD','FEET',[32,80],['range']),
 CHECKPOINT:entry('checkpoint','CHECKPOINT_RESPAWN','TRIGGER','BOTTOM_CENTER',[52,84]),
 GOAL:entry('goal','LEVEL_COMPLETE','TRIGGER','BOTTOM_CENTER',[50,118]),
 DECORATION:entry('wall','VISUAL_ONLY','NONE','TOP_LEFT',[256,256],[],{scale:true,flip_x:true}),
 BACKGROUND_FAR:entry('far','VISUAL_ONLY','NONE','SCREEN_TOP_LEFT',[1280,720],[],{screen:true}),
 BACKGROUND_MID:entry('mid','VISUAL_ONLY','NONE','SCREEN_TOP_LEFT',[1280,720],[],{screen:true}),
};
// Seed IDs describe reviewed visuals, never grant capabilities from appearance.
const seedIds={PLAYER_SPAWN:'PL-CHR-01',GROUND:'PL-ENV-01',FLOATING_PLATFORM:'PL-ENV-02',SPIKE_HAZARD:'PL-TRP-01',MOVING_PLATFORM:'PL-TRP-03',FALLING_PLATFORM:'PL-TRP-04',BOUNCE_PAD:'PL-TRP-02',ENEMY_PATROL:'PL-ENM-01',CHECKPOINT:'PL-OBJ-01',GOAL:'PL-OBJ-02',DECORATION:'PL-ENV-03',BACKGROUND_FAR:'PL-BG-01',BACKGROUND_MID:'PL-BG-02'};
for(const [kind,def] of Object.entries(modules))def.seed_asset_id=seedIds[kind];
export const error=(code,message)=>{const e=new Error(message);e.code=code;return e;};
const fail=(code,message)=>{throw error(code,message);};
const finite=(v)=>typeof v==='number'&&Number.isFinite(v);
const vector=(v)=>v&&finite(v.x)&&finite(v.y);
const keys=(v,allowed)=>{if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).some(k=>!allowed.includes(k)))fail('VALIDATION_FAILED','Unexpected fields');};
export function solidBounds(m){
 const {x,y}=m.transform.position,w=m.size.x,h=m.size.y;
 return m.module_type==='GROUND'?{x,y,w,h}:{x:x-w/2,y,w,h};
}
function bodyBounds(m){
 const {x,y}=m.transform.position,w=m.size.x,h=m.size.y;
 if(m.module_type==='PLAYER_SPAWN'||m.module_type==='CHECKPOINT')return {x:x-w/2,y:y-h,w,h};
 return {x:x-25,y:y-124,w:50,h:118};
}
const intersects=(a,b)=>a.x<b.x+b.w-0.1&&a.x+a.w>b.x+0.1&&a.y<b.y+b.h-0.1&&a.y+a.h>b.y+0.1;
function support(m,solids){
 const p=m.transform.position;
 return solids.some(s=>Math.abs(s.y-p.y)<2&&p.x>=s.x+12&&p.x<=s.x+s.w-12);
}
export function validateInstances(instances){
 if(!Array.isArray(instances)||instances.length>profile.scene_constraints.max_instances)fail('VALIDATION_FAILED','Invalid module collection');
 const ids=new Set(),counts={},[roomWidth,roomHeight]=profile.scene_constraints.bounds;
 for(const m of instances){
  keys(m,['instance_id','module_type','transform','size','visual_ref','runtime_properties']);
  const def=Object.hasOwn(modules,m.module_type)?modules[m.module_type]:null;if(!def)fail('VALIDATION_FAILED','Invalid module_type');
  if(typeof m.instance_id!=='string'||!/^[a-z][a-z0-9_]{2,63}$/.test(m.instance_id)||ids.has(m.instance_id))fail('VALIDATION_FAILED','Duplicate or unsafe instance ID');
  ids.add(m.instance_id);counts[m.module_type]=(counts[m.module_type]||0)+1;
  keys(m.transform,['position','scale','flip_x','space']);
  keys(m.transform.position,['x','y']);keys(m.transform.scale,['x','y']);keys(m.size,['x','y']);
  if(!vector(m.transform.position)||!vector(m.transform.scale)||!vector(m.size)||m.size.x<=0||m.size.y<=0||typeof m.transform.flip_x!=='boolean')fail('VALIDATION_FAILED','Invalid numeric transform/size');
  if(m.transform.space!==(def.screen?'SCREEN_SPACE':'GODOT_2D_LOCAL'))fail('PLACEMENT_INVALID','Wrong coordinate space');
  if(m.visual_ref!==def.visual_ref)fail('ASSET_NOT_FOUND','Visual ref is not registered for this module');
  if(!def.scale&&(m.transform.scale.x!==1||m.transform.scale.y!==1))fail('PROPERTY_NOT_SUPPORTED','Scale not supported');
  if(def.scale&&(m.transform.scale.x<0.25||m.transform.scale.y<0.25||m.transform.scale.x>2||m.transform.scale.y>2))fail('PLACEMENT_INVALID','Decoration scale outside bound');
  if(!def.flip_x&&m.transform.flip_x)fail('PROPERTY_NOT_SUPPORTED','Flip not supported');
  const p=m.transform.position;if(p.x<0||p.y<0||p.x>roomWidth||p.y>roomHeight)fail('PLACEMENT_INVALID','对象位置超出当前房间（OUTSIDE_ROOM_BOUNDS），未保存或应用');
  if(['PLAYER_SPAWN','CHECKPOINT','GOAL'].includes(m.module_type)){const b=bodyBounds(m);if(b.x<0||b.y<0||b.x+b.w>roomWidth||b.y+b.h>roomHeight)fail('PLACEMENT_INVALID','出生点或终点范围超出当前房间（OUTSIDE_ROOM_BOUNDS）');}
  if(['SPIKE_HAZARD','BOUNCE_PAD','ENEMY_PATROL'].includes(m.module_type)){if(p.x-m.size.x/2<0||p.x+m.size.x/2>roomWidth||p.y-m.size.y<0)fail('PLACEMENT_INVALID','游戏对象范围超出当前房间（OUTSIDE_ROOM_BOUNDS）');}
  if(def.collision_role==='SOLID'){const b=solidBounds(m);if(b.x<0||b.x+b.w>roomWidth||b.y+b.h>roomHeight)fail('PLACEMENT_INVALID','平台范围超出当前房间（OUTSIDE_ROOM_BOUNDS）');}
  if(def.screen&&(p.x!==0||p.y!==0))fail('PROPERTY_NOT_SUPPORTED','Background screen transform is read-only');
  const props=m.runtime_properties;
  if(!props||typeof props!=='object'||Array.isArray(props)||Object.keys(props).some(k=>!def.properties.includes(k)))fail('PROPERTY_NOT_SUPPORTED','Unsupported runtime property');
  if(Object.keys(props).length!==def.properties.length)fail('PROPERTY_NOT_SUPPORTED','Missing runtime property');
  if(['FLOATING_PLATFORM','MOVING_PLATFORM','FALLING_PLATFORM'].includes(m.module_type)&&
      (m.size.x<64||m.size.x>400||m.size.y!==18))fail('PLACEMENT_INVALID','Platform bounds');
  if(m.module_type==='GROUND'&&(m.size.x<64||m.size.x>1200||m.size.y<24||m.size.y>160))fail('PLACEMENT_INVALID','Ground bounds');
  if(!['GROUND','FLOATING_PLATFORM','MOVING_PLATFORM','FALLING_PLATFORM'].includes(m.module_type)&&
     (m.size.x!==def.default_size[0]||m.size.y!==def.default_size[1]))fail('PROPERTY_NOT_SUPPORTED','Size is not editable for this module');
  if(props.speed!==undefined&&(!finite(props.speed)||props.speed<10||props.speed>250))fail('PROPERTY_NOT_SUPPORTED','Moving speed outside bound');
  if(props.delay!==undefined&&(!finite(props.delay)||props.delay<0.1||props.delay>1.5))fail('PROPERTY_NOT_SUPPORTED','Fall delay outside bound');
  if(props.velocity!==undefined&&(!finite(props.velocity)||props.velocity>-500||props.velocity<-1400))fail('PROPERTY_NOT_SUPPORTED','Bounce velocity outside bound');
  if(props.endpoints!==undefined){
   keys(props.endpoints,['a','b']);keys(props.endpoints.a,['x','y']);keys(props.endpoints.b,['x','y']);
   for(const e of [props.endpoints.a,props.endpoints.b])if(!vector(e)||e.x-m.size.x/2<0||e.x+m.size.x/2>roomWidth||e.y<0||e.y+18>roomHeight)fail('PLACEMENT_INVALID','移动平台路径超出当前房间（OUTSIDE_ROOM_BOUNDS）');
   if(p.x!==props.endpoints.a.x||p.y!==props.endpoints.a.y||Math.hypot(props.endpoints.a.x-props.endpoints.b.x,props.endpoints.a.y-props.endpoints.b.y)<1)fail('PLACEMENT_INVALID','Position must equal path A; path cannot be zero');
  }
  if(props.range!==undefined){keys(props.range,['left','right']);if(!finite(props.range.left)||!finite(props.range.right)||props.range.left<0||props.range.right>roomWidth||props.range.right-props.range.left<40||p.x<props.range.left||p.x>props.range.right)fail('PLACEMENT_INVALID','Illegal patrol interval');}
 }
 for(const t of profile.scene_constraints.exactly_one)if(counts[t]!==1)fail('VALIDATION_FAILED','Exactly one '+t+' required');
 for(const t of profile.scene_constraints.singletons)if((counts[t]||0)>1)fail('VALIDATION_FAILED','Singleton '+t);
 const solids=instances.filter(m=>['GROUND','FLOATING_PLATFORM','MOVING_PLATFORM','FALLING_PLATFORM'].includes(m.module_type)).map(solidBounds);
 for(const m of instances){
  if(['PLAYER_SPAWN','CHECKPOINT','GOAL'].includes(m.module_type)){
   if(solids.some(s=>intersects(bodyBounds(m),s)))fail('PLACEMENT_INVALID','Logical marker inside solid');
   if(!support(m,solids))fail('PLACEMENT_INVALID','Marker lacks local landing support');
  }
  if(['SPIKE_HAZARD','BOUNCE_PAD'].includes(m.module_type)&&!support(m,solids))fail('PLACEMENT_INVALID','Hazard/pad lacks standing support');
  if(m.module_type==='ENEMY_PATROL'){
   const {left,right}=m.runtime_properties.range,y=m.transform.position.y;
   const intervals=solids.filter(s=>Math.abs(s.y-y)<2).sort((a,b)=>a.x-b.x);
   let cursor=left-16;for(const s of intervals)if(s.x<=cursor+0.1)cursor=Math.max(cursor,s.x+s.w);
   if(cursor<right+16)fail('PLACEMENT_INVALID','Patrol ground is discontinuous or missing');
  }
 }
 return instances;
}
export function applyOperations(input,operations){
 if(!Array.isArray(operations)||operations.length<1||operations.length>16)fail('VALIDATION_FAILED','Invalid operation collection');
 const result=structuredClone(input);
 for(const op of operations){
  keys(op,op?.type==='ADD_MODULE'?['type','instance_id','module']:op?.type==='REMOVE_MODULE'?['type','instance_id']:['type','instance_id','value']);
  if(typeof op.instance_id!=='string'||!/^[a-z][a-z0-9_]{2,63}$/.test(op.instance_id))fail('VALIDATION_FAILED','Unsafe target ID');
  if(!profile.supported_operations.includes(op.type))fail('PROPERTY_NOT_SUPPORTED','Operation not supported');
  let m=result.find(x=>x.instance_id===op.instance_id);
  if(op.type==='ADD_MODULE'){
   if(!op.module||op.module.instance_id!==op.instance_id)fail('VALIDATION_FAILED','New module identity mismatch');
   if(m){if(!isDeepStrictEqual(m,op.module))fail('VALIDATION_FAILED','Existing ID has different data');}
   else result.push(structuredClone(op.module));continue;
  }
  if(!m){if(op.type==='REMOVE_MODULE')continue;fail('MODULE_NOT_FOUND','Target instance absent');}
  if(op.type==='REMOVE_MODULE'){result.splice(result.indexOf(m),1);continue;}
  const def=modules[m.module_type];
  if(def.screen)fail('PROPERTY_NOT_SUPPORTED','Background transform is read-only');
  if(['MOVE_MODULE','SET_POSITION','SET_CHECKPOINT_POSITION','SET_GOAL_POSITION'].includes(op.type)){
   keys(op.value,['x','y']);if(!vector(op.value))fail('VALIDATION_FAILED','Invalid position');
   if(op.type==='SET_CHECKPOINT_POSITION'&&m.module_type!=='CHECKPOINT'||op.type==='SET_GOAL_POSITION'&&m.module_type!=='GOAL')fail('PROPERTY_NOT_SUPPORTED','Wrong marker type');
   m.transform.position=structuredClone(op.value);
   if(m.module_type==='MOVING_PLATFORM'){
    const dx=op.value.x-m.runtime_properties.endpoints.a.x,dy=op.value.y-m.runtime_properties.endpoints.a.y;
    m.runtime_properties.endpoints.a=structuredClone(op.value);m.runtime_properties.endpoints.b.x+=dx;m.runtime_properties.endpoints.b.y+=dy;
   }
  }else if(op.type==='SET_SCALE'){if(!def.scale)fail('PROPERTY_NOT_SUPPORTED','Scale unavailable');m.transform.scale=structuredClone(op.value);}
  else if(op.type==='SET_FLIP_X'){if(!def.flip_x)fail('PROPERTY_NOT_SUPPORTED','Flip unavailable');m.transform.flip_x=op.value;}
  else {
   const pairs={SET_PLATFORM_ENDPOINTS:['MOVING_PLATFORM','endpoints'],SET_PLATFORM_SPEED:['MOVING_PLATFORM','speed'],SET_FALL_DELAY:['FALLING_PLATFORM','delay'],SET_BOUNCE_VELOCITY:['BOUNCE_PAD','velocity'],SET_ENEMY_PATROL_RANGE:['ENEMY_PATROL','range']};
   const [kind,key]=pairs[op.type]||[];if(m.module_type!==kind)fail('PROPERTY_NOT_SUPPORTED','Property unavailable for target module');
   if(key==='endpoints'&&(!op.value||!vector(op.value.a)||!vector(op.value.b)))fail('VALIDATION_FAILED','Invalid endpoints');
   m.runtime_properties[key]=structuredClone(op.value);if(key==='endpoints')m.transform.position=structuredClone(op.value.a);
  }
 }
 return validateInstances(result);
}
