// Project-owned reusable definitions and presentation. Gameplay stays in existing modules.
import {validEnemyParameters} from './enemy-parameters.mjs';
import {validPresentationRefs} from './asset-catalog.mjs';
import {same} from '../../platformer/model.mjs';
import {rewardVisualReason} from './enemy-placement.mjs';
export const semanticTypes=['DEFINITION','DECORATION','ROOM_VISUAL'];
const vec=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite);
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_:.-]{1,100}$/.test(v);
const reject=code=>{throw Object.assign(Error(code),{code});};
export function semanticEntities(c){const s=c.creator?.semantic;if(!s)return [];return [
 ...Object.values(s.definitions).map(d=>({instance_id:d.id,room_id:c.start.room_id,module_type:'DEFINITION',position:null,properties:d})),
 ...Object.values(s.decorations).map(m=>({...m,module_type:'DECORATION'})),
 ...Object.entries(s.rooms).map(([scope,properties])=>({instance_id:scope+':visual',room_id:scope==='WORLD'?c.start.room_id:scope,module_type:'ROOM_VISUAL',position:null,properties}))];}
export function instancePresentation(c,id){return c.creator?.semantic?.instances[id];}
export function validateSemantic(c,modules){const s=c.creator.semantic;if(!s)return;const keys=(x,allowed)=>{if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!allowed.includes(k)))reject('SEMANTIC_RECORD_INVALID');};
 keys(s,['definitions','instances','decorations','rooms']);for(const k of ['definitions','instances','decorations','rooms'])if(!s[k]||Array.isArray(s[k]))reject('SEMANTIC_RECORD_INVALID');
 for(const [key,d]of Object.entries(s.definitions)){keys(d,['id','name','capability','asset','defaults','presentationRefs']);if(d.id!==key||!id(key)||typeof d.name!=='string'||!d.name.trim()||d.name.length>80||!['ENEMY','PLATFORM','CHECKPOINT','ABILITY_PICKUP','ENTRANCE','ONE_TIME_REWARD','DECORATION'].includes(d.capability))reject('DEFINITION_INVALID');
  if(!validPresentationRefs(d.presentationRefs))reject('PRESENTATION_REFERENCE_INVALID');const a=d.asset;if(!validPresentationRefs(a.presentationRefs))reject('PRESENTATION_REFERENCE_INVALID');keys(a,['assetId','displayName','source','semanticType','tags','size','bbox','alpha','pivot','anchor','placementSurface','supportedTransforms','animationStates','style','provenance','license','recommendedCapability','ref','sha256','category','presentationRefs','displaySize','primaryDefinitionId']);
  if(!id(a.assetId)||!/^res:\/\/semantic-assets\/[a-f0-9]{64}\.png$/.test(a.ref)||!/^[a-f0-9]{64}$/.test(a.sha256)||!vec(a.size)||a.size.some(v=>v<=0||v>8192)||!vec(a.pivot))reject('ASSET_BINDING_INVALID');
  keys(d.defaults,({ENEMY:['patrol','health','damage','speed'],PLATFORM:['size'],CHECKPOINT:['label'],ABILITY_PICKUP:['value','label'],ENTRANCE:['label'],ONE_TIME_REWARD:['value','label'],DECORATION:['size','scale','flip','opacity','layer']})[d.capability]);
  if(a.displaySize!==undefined&&(!vec(a.displaySize)||a.displaySize.some(v=>v<=0||v>8192)))reject('ASSET_BINDING_INVALID');if(!Array.isArray(a.animationStates)||a.animationStates.length>64)reject('ANIMATION_INVALID');for(const clip of a.animationStates){keys(clip,['name','frames','fps','loop','size','pivot']);if(typeof clip.name!=='string'||!clip.name||clip.name.length>80||!Array.isArray(clip.frames)||!clip.frames.length||clip.frames.length>256||!Number.isFinite(clip.fps)||clip.fps<1||clip.fps>120||typeof clip.loop!=='boolean'||!vec(clip.size)||!vec(clip.pivot))reject('ANIMATION_INVALID');for(const frame of clip.frames){keys(frame,['ref','sha256']);if(!/^res:\/\/semantic-assets\/[a-f0-9]{64}\.png$/.test(frame.ref)||!/^[a-f0-9]{64}$/.test(frame.sha256))reject('ANIMATION_INVALID');}}
  if(d.capability==='DECORATION'&&(d.defaults.opacity!==undefined&&(!Number.isFinite(d.defaults.opacity)||d.defaults.opacity<0||d.defaults.opacity>1)||d.defaults.layer!==undefined&&(!Number.isInteger(d.defaults.layer)||Math.abs(d.defaults.layer)>20)))reject('DEFINITION_DEFAULT_INVALID');
  if(d.capability==='ENEMY'&&(!validEnemyParameters(d.defaults)||!vec(d.defaults.patrol)||d.defaults.patrol[0]>0||d.defaults.patrol[1]<0||d.defaults.patrol[1]-d.defaults.patrol[0]<20))reject('DEFINITION_DEFAULT_INVALID');
  if(d.capability==='PLATFORM'&&(!vec(d.defaults.size)||d.defaults.size.some(v=>v<8||v>4096)))reject('DEFINITION_DEFAULT_INVALID');
  if(d.capability==='ONE_TIME_REWARD'&&(!c.rewards.includes(d.defaults.value)||typeof d.defaults.label!=='string'))reject('DEFINITION_DEFAULT_INVALID');
  if(d.capability==='ABILITY_PICKUP'&&!c.abilities.includes(d.defaults.value))reject('DEFINITION_DEFAULT_INVALID');
 }
 for(const [key,p]of Object.entries(s.instances)){keys(p,['definitionId','name','adoptedDefaults','asset','scale','flip']);const d=s.definitions[p.definitionId],m=modules.find(m=>m.instance_id===key);if(!m||!d||m.module_type!==d.capability||typeof p.name!=='string'||!p.name.trim()||p.name.length>80||!vec(p.scale)||p.scale.some(v=>v<=0||v>10)||typeof p.flip!=='boolean'||!same(p.asset,d.asset)&&!Object.values(s.definitions).some(x=>same(x.asset,p.asset)))reject('INSTANCE_BINDING_INVALID');if(m.module_type!=='DECORATION'&&(!same(p.scale,[1,1])||p.flip))reject('VISUAL_TRANSFORM_UNSUPPORTED');}
 for(const [key,m]of Object.entries(s.decorations)){keys(m,['instance_id','room_id','module_type','position','properties']);keys(m.properties,['size','scale','flip','presentation','opacity','layer']);const r=c.rooms[m.room_id],p=m.properties;if(p.opacity!==undefined&&(!Number.isFinite(p.opacity)||p.opacity<0||p.opacity>1)||p.layer!==undefined&&(!Number.isInteger(p.layer)||Math.abs(p.layer)>20))reject('DECORATION_INVALID');if(key!==m.instance_id||!id(key)||m.module_type!=='DECORATION'||!r||!vec(m.position)||m.position.some((v,i)=>v<r.bounds[0][i]||v>r.bounds[0][i]+r.bounds[1][i])||!vec(p.size)||p.size.some(v=>v<=0||v>8192)||!vec(p.scale)||p.scale.some(v=>v<=0||v>10)||typeof p.flip!=='boolean'||!s.instances[key])reject('DECORATION_INVALID');}
 for(const m of modules){if(m.module_type==='ONE_TIME_REWARD'&&c.rooms[m.room_id]&&rewardVisualReason(c.rooms[m.room_id],m))reject('ITEM_VISUAL_COLLISION');}
 for(const [rid,v]of Object.entries(s.rooms)){keys(v,['cover','background','references']);if(!c.rooms[rid]&&!c.creator.containers?.[rid]&&rid!=='WORLD')reject('UNKNOWN_ROOM');for(const a of [v.cover,v.background,...(v.references||[])].filter(Boolean)){if(!/^res:\/\/semantic-assets\/[a-f0-9]{64}\.png$/.test(a.ref)||!id(a.assetId)||!/^[a-f0-9]{64}$/.test(a.sha256))reject('ASSET_BINDING_INVALID');}}
}
export function semanticOperation(c,op){c.creator.semantic??={definitions:{},instances:{},decorations:{},rooms:{}};const s=c.creator.semantic;
 if(op.operation==='set_definition'){if(op.object_id!==op.definition?.id)reject('IDENTITY_MISMATCH');s.definitions[op.object_id]=structuredClone(op.definition);return true;}
 if(op.operation==='remove_definition'){if(Object.values(s.instances).some(p=>p.definitionId===op.object_id))reject('DEFINITION_REFERENCED');delete s.definitions[op.object_id];return true;}
 if(op.operation==='set_room_visual'){const scope=op.object_id==='WORLD:visual'?'WORLD':op.room_id;if(!c.rooms[op.room_id]&&!c.creator.containers?.[op.room_id]||op.object_id!==scope+':visual')reject('IDENTITY_MISMATCH');s.rooms[scope]=structuredClone(op.properties);return true;}
 if(op.operation==='remove_room_visual'){delete s.rooms[op.object_id==='WORLD:visual'?'WORLD':op.room_id];return true;}
 return false;
}
export function semanticDelta(old,next){const m=next||old,base={room_id:m.room_id,object_id:m.instance_id};if(m.module_type==='DEFINITION')return [{...base,operation:next?'set_definition':'remove_definition',...(next?{definition:next.properties}:{})}];if(m.module_type==='ROOM_VISUAL')return [{...base,operation:next?'set_room_visual':'remove_room_visual',...(next?{properties:next.properties}:{})}];return null;}

// Selected placement carries only its mandatory new reusable object / landing / link.
// Existing unrelated reusable defaults and user scene changes are never swept in.
export function placementApplyIds(d,selected){if(!selected)return null;const ids=new Set(selected),current=d.definition,applied=d.appliedDefinition;
 for(const id of selected){const m=d.modules.find(m=>m.instance_id===id);if(!m)continue;const definitionId=m.properties.presentation?.definitionId;if(definitionId&&!applied.creator.semantic?.definitions[definitionId])ids.add(definitionId);
  if(m.module_type==='CHECKPOINT'&&!applied.rooms[m.room_id]?.entrances[m.properties.value]){const landing=d.modules.find(x=>x.room_id===m.room_id&&x.module_type==='ENTRANCE'&&x.properties.endpoint_kind==='LANDING'&&x.properties.entrance_key===m.properties.value);if(landing)ids.add(landing.instance_id);}
  const link=m.properties.connection_id;if(link&&!applied.connections[link]&&current.connections[link])ids.add(link);
 }
 return [...ids];}
