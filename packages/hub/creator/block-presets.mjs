// Product presets compose the existing Asset/Object/Definition/Flow/UI data.
// They are available to any Generic project, never tied to an acceptance project.
import {characterFields,hudRecipe} from './visual-blocks.mjs';
import {newDialogue} from './simple-story.mjs';
import {anchorLocal} from './objects.mjs';
const uid=p=>p+crypto.randomUUID().replaceAll('-','');
export const scenePresetFiles=[
 ['JR-ENV-04-STATIC.png','药店小屋','SCENE','PHARMACY'],
 ['JR-ENV-05-STATIC.png','木门','OBJECT'],
 ['JR-ENV-06-STATIC.png','村庄树木','SCENE'],
 ['JR-ENV-07-STATIC.png','村庄水井','SCENE'],
 ['JR-ENV-08-STATIC.png','药店柜台','OBJECT'],
 ['JR-ENV-09-STATIC.png','室内石地面','TERRAIN'],
 ['JA-ENV-01-STATIC.png','村庄草地','TERRAIN'],
 ['JA-ENV-02-STATIC.png','村庄道路','TERRAIN']
];
export function presetProjection(a){
 if(a.source?.assetKey!=='player_animation')return a;
 return {...a,displayName:'银发剑士 · 八种动作',displaySize:[128,96],creatorPreset:{kind:'CHARACTER',name:'银发剑士',actions:8,frameCount:52,weapon:'剑刃与斩击已包含在攻击帧中',direction:'SIDE_VIEW'},
  animationStates:a.animationStates.map(c=>({...c,fps:8,loop:['idle','run'].includes(c.name)}))};
}
export function presetOperations(i,a,modules){
 if(i.type!=='ADD_OBJECT'||!a.creatorPreset)return [i];
 const existing=modules.find(m=>m.module_type==='OBJECT_DEFINITION'&&(i.definitionId?m.instance_id===i.definitionId:m.properties.libraryAssetId===a.assetId));
 if(i.definitionId&&!existing)return [i];
 const objectId=i.objectId||uid('object:'),character=a.creatorPreset.kind==='CHARACTER';
 const first={...i,objectId,...(!existing?{name:a.creatorPreset.name,...(character?{propertySchema:characterFields(a),data:{characterRole:'PLAYER',animationClip:'idle'}}:{propertySchema:[{key:'designPurpose',label:'用途',type:'enum',options:[{value:'BUILDING',label:'建筑'}]}],data:{designPurpose:'BUILDING'}})}:{})};
 const ops=[first,...(!existing?[{type:'UPDATE_OBJECT',objectId,values:{},editScope:'FUTURE',scope:i.scope}]:[])];
 if(a.creatorPreset.kind==='PHARMACY')ops.push({type:'CREATE_ANCHOR',objectId:uid('anchor:'),ownerObjectId:objectId,name:'正门',position:a.creatorPreset.door,scope:i.scope});
 return ops;
}
export function dialogueRecipe(source){
 const r=newDialogue(source.properties.name+' · 对话',source.instance_id,['欢迎来到村庄。有什么可以帮助你的吗？']);
 const talk=r.intents.find(i=>i.values?.kind==='DIALOGUE');
 talk.values.choices=[{id:uid('choice:'),text:'这里有什么？'},{id:uid('choice:'),text:'再见。'}];
 const end=r.intents.find(i=>i.values?.kind==='END').objectId;
 r.intents.push(...talk.values.choices.map(c=>({type:'CONNECT_FLOW',values:{sourceId:talk.objectId,targetId:end,outcome:c.id}})));
 return {flowId:r.flowId,operations:[{...r.create,scope:'WORLD'},...r.intents.map(i=>({...i,scope:r.flowId})),{type:'BIND_EVENT',name:source.properties.name+' · 说话',scope:source.properties.parentId,values:{sourceId:source.instance_id,flowId:r.flowId,eventLabel:'交互时'}}]};
}
// Reuse a selected door/portal by identity, never by matching display names.
export function entranceOperations({owner,sourceScope,destination,point,modules,anchorId,portalId,returnExit=true,sourcePoint}){
 const anchor=modules.find(m=>m.instance_id===anchorId&&m.module_type==='GENERIC_ANCHOR'),portal=modules.find(m=>m.instance_id===portalId&&m.module_type==='DESIGN_PORTAL');
 const sourceId=anchor?.instance_id||uid('anchor:');
 const oldArrival=modules.find(m=>m.instance_id===portal?.properties.targetAnchorId&&m.properties.parentId===destination);
 const arrivalId=oldArrival?.instance_id||uid('anchor:'),ops=[];
 if(!anchor)ops.push({type:'CREATE_ANCHOR',objectId:sourceId,name:'正门',position:anchorLocal(sourcePoint,owner),...(owner?{ownerObjectId:owner.instance_id}:{}),scope:sourceScope});
 ops.push(oldArrival?{type:'UPDATE_ANCHOR',objectId:arrivalId,position:point,scope:destination}:{type:'CREATE_ANCHOR',objectId:arrivalId,name:'到达位置',position:point,scope:destination});
 const reverse=modules.find(m=>m.module_type==='DESIGN_PORTAL'&&m.properties.sourceAnchorId===portal?.properties.targetAnchorId&&m.properties.targetAnchorId===sourceId);
 ops.push({type:'CONNECT_PORTAL',...(portal?{objectId:portal.instance_id}:{}),name:'房屋入口',sourceAnchorId:sourceId,targetContainerId:destination,targetAnchorId:arrivalId,...(returnExit?{returnTarget:{containerId:sourceScope,anchorId:sourceId}}:{}),scope:sourceScope});
 if(returnExit){if(reverse&&reverse.properties.sourceAnchorId!==arrivalId)ops.push({type:'DISCONNECT_PORTAL',objectId:reverse.instance_id,scope:reverse.properties.parentId});ops.push({type:'CONNECT_PORTAL',...(reverse?.properties.sourceAnchorId===arrivalId?{objectId:reverse.instance_id}:{}),name:'返回出口',sourceAnchorId:arrivalId,targetContainerId:sourceScope,targetAnchorId:sourceId,scope:destination});}
 else if(reverse)ops.push({type:'DISCONNECT_PORTAL',objectId:reverse.instance_id,scope:reverse.properties.parentId});
 return ops;
}
export function hudPreset(assetId){return hudRecipe('RPG_HUD',{assetId,position:[24,24]});}
export function pharmacyInterior(pool){
 const asset=n=>pool.find(a=>a.tags?.includes(n));const floor=asset('JR-ENV-09-STATIC.png'),counter=asset('JR-ENV-08-STATIC.png'),door=asset('JR-ENV-05-STATIC.png');
 if(!floor||!counter||!door)throw Error('药店预设素材尚未就绪');
 const scope=uid('container_');return {scope,operations:[{type:'CREATE_CONTAINER',objectId:scope,containerType:'PLAYABLE_MAP',name:'药店 · 室内',size:[960,640]},
  ...[[floor,[480,640],960,640],[counter,[480,350],240,240],[door,[480,610],160,160]].flatMap(([a,position,width,height])=>{const objectId=uid('object:');return [{type:'ADD_OBJECT',objectId,assetId:a.assetId,position,scope},{type:'UPDATE_OBJECT',objectId,values:{scaleX:width/320,scaleY:height/320,...(a===floor?{locked:true}:{})},scope}];})]};
}
