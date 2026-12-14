import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import crypto from 'node:crypto';
import {hash} from './config.mjs';
import {checkWorld,validateSpatialPlan,mutateWorld,undoDesign,applySelection,nodeTypes,relationTypes} from './world-contract.mjs';
import {layoutProfile,sceneLayoutRoute} from './scene-layout-service.mjs';
const fixture=fileURLToPath(new URL('./world-fixture/',import.meta.url));
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
export function worldCompatible(p){
  const f=path.join(p.rootPath,'workbench-world.json');if(!fs.existsSync(f))return false;
  const rel=path.relative(fs.realpathSync(p.rootPath),fs.realpathSync(f));
  if(fs.statSync(f).size>65536||rel.startsWith('..')||path.isAbsolute(rel))throw Error('世界配置超出工程范围');
  return read(f).profileId==='kokora-world-demo@0.1.0';
}
function profile(p){if(!worldCompatible(p))throw Error('当前工程没有兼容的空间世界配置');const f=path.join(p.rootPath,'workbench-world.json');return {...checkWorld(read(f)),profileHash:hash(f)};}
const store=dir=>path.join(dir,'world-design.json');
function load(p,dir){const base=profile(p),s=fs.existsSync(store(dir))?read(store(dir)):{...base,projectId:p.projectId,designRevision:0};if(s.projectId!==p.projectId||s.profileHash!==base.profileHash)throw Error('工程或初始世界配置已变化，请人工核对');return checkWorld(s);}
const save=(dir,s,design=true)=>{s.revision++;if(design)s.designRevision=(s.designRevision||0)+1;fs.writeFileSync(store(dir)+'.tmp',JSON.stringify(s,null,2));fs.renameSync(store(dir)+'.tmp',store(dir));return s;};
export function freezeWorld(p,dir,context){const c=context.find(n=>n.metadata?.worldContext)?.metadata.worldContext;if(!c)return null;const s=load(p,dir);if(c.projectId!==p.projectId||c.designRevision!==s.designRevision||!s.nodes[c.scopeId]||c.coordinateSpaceId!==s.nodes[c.scopeId].space.coordinateSpaceId)throw Error('当前空间已变化，请核对后重新提交');return {...c,profileHash:s.profileHash};}
export function worldAsset(id){if(!['world','world-large','village'].includes(id))throw Error('地图图示不存在');let text=fs.readFileSync(path.join(fixture,(id==='world-large'?'world':id)+'.svg'),'utf8');if(id==='world-large')text=text.replace('width="1200" height="800"','width="2400" height="1600"');return text;}
let writing=false;
export async function worldRoute({p,dir,action,body,readScene,editorStatus}){
  if(action==='world-info')return {available:worldCompatible(p)};
  if(writing)throw Error('空间设计正在保存，请稍后重试');writing=true;
  try{
    let s=load(p,dir);
    if(action.startsWith('scene-'))return await sceneLayoutRoute({p,dir,s,action,body,save,readScene,editorStatus});
    if(action==='world-state')return s;
    if(action==='world-binding'){
      const node=s.nodes[body.targetId];if(!node?.binding)throw Error('此地点尚未绑定真实场景');
      return {targetId:node.id,scene:await readScene(p,node.binding.sceneRef),binding:node.binding,sceneLayoutSupported:!!layoutProfile(p)?.scenes.includes(node.binding.sceneRef),coordinateMapping:'LOGICAL_2D does not write Godot transforms'};
    }
    if(action==='world-plan-context'||action==='world-propose'){
      const task=read(path.join(dir,'godot-task.json')),result=read(path.join(dir,'result.json')),c=task.world;
      if(c?.sceneLayout)throw Error('当前冻结任务属于场景布局，请使用场景方案工具');
      if(!c||task.cancelled||task.turn!==result.turn||result.status!=='running'||task.projectId!==p.projectId||task.sessionId!==p.executorSessionId||c.designRevision!==s.designRevision||c.profileHash!==s.profileHash)throw Error('没有匹配的冻结空间任务，未改动设计');
      if(action==='world-plan-context')return {projectId:p.projectId,scopeId:c.scopeId,space:s.nodes[c.scopeId].space,allowedTypes:Object.keys(nodeTypes),allowedRelations:Object.keys(relationTypes),allowedThumbnailIds:['official-place'],landmarks:c.scopeId==='north'?['山脉位于逻辑空间左上区域，约 X100–450、Y80–250']:[],children:Object.values(s.nodes).filter(n=>n.parentId===c.scopeId),rules:'Submit only a Spatial Plan via world_propose_plan, within frozen scope. DESIGN_ONLY; no files, no Godot writes. Avoid overlapping existing and new locations.'};
      const validated=validateSpatialPlan(s,c.scopeId,body.plan);
      for(const node of validated.nodes){const {space,...input}=node;s=mutateWorld(s,c.scopeId,'ADD',{node:input},crypto.randomUUID());}
      for(const relation of validated.relations)s=mutateWorld(s,c.scopeId,'CHANGE_RELATION',{relation},crypto.randomUUID());
      s.lastPlan={turn:task.turn,sessionId:task.sessionId,scopeId:c.scopeId};save(dir,s);
      return {status:'DESIGN_ONLY',message:'世界设计已保存，未修改 Godot。请用中文向用户说明，内部类型编码无需在回复中展示。',scopeId:c.scopeId,revision:s.revision,nodes:validated.nodes.map(({id,name,x,y})=>({id,name,x,y})),relations:validated.relations};
    }
    if(body.revision!==s.revision)throw Error('设计已更新，请同步后重试');
    if(action==='world-edit')return save(dir,mutateWorld(s,body.scopeId,body.operation,body.args,crypto.randomUUID()));
    if(action==='world-undo')return save(dir,undoDesign(s,body.changeId));
    if(action==='world-apply'){const {state,result}=applySelection(s,body.mode,body.ids);return {state:save(dir,state),result};}
    if(action==='world-view'){
      if(!s.nodes[body.scopeId])throw Error('目标空间不存在');
      const v=body.view;if(!v||!Number.isFinite(v.viewport?.x)||!Number.isFinite(v.viewport?.y)||!Number.isFinite(v.viewport?.k)||v.viewport.k<=0||v.viewport.k>10||!Array.isArray(v.selection)||!Array.isArray(v.expanded))throw Error('视图状态无效');
      s.views[body.scopeId]=v;s.active=body.active||body.scopeId;if(!s.nodes[s.active])throw Error('目标空间不存在');return save(dir,s,false);
    }
    throw Error('不支持的空间设计操作');
  }finally{writing=false;}
}
