// Adapter-owned saved gameplay space. Canvas viewport transforms never own these facts.
export function spatialFacts(native,playerSource,sourceHash,expectedBounds){
 const r=native.spatial_native;
 if(!r||r.room_bounds.width!==expectedBounds[0]||r.room_bounds.height!==expectedBounds[1])throw Error('Room空间事实与已锁Profile不一致');
 const match=playerSource.match(/if position\.y > (\d+(?:\.\d+)?):\s*\n\s*level\.kill_player\("fall_out"\)/g);
 if(match?.length!==1)throw Error('实际Kill Plane条件无法确定；未猜测死亡边界');
 const kill=Number(match[0].match(/> (\d+(?:\.\d+)?)/)[1]);
 const {room_bounds:b,camera:c}=r;
 if(![b.x,b.y,b.width,b.height,c.viewport_size.x,c.viewport_size.y,c.zoom.x,c.zoom.y,kill].every(Number.isFinite)||c.zoom.x<=0||c.zoom.y<=0||c.viewport_size.x<=0||c.viewport_size.y<=0)throw Error('空间数值无效');
 const spawn=native.modules.find(m=>m.module_type==='PLAYER_SPAWN'),goal=native.modules.find(m=>m.module_type==='GOAL');
 if(!spawn||!goal||c.rotation!==0)throw Error('当前单Room镜头/逻辑标记合同不满足');
 return {room_id:native.scene_identity,display_name:'第一关',coordinate_space_id:native.coordinate_space_id,mapping_mode:'GODOT_2D_LOCAL',room_bounds:b,
  world_min_x:b.x,world_max_x:b.x+b.width,world_min_y:b.y,world_max_y:b.y+b.height,
  camera_view_size:{x:c.viewport_size.x/c.zoom.x,y:c.viewport_size.y/c.zoom.y},camera:c,
  player_spawn:{instance_id:spawn.instance_id,...spawn.transform.position},goal_position:{instance_id:goal.instance_id,...goal.transform.position},kill_plane_y:kill,
  source:{observed_from:native.observed_from,scene_fingerprint:native.fingerprint,kill_plane:{script:'res://scripts/player.gd',sha256:sourceHash,condition:'player.position.y > '+kill,anchor:'player feet',effect:'fall_out'}}};
}
export function layoutSpatial(saved,modules){
 if(!saved)return null;
 const find=kind=>modules.find(m=>m.module_type===kind);
 const spawn=find('PLAYER_SPAWN'),goal=find('GOAL');
 const marker=(m,before)=>({instance_id:m.instance_id,...m.transform.position,state:m.instance_id===before.instance_id&&m.transform.position.x===before.x&&m.transform.position.y===before.y?'APPLIED':'DESIGN_ONLY'});
 return {...saved,player_spawn:marker(spawn,saved.player_spawn),goal_position:marker(goal,saved.goal_position),marker_source:'CURRENT_DESIGN_MODULES',saved_player_spawn:saved.player_spawn,saved_goal_position:saved.goal_position};
}
export function cameraFrame(space){
 const {camera_view_size:v,camera:c,player_spawn:p}=space;
 const center={x:p.x+c.offset.x,y:p.y+c.offset.y};
 return {x:Math.max(c.limits.left,Math.min(center.x-v.x/2,c.limits.right-v.x)),y:Math.max(c.limits.top,Math.min(center.y-v.y/2,c.limits.bottom-v.y)),width:v.x,height:v.y};
}
export function projectRect(rect,viewport){
 return {x:viewport.x+rect.x*viewport.k,y:viewport.y+rect.y*viewport.k,width:rect.width*viewport.k,height:rect.height*viewport.k};
}
export function sceneFacts(space,modules,registry){
 return {ROOM_BOUNDS:space.room_bounds,CAMERA_VIEW:{size:space.camera_view_size,initial_frame:cameraFrame(space),mode:'SPAWN_REFERENCE_NOT_LIVE_CAMERA'},PLAYER_SPAWN:space.player_spawn,GOAL:space.goal_position,KILL_PLANE:{y:space.kill_plane_y,comparison:'>',source:space.source.kill_plane},MODULES:modules.map(m=>({instance_id:m.instance_id,module_type:m.module_type,position:m.transform.position,coordinate_space:m.transform.space})),POSITIONS:modules.map(m=>({instance_id:m.instance_id,...m.transform.position,space:m.transform.space})),CAPABILITIES:Object.fromEntries(modules.map(m=>[m.instance_id,registry[m.module_type].gameplay_capability]))};
}
