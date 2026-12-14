// World design coordinates are not Godot transforms, including bound scene nodes.
export const nodeTypes={world:'世界',region:'区域',town:'城镇',village:'村庄',dungeon:'迷宫',stage:'关卡',room:'房间',location:'地点'};
export const relationTypes={normal:'普通连接',one_way:'单向连接',hidden:'隐藏连接',boss_gate:'首领门',ability_gate:'能力门',design_intent:'设计意图'};
export const modes={BACKGROUND_MAP:'背景地图',ROOM_TOPOLOGY:'房间拓扑'};
export const assetIds=['world','world-large','village'];
export const statuses=['DESIGN_ONLY','PENDING','APPLIED','VERIFIED','CONFLICT'];
const validId=id=>typeof id==='string'&&/^[a-zA-Z][\w-]{0,63}$/.test(id);
export function checkWorld(s){
  if(s.version!==1||!s.nodes?.[s.rootId]||Object.keys(s.nodes).length>128)throw Error('空间设计格式无效或超过轻量容量');
  const spaces=new Set();
  for(const [id,n]of Object.entries(s.nodes)){
    if(id!==n.id||!validId(id)||!nodeTypes[n.type]||typeof n.name!=='string'||!n.name.trim()||n.name.length>60)throw Error('地点身份、类型或名称无效');
    if(!n.space||!validId(n.space.coordinateSpaceId)||spaces.has(n.space.coordinateSpaceId)||!modes[n.space.mode]||!['LOGICAL_2D','GODOT_2D_LOCAL'].includes(n.space.mappingMode))throw Error('每层必须拥有独立且有效的坐标空间');
    spaces.add(n.space.coordinateSpaceId);
    if(!Number.isFinite(n.space.width)||!Number.isFinite(n.space.height)||n.space.width<200||n.space.height<200||n.space.width>10000||n.space.height>10000)throw Error('空间范围无效');
    const bg=n.space.background;if(bg&&(!assetIds.includes(bg.assetId)||!Number.isFinite(bg.opacity)||bg.opacity<0||bg.opacity>1||typeof bg.visible!=='boolean'||typeof bg.locked!=='boolean'||!Number.isFinite(bg.offsetX)||!Number.isFinite(bg.offsetY)))throw Error('背景配置无效');
    const seen=new Set([id]);let at=n;
    while(at.parentId){if(seen.has(at.parentId)||!s.nodes[at.parentId])throw Error('父级不存在或形成循环');seen.add(at.parentId);at=s.nodes[at.parentId];}
    if(at.id!==s.rootId)throw Error('地点不属于当前世界');
    if(n.parentId){const parent=s.nodes[n.parentId].space;if(!Number.isFinite(n.x)||!Number.isFinite(n.y)||n.x<0||n.y<0||n.x>parent.width||n.y>parent.height)throw Error('地点坐标超出父级空间');}
  }
  const ids=new Set();for(const r of s.relations){if(!validId(r.id)||ids.has(r.id)||!relationTypes[r.type]||!s.nodes[r.from]||!s.nodes[r.to]||r.from===r.to||s.nodes[r.from].parentId!==r.scopeId||s.nodes[r.to].parentId!==r.scopeId)throw Error('空间关系无效');ids.add(r.id);}
  return s;
}
export const space=(id,mode='BACKGROUND_MAP',assetId=null)=>({coordinateSpaceId:'space-'+id,mappingMode:'LOGICAL_2D',mode,width:1200,height:800,grid:true,background:assetId?{assetId,opacity:.65,visible:true,locked:true,offsetX:0,offsetY:0}:null});
export function validateSpatialPlan(s,scopeId,plan){
  const parent=s.nodes[scopeId];if(!parent)throw Error('规划范围不存在');
  if(!plan||Object.keys(plan).some(k=>!['nodes','relations'].includes(k))||!Array.isArray(plan.nodes)||plan.nodes.length<1||plan.nodes.length>12||!Array.isArray(plan.relations)||plan.relations.length>16)throw Error('规划必须包含有限地点和关系');
  const next=structuredClone(s),created=[];
  for(const n of plan.nodes){
    if(Object.keys(n).some(k=>!['id','type','name','parentId','x','y','thumbnailId'].includes(k)))throw Error('规划包含未授权字段或磁盘路径');
    if(n.parentId!==scopeId||next.nodes[n.id]||!validId(n.id)||n.thumbnailId!=='official-place')throw Error('规划范围、唯一身份或官方图示无效');
    const node={...n,space:space(n.id,parent.space.mode)};next.nodes[n.id]=node;created.push(node);
  }
  for(const r of plan.relations){if(Object.keys(r).some(k=>!['id','from','to','type','scopeId'].includes(k))||r.scopeId!==scopeId)throw Error('规划关系越过当前范围');next.relations.push({...r,evidence:'DESIGN_INTENT'});}
  checkWorld(next);return {nodes:created,relations:plan.relations.map(r=>({...r,evidence:'DESIGN_INTENT'}))};
}
export function mutateWorld(source,scopeId,operation,args,id){
  const s=structuredClone(source),scope=s.nodes[scopeId];if(!scope)throw Error('当前空间不存在');
  let targetId=args.targetId,before,after;
  const target=s.nodes[targetId];
  if(operation==='ADD'){
    const p=validateSpatialPlan(s,scopeId,{nodes:[args.node],relations:[]});after=p.nodes[0];targetId=after.id;before=null;s.nodes[targetId]=after;
  }else if(operation==='CHANGE_RELATION'){
    if(!args.relation||args.relation.scopeId!==scopeId)throw Error('关系不属于当前空间');
    targetId=args.relation.id;before=s.relations.find(r=>r.id===targetId)||null;after={...args.relation,evidence:'DESIGN_INTENT'};
    s.relations=s.relations.filter(r=>r.id!==targetId);s.relations.push(after);
  }else{
    if(!target||targetId===s.rootId&&operation!=='REPLACE_ASSET'||(target.parentId!==scopeId&&!(operation==='REPLACE_ASSET'&&targetId===scopeId)))throw Error('目标不属于当前空间');
    before=structuredClone(target);
    if(operation==='MOVE'){target.x=args.x;target.y=args.y;}
    else if(operation==='RENAME'){target.name=args.name;}
    else if(operation==='REPARENT'){target.parentId=args.parentId;target.x=args.x;target.y=args.y;}
    else if(operation==='REMOVE'){
      if(Object.values(s.nodes).some(n=>n.parentId===targetId)||s.relations.some(r=>r.from===targetId||r.to===targetId))throw Error('地点还有子内容或关系，先处理关联；未删除');
      delete s.nodes[targetId];
    }else if(operation==='REPLACE_ASSET'){
      target.space.background=args.background;target.space.grid=args.grid??target.space.grid;
    }else throw Error('不支持的设计操作');
    after=s.nodes[targetId]?structuredClone(s.nodes[targetId]):null;
  }
  checkWorld(s);
  // R6 only supports logical world design. A future local transform requires an explicit adapter.
  const gameImpact=operation==='MOVE'&&scope.space.mappingMode==='GODOT_2D_LOCAL'?'UNSUPPORTED_LOCAL_TRANSFORM':'NONE';
  s.changes.push({changeId:id,scopeId,targetId,operation,before,after,gameImpact,status:gameImpact==='NONE'?'DESIGN_ONLY':'PENDING'});
  return s;
}
export function undoDesign(source,changeId){
  const s=structuredClone(source),i=s.changes.findIndex(c=>c.changeId===changeId),c=s.changes[i];
  if(!c||c.coordinateSpaceId||c.undone||!['DESIGN_ONLY','PENDING','CONFLICT'].includes(c.status))throw Error('只能撤销当前世界的未应用设计');
  if(s.changes.slice(i+1).some(x=>!x.undone&&x.targetId===c.targetId))throw Error('该对象还有后续修改，请先撤销后续项');
  if(c.operation==='CHANGE_RELATION'){s.relations=s.relations.filter(r=>r.id!==c.targetId);if(c.before)s.relations.push(c.before);}
  else if(c.before)s.nodes[c.targetId]=c.before;else delete s.nodes[c.targetId];
  c.undone=true;checkWorld(s);return s;
}
export function applySelection(source,mode,ids=[]){
  if(!['current','selected','all'].includes(mode)||mode==='current'&&ids.length!==1||mode==='selected'&&!ids.length)throw Error('请选择需要处理的修改');
  const s=structuredClone(source),chosen=s.changes.filter(c=>!c.coordinateSpaceId&&!c.undone&&(mode==='all'?c.status==='PENDING':ids.includes(c.changeId)));
  if(mode!=='all'&&chosen.length!==new Set(ids).size)throw Error('选中的修改不存在或已撤销');
  for(const c of chosen)if(c.status==='PENDING'){c.status='CONFLICT';c.reason='当前版本没有此工程修改的适配器；未调用 AI，未写入 Godot';}
  return {state:s,result:{selected:chosen.map(c=>c.changeId),designOnly:chosen.filter(c=>c.status==='DESIGN_ONLY').length,conflicts:chosen.filter(c=>c.status==='CONFLICT').length,modelCalls:0,godotWrites:0,message:chosen.length?'设计已保存；无受支持的工程写入被执行':'没有待应用的工程修改'}};
}
