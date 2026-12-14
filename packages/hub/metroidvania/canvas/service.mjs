import {isVisualLayer}from './visual-edit.mjs';
import {containerRecords,containerRecord,childContainers,scopePath}from './container-scope.mjs';
import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import {createMetroidvania,readProject} from '../adapter/service.mjs';
import {profile} from '../adapter/contract.mjs';
import {atomicJson,readJson} from '../../../settings/ownership.mjs';
import {layers,navigator} from './model.mjs';
import {isBasic} from '../basic/identity.mjs';
import {applyOperations} from '../adapter/contract.mjs';
import {workspaceState} from '../../../../apps/web/src/ui/creator-workspace.mjs';
import {enemyPlacementReason} from './enemy-placement.mjs';
import {assetPool,assetFile,importImage,boundAsset,animationFrameFile} from './asset-pool.mjs';
import {roomPreviews,refreshRoomPreviews,previewFile} from './room-thumbnail.mjs';
import {importAssets,setAssetType} from './asset-import.mjs';
import {importedTypes,useCategory,validPresentationRefs,presentationCandidate} from './asset-catalog.mjs';
export const toolkit=profile.profile_id+'@'+profile.version;
export const supported=p=>isBasic(p)||p?.enabledToolkits?.includes(toolkit);
export function createCanvasFamily({bindings,adapter=createMetroidvania()}={}){
 const progress=new Map();
 const project=id=>{const p=bindings.get(id);if(!supported(p)||(p.status||'ACTIVE')!=='ACTIVE')throw Error('不是已登记的银河恶魔城工程');return p;};
 const viewfile=p=>path.join(p.rootPath,'.kokora/metroidvania-view.json');
 function enrich(p,value){const d=value.draft;const old=fs.existsSync(viewfile(p))?readJson(viewfile(p)):null;const room=d.definition.rooms[old?.roomId]?old.roomId:d.definition.start.room_id;
  const view=old||{roomId:room,scope:d.definition.creator.world_layout?'WORLD':'ROOM',world:{},layers:{...layers},rooms:{}};
  const current=view.scopeId&&(view.scopeId==='WORLD'||containerRecords(d.definition)[view.scopeId])?view.scopeId:d.definition.creator.world_layout&&view.scope==='WORLD'?'WORLD':room;
  return {...value,project:p,currentRoom:room,currentContainer:current,currentScope:current==='WORLD'?'WORLD':containerRecord(d.definition,current).mapMode==='INDEX_MAP'?'INDEX_MAP':'ROOM',containers:Object.values(containerRecords(d.definition)).map(r=>({...r,viewState:view.scopes?.[r.id]||view.rooms?.[r.id]||{}})),scopePath:scopePath(d.definition,current),rooms:navigator(d.definition),view,assets:readJson(path.join(p.rootPath,'visual-assets.json')),assetPool:assetPool(p).map(({file,...a})=>a),roomPreviews:roomPreviews(p),profile,applyProgress:progress.get(p.projectId)||null};}
 async function previews(p,value,options){try{await refreshRoomPreviews(p,value.draft,options);return enrich(p,value);}catch{return {...enrich(p,value),previewWarning:'场景预览暂未更新；保留上次已应用预览。游戏与草稿状态未改变。'};}}
 return {
  async activate(id){const p=project(id);return enrich(p,await adapter.activate(p));},
  state(id){const p=project(id);return enrich(p,adapter.state(p));},
  save(id,body){const p=project(id);for(const op of body.operations||[])if(op.operation==='set_definition'){const a=op.definition.asset,actual=boundAsset(p,a.assetId);if(a.sha256!==actual.sha256||a.ref!==actual.ref)throw Error('ASSET_SOURCE_CHANGED');}return enrich(p,adapter.save(p,body));},
  async importAsset(id,body){const p=project(id);await importImage(p,body);return enrich(p,adapter.state(p));},
  async importAssets(id,body){const p=project(id),added=await importAssets(p,body);return {...enrich(p,adapter.state(p)),lastImported:added.map(a=>a.assetId)};},
  async assetType(id,body){const p=project(id),d=adapter.state(p).draft,pool=assetPool(p);if(body.revision!==d.revision)throw Error('STALE_STATE');if(!validPresentationRefs(body.presentationRefs)||Object.entries(body.presentationRefs||{}).some(([slot,id])=>!pool.some(a=>a.assetId===id&&presentationCandidate(slot,a))))throw Error('请选择与引用槽匹配的素材');if(!importedTypes.some(([k])=>k===body.type))throw Error('素材类型不可用');const old=pool.find(a=>a.assetId===body.assetId),canPlace=['ENEMY','PLATFORM','CHECKPOINT','ABILITY_PICKUP','ONE_TIME_REWARD','ENTRANCE','DECORATION','BACKGROUND','FAR','MIDGROUND','FOREGROUND'].includes(body.type),primaryDefinitionId=canPlace?(old?.semanticType===body.type&&old.primaryDefinitionId&&!d.definition.creator.semantic?.definitions[old.primaryDefinitionId]&&old.primaryDefinitionId||'definition:'+crypto.randomUUID().replaceAll('-','')):null;await setAssetType(p,{...body,category:useCategory[body.type],primaryDefinitionId});return enrich(p,adapter.state(p));},
  defineAsset(id,body){const p=project(id),d=adapter.state(p).draft;if(d.revision!==body.revision)throw Error('STALE_STATE');const asset=boundAsset(p,body.assetId),capability=body.capability,defaults=({ENEMY:{patrol:[-32,32],health:20,damage:10,speed:30},PLATFORM:{size:[128,20]},CHECKPOINT:{label:body.name},ABILITY_PICKUP:{value:'DOUBLE_JUMP',label:body.name},ENTRANCE:{label:body.name},ONE_TIME_REWARD:{value:d.definition.rewards[0],label:body.name},DECORATION:{size:asset.displaySize||asset.size,scale:[1,1],flip:false}})[capability];if(!defaults)throw Error('CAPABILITY_UNSUPPORTED');const refs=body.presentationRefs??asset.presentationRefs;if(!validPresentationRefs(refs)||Object.values(refs||{}).some(id=>!assetPool(p).some(a=>a.assetId===id)))throw Error('外观引用素材未登记');const definition={id:body.definitionId,name:body.name,capability,asset,...(refs?{presentationRefs:structuredClone(refs)}:{}),defaults:body.defaults??defaults};return enrich(p,adapter.save(p,{revision:body.revision,operations:[{operation:'set_definition',object_id:definition.id,room_id:d.definition.start.room_id,definition}]}));},
  roomVisual(id,body){const p=project(id),d=adapter.state(p).draft,scope=body.roomId;if(!(d.definition.rooms[scope]||d.definition.creator.containers?.[scope]||scope==='WORLD'&&body.usage==='reference')||!['cover','background','reference'].includes(body.usage))throw Error('SCOPE_INVALID');const value=structuredClone(d.definition.creator.semantic?.rooms[scope]||{}),asset=boundAsset(p,body.assetId);if(body.usage==='reference')value.references=[...(value.references||[]).filter(a=>a.assetId!==asset.assetId),asset];else value[body.usage]=asset;return enrich(p,adapter.save(p,{revision:body.revision,operations:[{operation:'set_room_visual',room_id:scope==='WORLD'?d.definition.start.room_id:scope,object_id:scope+':visual',properties:value}]}));},
  async apply(id,body){const p=project(id);progress.delete(id);const value=await adapter.apply(p,body,phase=>{const event={phase,at:new Date().toISOString()};progress.set(id,{...event,stages:[...(progress.get(id)?.stages||[]),event]});});return value.draft.application?.result?.status==='APPLIED'?previews(p,value):enrich(p,value);},
  refreshPreviews(id,body={}){const p=project(id);return previews(p,adapter.state(p),{force:body.force===true});},
  previewImage(id,key){return previewFile(project(id),key);},
  placementPreview(id,body){const p=project(id),d=adapter.state(p).draft;try{if(body.revision!==d.revision)throw Error('STALE_STATE');const warnings=[];applyOperations(d.definition,body.operations,[],warnings);return {valid:true,warnings};}catch(e){const code=e.code||e.message;const enemy=body.operations?.map(op=>op.module).find(m=>m?.module_type==='ENEMY'),reason=code==='ENEMY_SUPPORT_INVALID'&&enemy&&d.definition.rooms[enemy.room_id]?(enemyPlacementReason(d.definition.rooms[enemy.room_id],enemy)||'当前房间中已有敌人的支撑或巡逻范围不合法，请检查草稿'):({PLATFORM_DIMENSIONS_INVALID:'超出房间范围或平台尺寸无效',MODULE_OUTSIDE_ROOM:'超出房间范围',UNSAFE_SPAWN:'与安全入口重叠或缺少支撑',PICKUP_OR_CHECKPOINT_UNSAFE:'当前位置没有安全落脚面',ENEMY_SUPPORT_INVALID:'敌人需要安全支撑与巡逻余量',STALE_STATE:'草稿已经变化，请重新放置'})[code]||'当前位置不满足已有模块规则';return {valid:false,reason,code};}},
  async reconcile(id,body){const p=project(id);return enrich(p,await adapter.reconcile(p,body));},
  view(id,body){const p=project(id),v=enrich(p,adapter.state(p));
   const wanted=body.scopeId??(body.scope==='WORLD'?'WORLD':body.roomId),record=containerRecord(v.draft.definition,wanted);
   if(!record||wanted==='WORLD'&&!v.draft.definition.creator.world_layout)throw Error('容器身份无效');
   const next=structuredClone(v.view);next.scopeId=wanted;next.scopes??={};next.rooms??={};next.world??={};next.layers??={...layers};next.scope=wanted==='WORLD'?'WORLD':'ROOM';if(record.isPlayable)next.roomId=wanted;
   if(body.visualEditing!==undefined){if(body.visualEditing!==null&&!v.draft.modules.some(m=>m.instance_id===body.visualEditing&&m.room_id===body.roomId&&isVisualLayer(m)))throw Error('视觉层身份无效');next.visualEditing=body.visualEditing;}
   if(body.layers){for(const[k,val]of Object.entries(body.layers)){if(!(k in layers)||!(k==='foreground'?['VISIBLE','HIDDEN','DIMMED'].includes(val):typeof val==='boolean'))throw Error('视图参数无效');next.layers[k]=val;}}
   const children=new Set(childContainers(v.draft.definition,wanted).map(r=>r.id));const savedKey=wanted==='WORLD'?next.world:(next.scopes[wanted]??=structuredClone(next.rooms[wanted]||{}));
   if(body.viewport){if(![body.viewport.x,body.viewport.y,body.viewport.k].every(Number.isFinite)||body.viewport.k<=0)throw Error('视图无效');Object.assign(savedKey,{viewport:body.viewport,selected:(body.selected||[]).filter(x=>v.draft.modules.some(m=>m.instance_id===x&&(m.module_type==='CONTAINER'?children.has(x):record.isPlayable&&m.room_id===wanted)))});}
   if(body.workspace)savedKey.workspace=workspaceState(body.workspace);
   else if(v.view.rooms?.[body.roomId]?.workspace&&next.rooms[body.roomId])next.rooms[body.roomId].workspace=v.view.rooms[body.roomId].workspace;
   if(body.parentReference){const r=body.parentReference;if(typeof r.visible!=='boolean'||!Number.isFinite(r.opacity)||r.opacity<0||r.opacity>1)throw Error('父级参考参数无效');savedKey.parentReference={visible:r.visible,opacity:r.opacity};}
   if(wanted!=='WORLD')next.rooms[wanted]=structuredClone(savedKey);
   atomicJson(viewfile(p),next);return enrich(p,v);},
  asset(id,key){const p=project(id);if(key.startsWith('frame:'))return animationFrameFile(p,key.slice(6));if(/^(pack|image|animation|audio):/.test(key))return assetFile(p,key);const a=readJson(path.join(p.rootPath,'visual-assets.json')).assets[key];if(!a||!/^visuals\/[a-z0-9_-]+\.png$/.test(a.ref))throw Error('素材未登记');const f=path.join(p.rootPath,a.ref);if(fs.realpathSync(f).toLowerCase()!==f.toLowerCase())throw Error('素材路径无效');return f;},
  readback:id=>readProject(project(id))
 };
}
export async function openMetroidvania(lifecycle,input){
 const name=lifecycle.name(input.name),canvasId=input.canvasId;
 if(!/^[a-zA-Z0-9_-]{8,64}$/.test(canvasId||''))throw Error('画布身份无效');
 const root=fs.realpathSync(input.rootPath),allowed=fs.realpathSync(path.join(lifecycle.root,'projects'));
 if(path.dirname(root)!==allowed)throw Error('请选择正式projects下的独立工程');
 const marker=readJson(path.join(root,'metroidvania-adapter.json'));const p={projectId:marker.project_id,rootPath:root,canvasId};await readProject(p);
 lifecycle.bindings.reload();if(lifecycle.bindings.items.some(x=>x.projectId===p.projectId||x.rootPath.toLowerCase()===root.toLowerCase())||lifecycle.bindings.items.length>=50)throw Error('工程已登记或端口容量已满');
 const now=new Date().toISOString();lifecycle.bindings.save({...p,name,executor:'opencode',executorSessionId:null,enabledToolkits:['godot-2d@0.1.0',toolkit],status:'ACTIVE',creationId:p.projectId,createdAt:now,updatedAt:now});await lifecycle.initialize(p.projectId);return lifecycle.bindings.get(p.projectId);
}
