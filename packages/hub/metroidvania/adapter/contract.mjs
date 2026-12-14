import fs from 'node:fs';
import {validEnemyParameters} from '../canvas/enemy-parameters.mjs';
import {containerOperations,containerEntities,containerDelta,references} from '../canvas/containers.mjs';
import {containerRecords,initializeContainers,validateContainers,childContainers} from '../canvas/container-scope.mjs';
import crypto from 'node:crypto';
import {semanticEntities,instancePresentation,validateSemantic,semanticOperation,semanticDelta} from '../canvas/semantic-contract.mjs';
import {same} from '../../platformer/model.mjs';
const stable=v=>v&&typeof v==='object'?Array.isArray(v)?v.map(stable):Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
export const profile=JSON.parse(fs.readFileSync(new URL('./profile.json',import.meta.url)));
// Shared projections of existing Adapter rules; keep the acceptance predicates unchanged.
export const modulePropertyKeys={PLATFORM:['size'],ENEMY:['patrol','health','damage','speed'],CHECKPOINT:['value','label'],ABILITY_PICKUP:['value','label'],ONE_TIME_REWARD:['value','label'],ENTRANCE:['endpoint_kind','entrance_key','facing','connection_id','label'],ABILITY_GATE:['requires','connection_id','endpoint_id','label','geometry']};
export function jumpHeightLimits(){const single=profile.spatial.jump_velocity**2/(2*profile.spatial.gravity);return {single_jump_height:single,double_jump_height:single*2};}
export const error=(code,message=code)=>Object.assign(Error(message),{code});
export const digest=value=>crypto.createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
export function fail(code,message){throw error(code,message);}
const object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const vec=v=>Array.isArray(v)&&v.length===2&&v.every(finite);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_:.-]{1,100}$/.test(v);
function keys(v,allowed,code='UNSUPPORTED_OPERATION'){
 if(!object(v)||Object.keys(v).some(k=>!allowed.includes(k)))fail(code,'Unexpected fields');
}
const box=(p,s)=>({x:p[0],y:p[1],w:s[0],h:s[1]});
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const contains=(a,b)=>b.x>=a.x&&b.y>=a.y&&b.x+b.w<=a.x+a.w&&b.y+b.h<=a.y+a.h;
const bounds=r=>box(...r.bounds),solid=s=>box(s.position,s.size);
const feetBox=p=>box([p[0]-14,p[1]-64.1],[28,64]);
const markerBox=p=>box([p[0]-16,p[1]-24],[32,48]);
const support=(r,x,y,left=x-14,right=x+14)=>r.solids.some(s=>Math.abs(s.position[1]-y)<.2&&s.position[0]<=left&&s.position[0]+s.size[0]>=right);
function standing(r,p,code='UNSAFE_SPAWN'){
 if(!vec(p)||!contains(bounds(r),feetBox(p))||r.solids.some(s=>overlap(feetBox(p),solid(s)))||!support(r,...p))fail(code);
}
export function safeEntry(r,e){
 standing(r,e.position);
 if(![-1,1].includes(e.facing)||r.exits.some(x=>overlap(feetBox(e.position),markerBox(x.position)))||r.enemies.some(x=>Math.abs(e.position[0]-x.position[0])<90))fail('UNSAFE_SPAWN');
}
export function entities(c){
 const out=[...containerEntities(c),...semanticEntities(c)];
 const add=(r,id,type,position,properties)=>{const presentation=instancePresentation(c,id);out.push({instance_id:id,room_id:r.id,module_type:type,position,properties:{...properties,...(presentation?{presentation}:{})}});};
 for(const r of Object.values(c.rooms)){
  r.solids.forEach(s=>add(r,s.id,'PLATFORM',s.position,{size:s.size}));
  Object.entries(r.entrances).forEach(([key,e])=>add(r,e.id,'ENTRANCE',e.position,{endpoint_kind:'LANDING',entrance_key:key,facing:e.facing}));
  r.enemies.forEach(e=>add(r,e.id,'ENEMY',e.position,{patrol:e.patrol,...Object.fromEntries(['health','damage','speed'].filter(k=>e[k]!==undefined).map(k=>[k,e[k]]))}));
  r.objects.forEach(o=>add(r,o.id,({ability:'ABILITY_PICKUP',checkpoint:'CHECKPOINT',reward:'ONE_TIME_REWARD',ending:'COMPLETION_TARGET'})[o.kind],o.position,{value:o.value,label:o.label}));
  r.exits.forEach(e=>{
   const l=c.connections[e.connection_id];
   if(l?.gate_id)add(r,l.gate_id,'ABILITY_GATE',e.position,{requires:l.ability,connection_id:e.connection_id,endpoint_id:e.id,label:e.label,geometry:l.geometry});
   else add(r,e.id,'ENTRANCE',e.position,{endpoint_kind:'TRIGGER',connection_id:e.connection_id,label:e.label});
  });
 }
 for(const [key,l]of Object.entries(c.connections))out.push({instance_id:key,room_id:l.source.room_id,module_type:'CONNECTION',position:null,properties:l});
 return out.sort((a,b)=>a.instance_id.localeCompare(b.instance_id));
}
export function creatorFacts(c,currentRoom){
 if(!c.rooms[currentRoom])fail('UNKNOWN_ROOM');
 const all=entities(c).filter(m=>m.module_type!=='CONTAINER');
 return {definition_source:'CREATOR_PROJECT_NOT_PLAYER_SAVE',current_room:currentRoom,current_room_source:'CREATOR_SCOPE_NOT_ACTIVE_PLAYER_STATE',
  rooms:Object.values(c.rooms).map(r=>({room_id:r.id,scene_ref:r.scene,bounds:r.bounds,camera_view:r.camera_view,
   entrances:all.filter(x=>x.room_id===r.id&&['ENTRANCE','ABILITY_GATE'].includes(x.module_type)),
   safe_entries:r.entrances,modules:all.filter(x=>x.room_id===r.id&&x.module_type!=='CONNECTION'),hazards:[],
   completion_target:all.filter(x=>x.room_id===r.id&&x.module_type==='COMPLETION_TARGET')})),
  supported_abilities:c.abilities,ability_ownership:{owner:'WorldState',current_value:'NOT_READ'},
  checkpoint_state_model:{owner:'WorldState',fields:['room_id','entrance_id'],initial:c.start},
  connection_graph:c.connections,map_discovery_model:{owner:'MetSys SaveData',states:['UNDISCOVERED','DISCOVERED','EXPLORED'],creator_cells:Object.values(c.rooms).map(r=>r.cell)},
  persistent_world_fields:['abilities','opened_gates','claimed_rewards','checkpoint','chapter_completed'],
  save:{format:'KOKORA-MV1',version:1,content_version:c.version,owner:'Runtime Save coordinator',player_data_read:false}};
}
function pickupAccessible(c,rid,o,owned){
 // Bounded local dependency check for adopted gate geometry; not a general route solver.
 for(const l of Object.values(c.connections)){
  if(l.source.room_id!==rid||l.ability!==o.value||o.value!=='DOUBLE_JUMP'||owned.has(o.value))continue;
  const platform=c.rooms[rid].solids.find(s=>s.id===l.geometry?.platform_id);
  if(platform&&Math.abs(o.position[1]+38-platform.position[1])<.2&&o.position[0]>=platform.position[0]&&o.position[0]<=platform.position[0]+platform.size[0])return false;
 }
 return true;
}
function graphReach(c,abilityLimit=null){
 const reached=new Set([c.start.room_id]),owned=new Set();let changed=true;
 while(changed){changed=false;
  for(const rid of reached)for(const o of c.rooms[rid].objects)if(o.kind==='ability'&&o.value!==abilityLimit&&!owned.has(o.value)&&pickupAccessible(c,rid,o,owned)){owned.add(o.value);changed=true;}
  for(const l of Object.values(c.connections))if(reached.has(l.source.room_id)&&(!l.ability||owned.has(l.ability))&&!reached.has(l.target.room_id)){reached.add(l.target.room_id);changed=true;}
 }
 return reached;
}
function gateGeometry(c,l){
 const r=c.rooms[l.source.room_id],g=l.geometry;
 keys(g,['kind','platform_id','floor_id'],'GATE_SPATIAL_INVALID');
 const s=r.solids.find(s=>s.id===g.platform_id),exit=r.exits.find(e=>e.id===l.source.entrance_id);
 if(!s||!exit)fail('GATE_SPATIAL_INVALID');
 if(l.ability==='DOUBLE_JUMP'){
  if(g.kind!=='HIGH_LEDGE')fail('GATE_SPATIAL_INVALID');
  const floor=r.solids.find(x=>x.id===g.floor_id),{single_jump_height:single}=jumpHeightLimits();
  if(!floor||floor.position[1]-s.position[1]<=single||floor.position[1]-s.position[1]>single*2||!support(r,exit.position[0],exit.position[1]+38))fail('GATE_SPATIAL_INVALID');
 }else{
  if(g.kind!=='LOW_CLEARANCE')fail('GATE_SPATIAL_INVALID');
  const floor=r.solids.find(x=>x.id===g.floor_id),gap=floor?floor.position[1]-s.position[1]-s.size[1]:0;
  const approach=Object.values(r.entrances).some(e=>e.position[0]<s.position[0]-14&&Math.abs(e.position[1]-(floor?.position[1]||0))<.2);
  if(!floor||gap<profile.spatial.slide_height||gap>=profile.spatial.standing_size[1]||s.size[0]<profile.spatial.standing_size[0]||exit.position[0]<=s.position[0]+s.size[0]+14||!approach||floor.position[0]>s.position[0]||floor.position[0]+floor.size[0]<s.position[0]+s.size[0]||Math.abs(exit.position[1]+36-floor.position[1])>.2)fail('GATE_SPATIAL_INVALID');
 }
}
export function validate(c){
 keys(c,['version','toolkit_id','start','abilities','gates','rewards','ending_reward','rooms','connections','adapter_schema','main_route','creator']);
 if(c.adapter_schema!==1||!object(c.rooms)||!Object.keys(c.rooms).length||!object(c.connections))fail('PROFILE_INVALID');
 keys(c.creator,['project_id','profile_id','revision','receipts','world_layout','semantic','containers'],'PROJECT_IDENTITY_MISMATCH');
 if(!id(c.creator.project_id)||c.creator.profile_id!==profile.profile_id||!Number.isInteger(c.creator.revision)||c.creator.revision<0||!object(c.creator.receipts))fail('PROJECT_IDENTITY_MISMATCH');
 if(!same(c.abilities,profile.abilities))fail('UNKNOWN_ABILITY');
 if(c.creator.world_layout!==undefined){const w=c.creator.world_layout,records=containerRecords(c);if(!object(w)||Object.keys(w).length!==Object.keys(records).length||Object.entries(w).some(([rid,p])=>!records[rid]||!vec(p)))fail('WORLD_LAYOUT_INVALID');}
 validateContainers(c);
 validateSemantic(c,entities(c));
 const seen=new Set(),mark=x=>{if(!id(x))fail('INVALID_STABLE_ID');if(seen.has(x))fail('DUPLICATE_STABLE_ID',x);seen.add(x);};
 for(const m of semanticEntities(c))mark(m.instance_id);
 for(const r of Object.values(containerRecords(c)))if(!r.isPlayable)mark(r.id);
 const scenes=new Set(),cells=new Set();
 for(const [rid,r]of Object.entries(c.rooms)){
  keys(r,['id','name','scene','bounds','camera_view','cell','entrances','checkpoints','solids','exits','objects','enemies']);
  if(rid!==r.id)fail('UNKNOWN_ROOM');mark(rid);if(typeof r.name!=='string'||!r.name.trim()||r.name.length>80)fail('CONTAINER_NAME_INVALID');
  if(typeof r.scene!=='string'||!/^res:\/\/rooms\/[a-zA-Z0-9_-]+\.tscn$/.test(r.scene)||scenes.has(r.scene))fail('ROOM_RESOURCE_INVALID');scenes.add(r.scene);
  if(!Array.isArray(r.bounds)||!vec(r.bounds[0])||!vec(r.bounds[1])||r.bounds[1].some(v=>v<=0)||!vec(r.camera_view)||!same(r.camera_view,[1280,720])||!Array.isArray(r.cell)||r.cell.length!==3||!r.cell.every(Number.isInteger)||cells.has(r.cell.join(',')))fail('ROOM_SPATIAL_INVALID');cells.add(r.cell.join(','));
  for(const s of r.solids){keys(s,['id','position','size']);mark(s.id);if(!vec(s.size)||s.size.some(v=>v<8||v>4096)||!vec(s.position)||!contains(bounds(r),solid(s)))fail('PLATFORM_DIMENSIONS_INVALID');}
  for(const [key,e]of Object.entries(r.entrances)){keys(e,['id','position','facing']);if(!id(key))fail('INVALID_ENTRANCE');mark(e.id);safeEntry(r,e);}
  for(const e of r.enemies){keys(e,['id','position','patrol','health','damage','speed']);mark(e.id);if(!validEnemyParameters(e))fail('ENEMY_PARAMETER_INVALID');
   if(!vec(e.position)||!vec(e.patrol)||e.patrol[0]>e.position[0]||e.patrol[1]<e.position[0]||e.patrol[1]-e.patrol[0]<20||!contains(bounds(r),feetBox(e.position))||!support(r,...e.position,e.patrol[0]-16,e.patrol[1]+16)||r.solids.some(s=>overlap(feetBox(e.position),solid(s))))fail('ENEMY_SUPPORT_INVALID');}
  for(const o of r.objects){keys(o,['id','kind','value','position','label']);mark(o.id);
   if(!['ability','checkpoint','reward','ending'].includes(o.kind)||!vec(o.position)||!contains(bounds(r),markerBox(o.position)))fail('MODULE_OUTSIDE_ROOM');
   if(o.kind==='ability'&&!profile.abilities.includes(o.value))fail('UNKNOWN_ABILITY');
   if(['reward','ending'].includes(o.kind)&&!c.rewards.includes(o.value))fail('UNKNOWN_REWARD');
   if(!['ending','ability'].includes(o.kind))standing(r,[o.position[0],o.position[1]+38],'PICKUP_OR_CHECKPOINT_UNSAFE');if(o.kind==='ability'&&r.solids.some(s=>overlap(markerBox(o.position),solid(s))))fail('PICKUP_OR_CHECKPOINT_UNSAFE');
   if(o.kind==='checkpoint'&&(!r.checkpoints.includes(o.value)||!r.entrances[o.value]||!same(r.entrances[o.value].position,[o.position[0],o.position[1]+38])))fail('CHECKPOINT_INVALID');
  }
  for(const e of r.exits){keys(e,['id','position','label','connection_id']);mark(e.id);if(!vec(e.position)||!contains(bounds(r),markerBox(e.position)))fail('MODULE_OUTSIDE_ROOM');if(!c.connections[e.connection_id])fail('CONNECTION_TARGET_INVALID');}
  for(const key of r.checkpoints)if(!r.entrances[key]||!r.objects.some(o=>o.kind==='checkpoint'&&o.value===key))fail('CHECKPOINT_INVALID');
 }
 if(!c.rooms[c.start?.room_id]?.checkpoints.includes(c.start?.entrance_id))fail('START_INVALID');
 const usedExits=new Set();
 for(const [key,l]of Object.entries(c.connections)){
  mark(key);keys(l,['source','target','ability','gate_id','direction','mode','transition_guard','pair_id','geometry']);
  keys(l.source,['room_id','entrance_id']);keys(l.target,['room_id','entrance_id']);
  const a=c.rooms[l.source.room_id],b=c.rooms[l.target.room_id];if(!a||!b)fail('UNKNOWN_ROOM');
  const exit=a.exits.find(e=>e.id===l.source.entrance_id),entry=b.entrances[l.target.entrance_id];
  if(!exit||!entry||exit.connection_id!==key||usedExits.has(exit.id))fail('CONNECTION_TARGET_INVALID');usedExits.add(exit.id);
  safeEntry(b,entry);
  const dx=b.cell[0]-a.cell[0],dy=b.cell[1]-a.cell[1],direction=dx===1&&dy===0?'RIGHT':dx===-1&&dy===0?'LEFT':dx===0&&dy===1?'DOWN':dx===0&&dy===-1?'UP':null;
  if(!direction||a.cell[2]!==b.cell[2]||l.direction!==direction||l.transition_guard!=='ARM_AFTER_LEAVE_AND_COOLDOWN')fail('CONNECTION_GUARD_INVALID');
  if(!['ONE_WAY','BIDIRECTIONAL'].includes(l.mode))fail('CONNECTION_MODE_INVALID');
  if(l.mode==='BIDIRECTIONAL'){
   const other=c.connections[l.pair_id];if(!other||other.mode!=='BIDIRECTIONAL'||other.pair_id!==key||other.source.room_id!==b.id||other.target.room_id!==a.id)fail('CONNECTION_PAIR_INVALID');
  }else if(l.pair_id)fail('CONNECTION_PAIR_INVALID');
  if(l.ability){if(!profile.abilities.includes(l.ability)||c.gates[l.gate_id]!==l.ability)fail('UNKNOWN_ABILITY');mark(l.gate_id);gateGeometry(c,l);}
  else if(l.gate_id||l.geometry)fail('GATE_SPATIAL_INVALID');
 }
 for(const ability of new Set(Object.values(c.connections).map(l=>l.ability).filter(Boolean))){
  const reach=graphReach(c,ability);
  if(![...reach].some(rid=>c.rooms[rid].objects.some(o=>o.kind==='ability'&&o.value===ability&&pickupAccessible(c,rid,o,new Set()))))fail('ABILITY_SELF_LOCK');
 }
 const reach=graphReach(c);
 if(!Array.isArray(c.main_route)||!c.main_route.length||c.main_route.some(rid=>!c.rooms[rid]||!reach.has(rid)))fail('MAIN_ROUTE_BROKEN');
 return c;
}
function validateModule(m){
 keys(m,['instance_id','room_id','module_type','position','properties']);
 if(!id(m.instance_id)||!id(m.room_id))fail('INVALID_STABLE_ID');
 if(!profile.supported_modules.includes(m.module_type)&&m.module_type!=='DECORATION')fail('UNSUPPORTED_MODULE_TYPE');
 if(!vec(m.position))fail('MODULE_OUTSIDE_ROOM');
 keys(m.properties,[...(modulePropertyKeys[m.module_type]||['size','scale','flip','opacity','layer']),'presentation'],'STATE_MUTATION_FORBIDDEN');
}
function locate(c,roomId,objectId){
 const r=c.rooms[roomId];if(!r)fail('UNKNOWN_ROOM');
 const m=entities(c).find(x=>x.room_id===roomId&&x.instance_id===objectId);if(!m)fail('UNKNOWN_OBJECT');return {r,m};
}
function remove(c,m){
 const r=c.rooms[m.room_id];
 if(c.creator.semantic)delete c.creator.semantic.instances[m.instance_id];
 if(m.module_type==='DECORATION'){delete c.creator.semantic.decorations[m.instance_id];return;}
 if(m.module_type==='PLATFORM')r.solids=r.solids.filter(s=>s.id!==m.instance_id);
 else if(m.module_type==='ENEMY')r.enemies=r.enemies.filter(s=>s.id!==m.instance_id);
 else if(['CHECKPOINT','ABILITY_PICKUP','ONE_TIME_REWARD'].includes(m.module_type)){
  r.objects=r.objects.filter(s=>s.id!==m.instance_id);
  if(m.module_type==='CHECKPOINT')r.checkpoints=r.checkpoints.filter(s=>s!==m.properties.value);
 }else if(m.module_type==='ABILITY_GATE'){r.exits=r.exits.filter(s=>s.id!==m.properties.endpoint_id);delete c.gates[m.instance_id];}
 else if(m.module_type==='ENTRANCE'){
  if(m.properties.endpoint_kind==='LANDING')delete r.entrances[m.properties.entrance_key];
  else r.exits=r.exits.filter(s=>s.id!==m.instance_id);
 }else fail('UNSUPPORTED_MODULE_TYPE');
}
function put(c,m){
 const r=c.rooms[m.room_id],p=m.properties;
 if(p.presentation){c.creator.semantic??={definitions:{},instances:{},decorations:{},rooms:{}};c.creator.semantic.instances[m.instance_id]=structuredClone(p.presentation);}
 if(m.module_type==='DECORATION'){c.creator.semantic.decorations[m.instance_id]=structuredClone(m);return;}
 if(m.module_type==='PLATFORM')r.solids.push({id:m.instance_id,position:m.position,size:p.size});
 else if(m.module_type==='ENEMY')r.enemies.push({id:m.instance_id,position:m.position,patrol:p.patrol,...Object.fromEntries(['health','damage','speed'].filter(k=>p[k]!==undefined).map(k=>[k,p[k]]))});
 else if(['CHECKPOINT','ABILITY_PICKUP','ONE_TIME_REWARD'].includes(m.module_type)){
  const kind={CHECKPOINT:'checkpoint',ABILITY_PICKUP:'ability',ONE_TIME_REWARD:'reward'}[m.module_type];
  r.objects.push({id:m.instance_id,kind,value:p.value,position:m.position,label:p.label});
  if(kind==='checkpoint'){
   const e=r.entrances[p.value];if(!e)fail('CHECKPOINT_INVALID');
   e.position=[m.position[0],m.position[1]+38];r.checkpoints.push(p.value);
  }
 }else if(m.module_type==='ENTRANCE'){
  if(p.endpoint_kind==='LANDING'){
   if(r.entrances[p.entrance_key])fail('DUPLICATE_STABLE_ID');
   r.entrances[p.entrance_key]={id:m.instance_id,position:m.position,facing:p.facing};
  }else if(p.endpoint_kind==='TRIGGER')r.exits.push({id:m.instance_id,position:m.position,label:p.label,connection_id:p.connection_id});
  else fail('INVALID_ENTRANCE');
 }else if(m.module_type==='ABILITY_GATE'){
  const link=c.connections[p.connection_id];if(!link||link.source.entrance_id!==p.endpoint_id)fail('CONNECTION_TARGET_INVALID');
  link.ability=p.requires;link.gate_id=m.instance_id;link.geometry=p.geometry;c.gates[m.instance_id]=p.requires;
  r.exits.push({id:p.endpoint_id,position:m.position,label:p.label,connection_id:p.connection_id});
 }
}
export function applyOperations(current,operations,preserve=[],draftWarnings=null){
 if(!Array.isArray(operations)||!operations.length||operations.length>32)fail('UNSUPPORTED_OPERATION');
 if(!Array.isArray(preserve)||preserve.some(x=>!id(x)))fail('PRESERVE_INVALID');
 const c=structuredClone(current),old=entities(current);
 for(const stableId of preserve)if(!old.some(x=>x.instance_id===stableId))fail('PRESERVE_INVALID');
 for(const op of operations){
  if(['set_definition','remove_definition','set_room_visual','remove_room_visual'].includes(op.operation)){const allowed={set_definition:['definition'],remove_definition:[],set_room_visual:['properties'],remove_room_visual:[]};keys(op,['operation','room_id','object_id','reason','source',...allowed[op.operation]]);semanticOperation(c,op);continue;}
  if(containerOperations.includes(op.operation)){
   if(!c.creator.world_layout||op.room_id!==op.object_id||!id(op.object_id))fail('UNSUPPORTED_OPERATION');
   const allowed={create_container:['container','position'],rename_container:['name'],move_container:['position'],delete_container:[],set_container:['container']};keys(op,['operation','room_id','object_id','reason','source',...allowed[op.operation]]);
   if(op.operation==='create_container'){const r=op.container;keys(r,['id','name','scene','bounds','camera_view','cell','container']);if(r.id!==op.object_id||entities(c).some(m=>m.instance_id===r.id))fail('DUPLICATE_STABLE_ID');const meta=r.container;if(meta)initializeContainers(c);if(meta?.isPlayable!==false){const {container,...native}=structuredClone(r);c.rooms[r.id]={...native,entrances:{},checkpoints:[],solids:[],exits:[],objects:[],enemies:[]};}if(meta)c.creator.containers[r.id]=structuredClone(meta);else if(c.creator.containers)c.creator.containers[r.id]={id:r.id,displayName:r.name,parentId:'WORLD',type:'ROOM',isPlayable:true,mapMode:'PLAYABLE_MAP',allowsChildren:true};c.creator.world_layout[r.id]=op.position;}
   else {const r=containerRecords(c)[op.object_id];if(!r)fail('UNKNOWN_ROOM');if(op.operation==='rename_container'){if(c.rooms[r.id])c.rooms[r.id].name=op.name;if(c.creator.containers)c.creator.containers[r.id].displayName=op.name;}
    else if(op.operation==='move_container')c.creator.world_layout[r.id]=op.position;
    else if(op.operation==='set_container'){const next=op.container;if(next.id!==r.id||next.type!==r.type||next.isPlayable!==r.isPlayable||next.mapMode!==r.mapMode)fail('CONTAINER_IDENTITY_CHANGED');initializeContainers(c)[r.id]=structuredClone(next);if(c.rooms[r.id])c.rooms[r.id].name=next.displayName;}
    else {if(c.start.room_id===r.id||c.main_route.includes(r.id))fail('START_OR_ROUTE_REFERENCED');if(references(c,r.id).length||childContainers(c,r.id).length)fail('CONTAINER_REFERENCED');delete c.rooms[r.id];delete c.creator.world_layout[r.id];if(c.creator.containers)delete c.creator.containers[r.id];if(c.creator.semantic)delete c.creator.semantic.rooms[r.id];}}
   continue;
  }
  keys(op,['operation','room_id','object_id','module','position','properties','connection','reason','source']);
  if(!profile.supported_operations.includes(op.operation))fail('UNSUPPORTED_OPERATION');
  const common=['operation','room_id','object_id','reason','source'];
  const args=op.operation.endsWith('_connection')?op.operation==='remove_connection'?[]:['connection']:op.operation==='add_module'?['module']:op.operation==='move_module'?['position']:op.operation==='set_module_properties'?['properties']:[];
  keys(op,[...common,...args]);
  if(op.operation.endsWith('_connection')){
   if(!id(op.object_id))fail('INVALID_STABLE_ID');
   const existing=c.connections[op.object_id];
   if(op.operation==='add_connection'&&existing)fail('DUPLICATE_STABLE_ID');
   if(op.operation!=='add_connection'&&!existing)fail('UNKNOWN_OBJECT');
   if(op.operation==='remove_connection')delete c.connections[op.object_id];
   else c.connections[op.object_id]=structuredClone(op.connection);
   continue;
  }
  if(!c.rooms[op.room_id])fail('UNKNOWN_ROOM');
  if(op.operation==='add_module'){
   const m=structuredClone(op.module);validateModule(m);
   if(m.instance_id!==op.object_id||m.room_id!==op.room_id)fail('IDENTITY_MISMATCH');
   if(entities(c).some(e=>e.instance_id===m.instance_id)||Object.values(c.rooms).some(r=>r.exits.some(e=>e.id===m.instance_id)))fail('DUPLICATE_STABLE_ID');
   put(c,m);
  }else{
   const {m}=locate(c,op.room_id,op.object_id);validateModule(m);remove(c,m);
   if(op.operation==='remove_module')continue;
   if(op.operation==='move_module')m.position=op.position;
   else if(op.operation==='set_module_properties')m.properties={...m.properties,...op.properties};
   validateModule(m);put(c,m);
  }
 }
 try{validate(c);}catch(e){
  // Incomplete route design can be saved and refined. The engine writer never
  // supplies draftWarnings and therefore retains the strict final validator.
  if(!draftWarnings||!['MAIN_ROUTE_BROKEN','ABILITY_SELF_LOCK'].includes(e.code))throw e;
  draftWarnings.push({severity:'WARNING',code:e.code,applyRequiresValidation:true});
 }
 const after=entities(c);
 for(const stableId of preserve)if(!same(old.find(e=>e.instance_id===stableId),after.find(e=>e.instance_id===stableId)))fail('PRESERVE_VIOLATION');
 return c;
}
export function delta(before,after,selected=null){
 const a=entities(before),b=entities(after),ids=selected||[...new Set([...a,...b].map(m=>m.instance_id))],out=[];
 for(const id of ids){
  const old=a.find(m=>m.instance_id===id),next=b.find(m=>m.instance_id===id);
  if(same(old,next))continue;
  const m=next||old,base={room_id:m.room_id,object_id:id,reason:'Explicit creator Draft delta',source:'KOKORA_DRAFT'};
  const semantic=semanticDelta(old,next);if(semantic){out.push(...semantic);continue;}
  if(m.module_type==='CONTAINER'){out.push(...containerDelta(old,next));continue;}
  if(m.module_type==='CONNECTION'){out.push({...base,operation:!old?'add_connection':!next?'remove_connection':'update_connection',...(next?{connection:next.properties}:{})});continue;}
  if(!old)out.push({...base,operation:'add_module',module:next});
  else if(!next)out.push({...base,operation:'remove_module'});
  else{
   if(!same(old.position,next.position))out.push({...base,operation:'move_module',position:next.position});
   if(!same(old.properties,next.properties))out.push({...base,operation:'set_module_properties',properties:next.properties});
  }
 }
 return orderOperations(out);
}
// Native GUI batches can introduce references and their dependants in one Draft.
// Order dependencies before targets; validation still runs on the unchanged full contract.
export function orderOperations(operations){
 const rank=op=>op.operation==='set_definition'?5:op.operation==='remove_definition'?65:op.operation==='create_container'?0:op.operation==='delete_container'?70:op.operation==='add_connection'||op.operation==='update_connection'?10:op.operation==='add_module'&&op.module?.module_type==='ENTRANCE'&&op.module.properties.endpoint_kind==='LANDING'?20:op.operation==='add_module'?30:op.operation==='remove_module'?50:op.operation==='remove_connection'?60:40;
 return operations.map((op,i)=>({op,i})).sort((a,b)=>rank(a.op)-rank(b.op)||a.i-b.i).map(x=>x.op);
}
