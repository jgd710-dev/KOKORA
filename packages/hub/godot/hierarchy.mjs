// Toolkit navigation metadata. Godot scenes remain the only source of object facts.
export const categories = Object.freeze({WORLD_LEVELS:'世界与关卡',CHARACTERS_ENEMIES:'角色与敌人',STORY_QUESTS:'剧情与任务',COMBAT_PROGRESSION:'战斗与成长',ITEMS_EQUIPMENT:'物品与装备',UI_MENUS:'界面与菜单'});
export const thumbnailSources = ['OFFICIAL_TOOLKIT_THUMBNAIL','PROJECT_ASSET','REAL_GAME_CAPTURE'];
export const presentationTypes = 'world region village town dungeon room chapter player npc enemy boss weapon item inventory skill skill-book quest dialogue hud menu save game-system'.split(' ');
export const relationTypes = ['CONTAINS','VERIFIED_REFERENCE','VERIFIED_TRANSITION','DESIGN_INTENT'];
export const anchorId = 'workbench-hierarchy';
export function identity(projectId, sceneRef, nodePath) { return JSON.stringify([projectId,sceneRef,nodePath??null]); }
export function validateHierarchy(profile) {
  if(profile?.version!==1||!Array.isArray(profile.entries)||profile.entries.length>128)throw Error('Invalid hierarchy profile');
  const map=new Map(profile.entries.map(e=>[e.id,e]));
  if(map.size!==profile.entries.length||!map.has('project'))throw Error('Duplicate or missing hierarchy identity');
  for(const e of map.values()) {
    if(!/^[\w-]{1,64}$/.test(e.id)||typeof e.name!=='string'||e.name.length>100)throw Error('Invalid navigation entry');
    if(e.category&&!categories[e.category])throw Error('Unknown content category');
    if(e.ref&&(!map.has(e.ref)||map.get(e.ref).ref))throw Error('Missing canonical reference');
    const seen=new Set([e.id]);let at=e;
    while(at.parent){if(seen.has(at.parent)||!map.has(at.parent))throw Error('Invalid hierarchy parent');seen.add(at.parent);at=map.get(at.parent);}
    if(e.id!=='project'&&!seen.has('project'))throw Error('Detached hierarchy');
    // R5 supplies two original navigation glyphs. Other sources require actual asset/capture evidence before rendering.
    if(e.thumbnail && (e.thumbnail.sourceType!=='OFFICIAL_TOOLKIT_THUMBNAIL'||!['area','room'].includes(e.thumbnail.thumbnailRef)))throw Error('Unverified thumbnail reference');
  }
  return map;
}
export function breadcrumbs(entries,id) { const map=new Map(entries.map(e=>[e.id,e])),out=[];for(let e=map.get(id);e;e=map.get(e.parent))out.unshift({id:e.id,name:e.name});return out; }
export function layoutCards(cards, width, saved={}, tidy=false) {
  const columns=Math.max(1,Math.floor(Math.max(340,width-110)/360));
  const used=[];
  const overlaps=(p,n)=>used.some(r=>p.x<r.x+r.w+20&&p.x+n.width+20>r.x&&p.y<r.y+r.h+20&&p.y+n.height+20>r.y);
  return cards.map(n=>{
    let p=!tidy?saved[n.id]?.position:null;
    if(!p){let i=0;do{p={x:40+(i%columns)*360,y:170+Math.floor(i/columns)*310};i++;}while(overlaps(p,n));}
    used.push({...p,w:n.width,h:n.height});return {...n,position:p,metadata:{...n.metadata,autoPosition:saved[n.id]?n.metadata?.autoPosition:p}};
  });
}
export function archiveView(snapshot) {
  return {nodes:snapshot.nodes.filter(n=>n.id!==anchorId),connections:snapshot.connections,viewport:snapshot.viewport,selection:snapshot.selectedNodeIds.filter(id=>id!==anchorId)};
}
export function switchOps(snapshot,state,next,cards,width) {
  if(!state.entries.some(e=>e.id===next))throw Error('目标层级不存在，请同步当前内容');
  const copy=structuredClone(state);copy.views[copy.active]=archiveView(snapshot);copy.active=next;
  if(Object.values(copy.views).reduce((sum,v)=>sum+v.nodes.length,0)>512)throw Error('当前导航超过轻量视图容量；内容已保留，未切换');
  const stored=copy.views[next];delete copy.views[next];
  copy.activeSelection=stored?.selection||[];
  const nodes=stored?.nodes||layoutCards(cards,width);
  const scope={id:next,path:breadcrumbs(copy.entries,next).map(e=>e.name),profileHash:copy.profileHash};
  const ops=[{type:'update_node',id:anchorId,metadata:{hierarchyState:copy}},{type:'delete_node',ids:snapshot.nodes.filter(n=>n.id!==anchorId).map(n=>n.id)}];
  for(const n of nodes)ops.push({type:'add_node',id:n.id,nodeType:n.type,title:n.title,position:n.position,width:n.width,height:n.height,metadata:{...n.metadata,hierarchyScope:scope}});
  for(const c of stored?.connections||[])ops.push({type:'connect_nodes',...c});
  ops.push({type:'set_viewport',viewport:stored?.viewport||{x:0,y:0,k:1}},{type:'select_nodes',ids:stored?.selection||[]});
  return ops;
}
