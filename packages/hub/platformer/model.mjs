// Platformer codec for the existing bounded Draft/content Undo-Redo semantics.
// Native Canvas owns gestures; the Adapter owns all validation and engine writes.
export const names={PLAYER_SPAWN:'玩家出生点',GROUND:'地面',FLOATING_PLATFORM:'悬空平台',SPIKE_HAZARD:'尖刺',MOVING_PLATFORM:'移动平台',FALLING_PLATFORM:'下落平台',BOUNCE_PAD:'弹跳板',ENEMY_PATROL:'巡逻敌人',CHECKPOINT:'检查点',GOAL:'终点',DECORATION:'装饰',BACKGROUND_FAR:'远景',BACKGROUND_MID:'中景'};
import {same,pending,fitViewport as fitCoreViewport} from '../creator/draft.mjs';
export {same,pending,recordEdit,historyEdit} from '../creator/draft.mjs';
export function boundsFor(m,facts){
 const exact=facts.find(f=>f.instance_id===m.instance_id);
 const proto=exact||facts.find(f=>f.module_type===m.module_type);
 const box=proto?.visuals?.[0]?.bbox;
 if(!box)throw Error('真实素材边界不可用');
 // Platforms/ground can differ in width; these visuals fill the native collider surface.
 if(m.module_type==='GROUND')return {x:0,y:0,w:m.size.x,h:m.size.y};
 if(['FLOATING_PLATFORM','MOVING_PLATFORM','FALLING_PLATFORM'].includes(m.module_type)){
  const factor=m.size.x/(proto.module_size?.x||m.size.x);
  return {x:box.x*factor,y:box.y*factor,w:box.w*factor,h:box.h*factor};
 }
 const factor=m.module_type==='DECORATION'?m.transform.scale.x/(proto.decoration_scale||0.8):1;
 return {x:box.x*factor,y:box.y*factor,w:box.w*factor,h:box.h*factor};
}
export function projectPosition(m,facts){
 const b=boundsFor(m,facts),p=m.transform.position;
 return {x:p.x+b.x,y:p.y+b.y,width:b.w,height:b.h};
}
export function fromCanvas(m,facts,p){
 const b=boundsFor(m,facts);
 return {x:Math.round((p.x-b.x)*100)/100,y:Math.round((p.y-b.y)*100)/100};
}
export function delta(d,ids=pending(d)){
 const output=[],before=new Map(d.applied.map(m=>[m.instance_id,m])),after=new Map(d.modules.map(m=>[m.instance_id,m]));
 for(const id of ids){
  const a=before.get(id),b=after.get(id);
  if(same(a,b))continue;
  if(!b){output.push({type:'REMOVE_MODULE',instance_id:id});continue;}
  if(!a){output.push({type:'ADD_MODULE',instance_id:id,module:b});continue;}
  const put=(type,value)=>output.push({type,instance_id:id,value});
  if(!same(a.transform.position,b.transform.position))put('MOVE_MODULE',b.transform.position);
  if(!same(a.transform.scale,b.transform.scale))put('SET_SCALE',b.transform.scale);
  if(a.transform.flip_x!==b.transform.flip_x)put('SET_FLIP_X',b.transform.flip_x);
  const keys={endpoints:'SET_PLATFORM_ENDPOINTS',speed:'SET_PLATFORM_SPEED',delay:'SET_FALL_DELAY',velocity:'SET_BOUNCE_VELOCITY',range:'SET_ENEMY_PATROL_RANGE'};
  for(const [key,type]of Object.entries(keys))if(!same(a.runtime_properties[key],b.runtime_properties[key]))put(type,b.runtime_properties[key]);
 }
 return output;
}
export function fitViewport(rect,bounds={width:3600,height:720}){
 return fitCoreViewport(rect,bounds);
}
