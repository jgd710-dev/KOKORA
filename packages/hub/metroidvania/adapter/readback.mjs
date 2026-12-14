import {containerRecord}from '../canvas/container-scope.mjs';
// Match the locked Godot Vector2 representation, not an arbitrary epsilon.
// Creator coordinates and all non-vector identities remain unchanged.
import {entities,digest} from './contract.mjs';
import {same} from '../../platformer/model.mjs';

// Only World layout Vector2 values may use the locked native JSON representation.
// Every other field, including local gameplay geometry and references, stays exact.
export function worldLayoutReadbackMatches(expected,actual,serialized) {
  const world=expected?.creator?.world_layout,native=serialized?.creator?.world_layout;
  if(!world||!native||!same(Object.keys(world).sort(),Object.keys(native).sort()))return false;
  const value=structuredClone(expected);
  for(const [id,p]of Object.entries(world)){
    const q=native[id];
    if(!Array.isArray(p)||!Array.isArray(q)||p.length!==2||q.length!==2||
      !p.every(Number.isFinite)||!q.every(Number.isFinite))return false;
    value.creator.world_layout[id]=q;
  }
  return same(value,actual);
}
export function confirmedWorldDraft(d,intended,native) {
  const next=structuredClone(d);
  for(const [id,p]of Object.entries(intended.creator.world_layout||{})){
    const q=native.creator.world_layout?.[id];if(!q)continue;
    if(same(next.definition.creator.world_layout?.[id],p))next.definition.creator.world_layout[id]=structuredClone(q);
    const m=next.modules.find(m=>m.module_type==='CONTAINER'&&m.instance_id===id);
    if(m&&same(m.position,p))m.position=structuredClone(q);
  }
  return next;
}

