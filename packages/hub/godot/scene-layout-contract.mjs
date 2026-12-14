// Explicit scene-local projection only. Never accepts R6 world coordinates.
export const sceneOperations=['ADD_INSTANCE','MOVE_INSTANCE','REMOVE_INSTANCE','DUPLICATE_INSTANCE','REPLACE_ASSET'];
const id=v=>typeof v==='string'&&/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(v);
export function validateLayout(layout,placements=layout.placements){
  if(layout.mappingMode!=='GODOT_2D_LOCAL'||!layout.projectId||!layout.sceneRef||!layout.coordinateSpaceId)throw Error('场景坐标身份无效');
  if(!Number.isFinite(layout.width)||!Number.isFinite(layout.height)||layout.width<=0||layout.height<=0||![16,32].includes(layout.grid))throw Error('场景范围或网格无效');
  if(!Array.isArray(placements)||placements.length>64)throw Error('轻量场景最多支持 64 个对象');
  const seen=new Set();let spawn=0;const markers=[];
  for(const p of placements){
    if(Object.keys(p).some(k=>!['placementId','moduleId','x','y'].includes(k))||!id(p.placementId)||seen.has(p.placementId))throw Error('对象身份重复或包含未授权字段');
    seen.add(p.placementId);const m=layout.modules.find(m=>m.moduleId===p.moduleId);if(!m)throw Error('模块不存在');
    const b=m.bounds;if(!b||![p.x,p.y,b.width,b.height].every(Number.isFinite)||p.x<0||p.y<0||p.x+b.width>layout.width||p.y+b.height>layout.height)throw Error('对象超出场景范围');
    if(m.role==='spawn'&&++spawn>1)throw Error('此测试场景只允许一个玩家出生点');
    if(['spawn','exit'].includes(m.role))markers.push({...p,...b});
  }
  for(let i=0;i<markers.length;i++)for(let j=i+1;j<markers.length;j++){
    const a=markers[i],b=markers[j];if(a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y)throw Error('重要逻辑标记不能重叠');
  }
  return placements;
}
export function validateScenePlan(layout,plan){
  if(!plan||Object.keys(plan).some(k=>k!=='placements')||!Array.isArray(plan.placements)||!plan.placements.length||plan.placements.length>12)throw Error('方案必须包含 1–12 个已注册模块');
  validateLayout(layout,[...layout.placements,...plan.placements]);return structuredClone(plan.placements);
}
export function editLayout(source,operation,args,changeId){
  if(!sceneOperations.includes(operation))throw Error('不支持的场景设计操作');
  const s=structuredClone(source),before=s.placements.find(p=>p.placementId===args.placementId)||null;
  let after;
  if(operation==='ADD_INSTANCE'){
    if(before)throw Error('对象已存在');after={placementId:args.placementId,moduleId:args.moduleId,x:args.x,y:args.y};
  }else{
    if(!before)throw Error('目标失效，请刷新或重新选择');
    if(operation==='REMOVE_INSTANCE')after=null;
    if(operation==='MOVE_INSTANCE')after={...before,x:args.x,y:args.y};
    if(operation==='REPLACE_ASSET')after={...before,moduleId:args.moduleId};
    if(operation==='DUPLICATE_INSTANCE'){
      after={...before,placementId:args.newPlacementId,x:args.x,y:args.y};
      if(s.placements.some(p=>p.placementId===after.placementId))throw Error('复制身份已存在');
    }
  }
  const duplicate=operation==='DUPLICATE_INSTANCE',targetId=after?.placementId||before.placementId;
  if(!duplicate)s.placements=s.placements.filter(p=>p.placementId!==targetId);
  if(after)s.placements.push(after);validateLayout(s);
  s.changes.push({changeId,scopeId:s.coordinateSpaceId,projectId:s.projectId,sceneRef:s.sceneRef,coordinateSpaceId:s.coordinateSpaceId,targetId,moduleId:after?.moduleId||before.moduleId,operation,before:duplicate?null:before,after,sourceFingerprint:s.sourceFingerprint,gameImpact:'GODOT_2D_LOCAL',status:'PENDING'});
  return s;
}
export function undoLayout(source,changeId){
  const s=structuredClone(source),i=s.changes.findIndex(c=>c.changeId===changeId),c=s.changes[i];
  if(!c||c.undone||c.status!=='PENDING'||s.changes.slice(i+1).some(n=>!n.undone&&n.targetId===c.targetId))throw Error('只能撤销此对象最后一条未应用设计');
  s.placements=s.placements.filter(p=>p.placementId!==c.targetId);if(c.before)s.placements.push(c.before);c.undone=true;validateLayout(s);return s;
}
export function layoutDelta(layout,mode,ids=[]){
  if(!['current','selected','all'].includes(mode)||mode==='current'&&ids.length!==1||mode==='selected'&&!ids.length)throw Error('请选择待应用修改');
  const pending=layout.changes.filter(c=>!c.undone&&c.status==='PENDING');
  const chosen=mode==='all'?pending:pending.filter(c=>ids.includes(c.changeId));
  if(mode!=='all'&&chosen.length!==new Set(ids).size)throw Error('修改已失效');
  // Apply the current design of chosen objects; do not replay obsolete intermediate drags.
  const targets=new Set(chosen.map(c=>c.targetId)),delta=[];
  for(const targetId of targets){
    const before=layout.lastAppliedSceneLayout.find(p=>p.placementId===targetId)||null,after=layout.placements.find(p=>p.placementId===targetId)||null;
    if(JSON.stringify(before)===JSON.stringify(after))continue;
    delta.push({kind:!before?'ADD':!after?'REMOVE':before.moduleId!==after.moduleId?'REPLACE':'MOVE',targetId,before,after});
  }
  const merged=layout.lastAppliedSceneLayout.filter(p=>!targets.has(p.placementId));for(const targetId of targets){const p=layout.placements.find(p=>p.placementId===targetId);if(p)merged.push(p);}validateLayout(layout,merged);
  return {delta,targets:[...targets],placements:merged};
}
