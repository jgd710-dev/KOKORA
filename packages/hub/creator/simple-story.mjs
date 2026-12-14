// Presentation adapters only: all edits remain ordinary Creator operations.
import {byScope,storyModes} from './story.mjs';
export const contentKind=mode=>mode==='UI_LAYOUT'?'UI':storyModes.includes(mode)?'STORY':'SCENE';
const id=()=> 'design:'+crypto.randomUUID().replaceAll('-','');
const update=(objectId,values)=>({type:'UPDATE_DESIGN_ELEMENT',objectId,values});
export function dialogueModel(modules,scope){
 const all=byScope(modules,scope),nodes=all.filter(m=>m.module_type==='FLOW_NODE'),edges=all.filter(m=>m.module_type==='FLOW_EDGE');
 const ordered=[],seen=new Set(),visit=n=>{if(!n||seen.has(n.instance_id))return;seen.add(n.instance_id);if(['DIALOGUE','BRANCH'].includes(n.properties.kind))ordered.push(n);for(const e of edges.filter(e=>e.properties.sourceId===n.instance_id))visit(nodes.find(n=>n.instance_id===e.properties.targetId));};
 visit(nodes.find(n=>n.properties.kind==='START'));for(const n of nodes)visit(n);
 return{nodes:ordered,complex:ordered.length>1||nodes.some(n=>n.properties.condition||n.properties.assignments?.length||['CONDITION','ACTION'].includes(n.properties.kind))||edges.some(e=>e.properties.condition),edges};
}
export function choiceResult(modules,node,choice){
 const edge=byScope(modules,node.properties.parentId).find(e=>e.module_type==='FLOW_EDGE'&&e.properties.sourceId===node.instance_id&&e.properties.outcome===choice.id),target=modules.find(m=>m.instance_id===edge?.properties.targetId);
 return{edge,target,label:target?(target.properties.kind==='END'?'结束对话':target.properties.lines?.join(' / ')||target.properties.actionReference||target.properties.name):'尚未安排后续'};
}
export function newDialogue(name,speakerObjectId,lines=['你好。']){
 const flowId='container_'+crypto.randomUUID().replaceAll('-',''),start=id(),talk=id(),end=id();
 return{flowId,create:{type:'CREATE_CONTAINER',objectId:flowId,containerType:'FLOW',name,position:[80,80],size:[1280,720]},intents:[
  {type:'ADD_FLOW_NODE',objectId:start,name:'开始',position:[80,80],values:{kind:'START'}},
  {type:'ADD_FLOW_NODE',objectId:talk,name,speakerObjectId,position:[380,80],values:{kind:'DIALOGUE',speakerObjectId,lines}},
  {type:'ADD_FLOW_NODE',objectId:end,name:'结束对话',position:[680,80],values:{kind:'END'}},
  {type:'CONNECT_FLOW',values:{sourceId:start,targetId:talk,outcome:'next'}},
  {type:'CONNECT_FLOW',values:{sourceId:talk,targetId:end,outcome:'next'}}]};
}
export function dialogueEdits(modules,node,{name,lines,choices,portraitAssetId,audioAssetId}){
 const ops=[],p=node.properties,next=[];
 for(const row of choices){const previous=p.choices.find(c=>c.id===row.id),choice={...previous,id:previous?.id||row.id||id(),text:row.text};next.push(choice);
  if(row.result==='KEEP')continue;
  const old=choiceResult(modules,node,choice);if(old.edge)ops.push({type:'REMOVE_DESIGN_ELEMENT',objectId:old.edge.instance_id});
  let target=row.result.startsWith('NODE:')?row.result.slice(5):null;
  if(!target){target=id();ops.push({type:'ADD_FLOW_NODE',objectId:target,name:row.result==='END'?'结束对话':'回应',position:[node.position[0]+300,node.position[1]+next.length*180],values:{kind:row.result==='END'?'END':'DIALOGUE',lines:row.result==='REPLY'?[row.reply||'你好。']:[],timelineId:row.result.startsWith('TIMELINE:')?row.result.slice(9):''}});if(row.result!=='END'){const end=id();ops.push({type:'ADD_FLOW_NODE',objectId:end,name:'结束对话',position:[node.position[0]+600,node.position[1]+next.length*180],values:{kind:'END'}},{type:'CONNECT_FLOW',values:{sourceId:target,targetId:end,outcome:'next'}});}}
  ops.push({type:'CONNECT_FLOW',values:{sourceId:node.instance_id,targetId:target,outcome:choice.id}});
 }
 for(const removed of p.choices.filter(c=>!next.some(n=>n.id===c.id))){const old=choiceResult(modules,node,removed);if(old.edge)ops.push({type:'REMOVE_DESIGN_ELEMENT',objectId:old.edge.instance_id});}
 // Only fields exposed by this view change. Conditions, assignments, references and
 // downstream nodes remain untouched, including when an option is removed.
 const values={name,lines,choices:next};
 for(const [key,value]of Object.entries({portraitAssetId,audioAssetId}))if(value!==undefined&&(value||Object.hasOwn(p,key)))values[key]=value;
 ops.push(update(node.instance_id,values));return ops;
}
export const clipsInOrder=(modules,scope)=>byScope(modules,scope).filter(m=>m.module_type==='TIMELINE_CLIP').sort((a,b)=>a.properties.start-b.properties.start||a.properties.track-b.properties.track||a.instance_id.localeCompare(b.instance_id));
export function reorderClip(modules,scope,key,direction){
 const clips=clipsInOrder(modules,scope),i=clips.findIndex(m=>m.instance_id===key),j=i+direction;if(i<0||j<0||j>=clips.length)return[];
 const overlap=clips.some((m,k)=>k&&m.properties.start<clips[k-1].properties.start+clips[k-1].properties.duration);
 if(overlap)return[update(clips[i].instance_id,{start:clips[j].properties.start,track:clips[j].properties.track}),update(clips[j].instance_id,{start:clips[i].properties.start,track:clips[i].properties.track})];
 let t=clips[0].properties.start;[clips[i],clips[j]]=[clips[j],clips[i]];return clips.map(m=>{const op=update(m.instance_id,{start:t});t+=m.properties.duration;return op;});
}
export function clipDurationEdits(modules,m,duration){
 const clips=clipsInOrder(modules,m.properties.parentId),oldEnd=m.properties.start+m.properties.duration;
 const sequential=clips.every((c,k)=>!k||c.properties.start>=clips[k-1].properties.start+clips[k-1].properties.duration);
 return[update(m.instance_id,{duration}),...(sequential?clips.filter(c=>c.properties.start>=oldEnd&&c!==m).map(c=>update(c.instance_id,{start:c.properties.start+duration-m.properties.duration})):[])];
}