export function nativeVectorMatches(actual, expected) {
  return Array.isArray(actual) && Array.isArray(expected) && actual.length===2 && expected.length===2 &&
    actual.every((v,i)=>Number.isFinite(v) && Number.isFinite(expected[i]) &&
      Number.isFinite(Math.fround(expected[i])) && Math.fround(v)===Math.fround(expected[i]));
}
export function nativePlatformOrigin(position,size) {
  // room.gd stores position + size/2 in a float32 Vector2; engine.gd reads
  // that center minus half the native shape size. Mirror those operations.
  return position.map((v,i)=>Math.fround(Math.fround(v)+Math.fround(size[i])/2)-Math.fround(size[i])/2);
}
export function appliedReadbackMatches(d,n) {
  if(digest(n.modules)===digest(d.applied))return true;
  // Only a later-confirmed, exact serialized source snapshot can retain the
  // original Creator intent numbers alongside Godot's serialized representation.
  const c=d.lastConfirmedApplied;
  return !!c&&c.fact==='UNKNOWN_RESULT_LATER_CONFIRMED_AS_APPLIED'&&
    c.projectId===d.projectId&&c.canvasId===d.canvasId&&c.creatorRevision===n.revision&&
    c.sourceFingerprint===d.baseFingerprint&&c.sourceFingerprint===n.fingerprint&&
    c.contentHash===n.content_hash&&c.mapHash===n.map_hash&&
    c.nativeDefinitionHash===digest(n.definition)&&c.nativeEntitiesHash===digest(n.modules)&&
    c.appliedEntitiesHash===digest(d.applied)&&c.appliedDefinitionHash===digest(d.appliedDefinition);
}
export function readbackObservations(n) {
  const c=n.definition,out=[],all=entities(c);
  function observation(id,facet,owner,checks) {
    const mismatches=checks.filter(x=>!x.pass).map(({field,expected,actual})=>({field,expected,actual,
      owner,blocking_reason:facet}));
    out.push({id,facet,pass:mismatches.length===0,...(mismatches.length?{mismatches}:{})});
  }
  const check=(field,expected,actual,pass=same(actual,expected))=>({field,expected,actual:actual??null,pass});
  for(const r of n.rooms) {
    observation(r.room_id,'NATIVE_ROOM_HELPER_CAMERA_SIZE',r.room_id,[
      check('helper_size',c.rooms[r.room_id].bounds[1],r.helper_size),
      check('camera_view',c.rooms[r.room_id].camera_view,n.camera_view)]);
    const expected=all.filter(m=>m.room_id===r.room_id&&!['CONNECTION','CONTAINER','DEFINITION','ROOM_VISUAL'].includes(m.module_type));
    observation(r.room_id,'NATIVE_OBJECT_COUNT_AND_ID_UNIQUENESS',r.room_id,[
      check('native_object_count',expected.length,r.native.length),
      check('unique_object_count',r.native.length,new Set(r.native.map(f=>f.id)).size)]);
  }
  for(const m of all) {
    const room=n.rooms.find(r=>r.room_id===m.room_id),owner=m.room_id+'/'+m.instance_id;
    if(m.module_type==='DEFINITION'){observation(m.instance_id,'NATIVE_DEFINITION_REFERENCE',owner,[check('definition',m.properties,c.creator.semantic.definitions[m.instance_id])]);continue;}
    if(m.module_type==='ROOM_VISUAL'){observation(m.instance_id,'NATIVE_ROOM_VISUAL_REFERENCE',owner,[check('visual',m.properties,c.creator.semantic.rooms[m.instance_id==='WORLD:visual'?'WORLD':m.room_id])]);continue;}
    if(m.module_type==='CONTAINER'){const record=containerRecord(c,m.instance_id);observation(m.instance_id,record.isPlayable?'NATIVE_CONTAINER_IDENTITY':'NATIVE_INDEX_CONTAINER_METADATA',owner,record.isPlayable?[check('root_identity',m.instance_id,room?.root_identity),check('scene_ref',m.properties.scene,room?.scene_ref),check('resource_uid_present',true,!!room?.resource_uid&&room.resource_uid!=='uid://<invalid>')]:[check('no_physical_room',true,!room&&!c.rooms[m.instance_id]),check('map_mode','INDEX_MAP',record.mapMode)]);continue;}
    if(m.module_type==='CONNECTION') {
      observation(m.instance_id,'NATIVE_MAP_ADJACENCY',owner,[
        check('target_room',m.properties.target.room_id,room?.native_neighbors,
          !!room?.native_neighbors.includes(m.properties.target.room_id))]);continue;
    }
    const f=room?.native.find(x=>m.module_type==='ABILITY_GATE'?x.gate_id===m.instance_id:x.id===m.instance_id);
    const expectedPosition=m.module_type==='PLATFORM'?nativePlatformOrigin(m.position,m.properties.size):m.position;
    const checks=[check('object_present',true,!!f),check('position',m.position,f?.position,nativeVectorMatches(f?.position,expectedPosition))];
    if(m.module_type==='PLATFORM')checks.push(check('size',m.properties.size,f?.size,nativeVectorMatches(f?.size,m.properties.size)),check('node_class','StaticBody2D',f?.node_class));
    if(m.module_type==='ENEMY')checks.push(check('patrol',m.properties.patrol,f?.patrol),check('node_class','CharacterBody2D',f?.node_class));
    if(m.module_type==='DECORATION')checks.push(check('node_class','Node2D',f?.node_class),check('collision_nodes',0,f?.collision_nodes));
    if(m.module_type==='ENEMY')for(const k of ['health','damage','speed'])if(m.properties[k]!==undefined)checks.push(check(k,m.properties[k],f?.[k],Math.fround(m.properties[k])===Math.fround(f?.[k])));
    if(m.properties.presentation){const p=m.properties.presentation,v=f?.semantic_visuals?.[0];checks.push(check('definition_id',p.definitionId,c.creator.semantic.instances[m.instance_id]?.definitionId),check('asset_id',p.asset.assetId,v?.assetId),check('asset_sha256',p.asset.sha256,v?.sha256),check('one_visual',1,f?.semantic_visuals?.length));if(p.asset.animationStates?.length)checks.push(check('animation_clips',p.asset.animationStates.map(c=>({name:c.name,frames:c.frames.length,fps:c.fps,loop:c.loop})).sort((a,b)=>a.name.localeCompare(b.name)),v?.clips?.sort((a,b)=>a.name.localeCompare(b.name))));if(m.module_type==='DECORATION')checks.push(check('opacity',m.properties.opacity??1,v?.opacity,Math.fround(m.properties.opacity??1)===Math.fround(v?.opacity)),check('layer',m.properties.layer??1,v?.layer),check('visual_size',m.properties.size.map((n,i)=>n*m.properties.scale[i]),v?.size,nativeVectorMatches(v?.size,m.properties.size.map((n,i)=>n*m.properties.scale[i]))),check('flip',m.properties.flip,v?.flip));}
    if(['CHECKPOINT','ABILITY_PICKUP','ONE_TIME_REWARD','COMPLETION_TARGET'].includes(m.module_type))
      checks.push(check('value',m.properties.value,f?.value),check('body_signal_connections',1,f?.body_signal_connections));
    if(m.module_type==='ENTRANCE'&&m.properties.endpoint_kind==='LANDING')
      checks.push(check('entrance_key',m.properties.entrance_key,f?.entrance_key),check('facing',m.properties.facing,f?.facing));
    if(m.module_type==='ABILITY_GATE'||m.module_type==='ENTRANCE'&&m.properties.endpoint_kind==='TRIGGER')
      checks.push(check('connection_id',m.properties.connection_id,f?.connection_id),check('body_signal_connections',1,f?.body_signal_connections));
    observation(m.instance_id,'NATIVE_ID_POSITION_SHAPE_RUNTIME_BINDING',owner,checks);
  }
  for(const r of n.rooms)for(const e of r.safe_entries)
    observation(e.entrance_id,'NATIVE_STANDING_CLEARANCE_SUPPORT',r.room_id+'/'+e.entrance_id,
      ['clearance','support','registry_safe'].map(k=>check(k,true,e[k])));
  for(const d of Object.values(c.creator?.semantic?.definitions||{})){const f=n.asset_resources?.[d.asset.assetId];observation(d.asset.assetId,'NATIVE_ASSET_FILE_HASH',d.id,[check('present',true,f?.present),check('sha256',d.asset.sha256,f?.sha256)]);}
  for(const d of Object.values(c.creator?.semantic?.definitions||{}))for(const clip of d.asset.animationStates||[])for(const frame of clip.frames){const f=n.asset_resources?.[frame.sha256];observation(frame.sha256,'NATIVE_ANIMATION_FRAME_HASH',d.id,[check('present',true,f?.present),check('sha256',frame.sha256,f?.sha256)]);}
  for(const [rid,v]of Object.entries(c.creator?.semantic?.rooms||{}))for(const a of [v.cover,v.background,...(v.references||[])].filter(Boolean)){const f=n.asset_resources?.[a.assetId];observation(a.assetId,'NATIVE_SCOPE_VISUAL_FILE_HASH',rid,[check('present',true,f?.present),check('sha256',a.sha256,f?.sha256)]);}
  return out;
}
