import fs from 'node:fs';
import path from 'node:path';
import {hash} from './config.mjs';
import {validateHierarchy,identity,categories} from './hierarchy.mjs';
import {gameLabel} from './chinese-labels.mjs';

export async function hierarchyFacts(p,scope,readScene) {
  const file=path.join(p.rootPath,'workbench-hierarchy.json');
  const resolved=fs.realpathSync(file),relative=path.relative(fs.realpathSync(p.rootPath),resolved);
  if(relative.startsWith('..')||path.isAbsolute(relative)||fs.statSync(file).size>65536)throw Error('Invalid hierarchy profile path');
  const profile=JSON.parse(fs.readFileSync(file,'utf8')),map=validateHierarchy(profile),current=map.get(scope||'project');
  if(!current)throw Error('目标层级不存在，请同步当前内容');
  const cache=new Map();
  const read=async ref=>{if(!cache.has(ref))cache.set(ref,await readScene(p,ref));return cache.get(ref);};
  const cards=[];
  for(const entry of profile.entries.filter(e=>e.parent===current.id)) {
    const e=entry.ref?map.get(entry.ref):entry;
    const children=profile.entries.filter(child=>child.parent===e.id);
    // Empty navigation groups are omitted; presence does not claim gameplay implementation.
    if(!e.sceneRef&&!children.length)continue;
    let godot=null,facts=null,summary=children.length+' 项内容';
    if(e.sceneRef){
      facts=await read(e.sceneRef);
      const node=e.nodePath?facts.nodes.find(n=>n.nodePath===e.nodePath):null;
      if(e.nodePath&&!node)throw Error('目标已失效，请刷新或重新选择：'+e.id);
      godot={projectId:p.projectId,resourcePath:e.sceneRef,nodePath:e.nodePath||null,kind:node?.kind||'scene_definition',definitionRef:node?.definitionRef||null,sourceHash:facts.sourceHash,observedFrom:'saved_file',observedAt:facts.observedAt};
      summary=node?node.type+' · 已保存对象':'真实 Godot 场景 · '+children.length+' 个已映射对象';
      facts=node?{node,resourceUid:facts.resourceUid}: {resourceUid:facts.resourceUid};
    }
    const cover=!e.nodePath;
    cards.push({id:'hierarchy-'+e.id,type:'workbench-connection:hierarchy-card',title:gameLabel(e.name),width:cover?330:290,height:cover?270:220,metadata:{projectId:p.projectId,godot,hierarchyEntry:e.id,enterScope:children.length?e.id:null,referenceEntry:entry.ref?entry.id:null,referenceScope:entry.ref?e.parent:null,presentation:{variant:cover?'cover':'entity',name:e.name,type:e.category?categories[e.category]:(e.type||'内容组'),summary,childCount:children.length,thumbnail:e.thumbnail||null},facts}});
  }
  // Only a saved resource reference is verified here. No inferred gameplay transition.
  const relations=[];
  for(const r of profile.relations||[]) {
    if(r.type!=='VERIFIED_REFERENCE')continue;
    const from=map.get(r.from),to=map.get(r.to);if(!from?.sceneRef||!from.nodePath||!to?.sceneRef)continue;
    const data=await read(from.sceneRef),node=data.nodes.find(n=>n.nodePath===from.nodePath);
    if(node?.properties?.[r.property]===to.sceneRef)relations.push({...r,evidence:{sceneRef:from.sceneRef,nodePath:from.nodePath,property:r.property,value:to.sceneRef,sourceHash:data.sourceHash}});
  }
  return {version:1,projectId:p.projectId,scope:current.id,profileHash:hash(file),entries:profile.entries,relations,cards,identities:cards.filter(c=>c.metadata.godot).map(c=>identity(p.projectId,c.metadata.godot.resourcePath,c.metadata.godot.nodePath))};
}
