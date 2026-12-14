import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {atomicJson,readJson} from '../../settings/ownership.mjs';
import {readLevel,applyChangeSet,RESOURCE} from './adapter/service.mjs';
import {profile,modules,applyOperations,validateInstances} from './adapter/contract.mjs';
import {pending,delta,recordEdit,historyEdit,same} from './model.mjs';
import {layoutSpatial,sceneFacts} from './spatial.mjs';
import {levelScope,isPlatformer} from './basic/scope.mjs';

export const toolkitId='kokora.platformer.basic.gtc@0.1.0-dev.1';
export async function preparedIdentity(rootPath){
 const f=path.join(rootPath,'platformer-adapter.json');
 if(!fs.existsSync(f))return null;
 const p=readJson(f);
 if(!/^[a-z][a-z0-9-]{3,63}$/.test(p.project_id||''))throw Error('Platformer工程身份无效');
 const native=await readLevel({projectId:p.project_id,rootPath});
 if(native.observations.some(o=>o.result!=='APPLIED'))throw Error('Platformer工程事实未通过重读');
 return p.project_id;
}
const annotatedFacts=n=>n.facts.map(f=>({...f,module_size:n.modules.find(m=>m.instance_id===f.instance_id)?.size,decoration_scale:n.modules.find(m=>m.instance_id===f.instance_id)?.transform.scale.x||1}));
export function createPlatformer({bindings,reader=readLevel,writer=applyChangeSet}){
 function project(id){
  const p=bindings.get(id);
  if((p.status||'ACTIVE')!=='ACTIVE'||!isPlatformer(p))throw Error('当前工程未启用Platformer适配');
  return p;
 }
 function filename(p){
  const dir=path.join(p.rootPath,'.kokora');
  if(fs.existsSync(dir)&&fs.realpathSync(dir)!==dir)throw Error('草稿路径不安全');
  return path.join(dir,levelScope(p).draftFile);
 }
 function load(id){
  const p=project(id),d=readJson(filename(p));
  if(d.projectId!==id||d.canvasId!==p.canvasId||d.sceneIdentity!==levelScope(p).sceneIdentity||d.coordinateSpaceId!==levelScope(p).coordinateSpaceId||d.mappingMode!=='GODOT_2D_LOCAL')throw Error('草稿工程或场景身份失效');
  validateInstances(d.modules);validateInstances(d.applied);return {p,d};
 }
 function persist(p,d){
  const file=filename(p);fs.mkdirSync(path.dirname(file),{recursive:true});
  atomicJson(file,d);return snapshot(p,d);
 }
 function snapshot(p,d){
  if(d.spatial&&(d.spatial.room_id!==d.sceneIdentity||d.spatial.coordinate_space_id!==d.coordinateSpaceId||d.spatial.mapping_mode!==d.mappingMode))throw Error('Room空间身份失效');
  const spatial=layoutSpatial(d.spatial,d.modules);
  const scope=levelScope(p);if(scope.name&&spatial)spatial.display_name=scope.name;
  return {level:scope,levels:scope.levels||null,project:{projectId:p.projectId,canvasId:p.canvasId,name:p.name},draft:d,registry:modules,constraints:profile.scene_constraints,pending:pending(d),spatial,sceneFacts:spatial?sceneFacts(spatial,d.modules,modules):null};
 }
 function assertRevision(d,body){
  if(body.revision!==d.revision)throw Error('草稿版本已变化，请重新打开；不会覆盖新修改');
  if(['UNKNOWN','APPLYING'].includes(d.application?.state))throw Error('应用状态待核实，请先重新读取；不会自动重写');
 }
 return {
  async selectLevel(id,body){
   const p=project(id),catalog=JSON.parse(fs.readFileSync(path.join(p.rootPath,'platformer-adapter.json'))).levels;
   if(!catalog?.some(v=>v.id===body.levelId))throw Error('关卡未登记');
   const current=levelScope(p);
   if(body.fromLevel!==current.id)throw Error('当前关卡已变化');
   atomicJson(path.join(p.rootPath,'.kokora/platformer-active-level.json'),{projectId:id,levelId:body.levelId});
   return this.activate(id);
  },
  info(id){let p;try{p=project(id);}catch{return {supported:false};}return {supported:true,activated:fs.existsSync(filename(p)),profile:profile.profile_id};},
  state(id){const {p,d}=load(id);return snapshot(p,d);},
  asset(id,ref){
   const p=project(id);
   if(!Object.values(modules).some(m=>m.visual_ref===ref))throw Error('当前项目素材未登记');
   const f=path.join(p.rootPath,'assets',ref+'.png'),real=fs.realpathSync(f);
   if(!real.startsWith(fs.realpathSync(p.rootPath)+path.sep))throw Error('素材路径越界');
   const manifest=readJson(path.join(p.rootPath,'platformer-adapter.json'));
   const actual=crypto.createHash('sha256').update(fs.readFileSync(real)).digest('hex');
   if(actual!==manifest.immutable_files['assets/'+ref+'.png'])throw Error('登记素材已发生变化');
   return real;
  },
  async activate(id){
   const p=project(id);
   if(fs.existsSync(filename(p))){
    const {d}=load(id);
    // A persisted in-flight write cannot become an automatic retry after a runtime restart.
    if(d.application?.state==='APPLYING')return persist(p,{...d,application:{...d.application,state:'UNKNOWN',message:'上次应用中断，文件状态待核实；请重新读取，不会自动重写。'}});
    // Backfill only our saved facts, using fresh native readback. Never adopt changed modules.
    if(!d.spatial&&reader===readLevel){
     const n=await reader(p);
     if(n.fingerprint!==d.baseFingerprint||!same(n.modules,d.applied)||n.observations.some(o=>o.result!=='APPLIED'))throw Error('游戏文件已变化，请先重新读取；未覆盖草稿');
     return persist(p,{...d,spatial:n.spatial});
    }
    return snapshot(p,d);
   }
   const n=await reader(p);
   if(n.observations.some(o=>o.result!=='APPLIED'))throw Error('真实关卡事实无法确认');
   return persist(p,{projectId:id,canvasId:p.canvasId,sceneRef:"res://"+levelScope(p).scene,sceneIdentity:levelScope(p).sceneIdentity,coordinateSpaceId:levelScope(p).coordinateSpaceId,mappingMode:'GODOT_2D_LOCAL',width:n.spatial?.room_bounds.width||profile.scene_constraints.bounds[0],height:n.spatial?.room_bounds.height||profile.scene_constraints.bounds[1],revision:0,baseFingerprint:n.fingerprint,applied:n.modules,modules:n.modules,facts:annotatedFacts(n),spatial:n.spatial,undo:[],redo:[],view:null,application:{state:'SYNCED'},observedFrom:n.observed_from});
  },
  save(id,body){
   const {p,d}=load(id);assertRevision(d,body);
   if(Object.keys(body).some(k=>!['revision','operations','history','view','discard'].includes(k)))throw Error('草稿操作包含不支持的字段');
   let next=d;
   if(body.operations){
    next=recordEdit(d,applyOperations(d.modules,body.operations));next.revision++;
   }else if(body.history){
    if(!['UNDO','REDO'].includes(body.history))throw Error('草稿历史操作不支持');
    next=historyEdit(d,body.history);validateInstances(next.modules);next.revision++;
   }else if(body.discard){
    next={...d,modules:structuredClone(d.applied),undo:[],redo:[],revision:d.revision+1};
   }else if(body.view){
    const v=body.view;
    if(Object.keys(v).some(k=>!['viewport','selected'].includes(k))||!Array.isArray(v.selected)||v.selected.some(x=>!d.modules.some(m=>m.instance_id===x))||!['x','y','k'].every(k=>Number.isFinite(v.viewport?.[k]))||v.viewport.k<.01||v.viewport.k>10)throw Error('画布视图无效');
    next={...d,view:v}; // View/selection never increments the design revision.
   }else throw Error('草稿操作为空');
   if(body.operations||body.history||body.discard)next.application={state:pending(next).length?'PENDING':'SYNCED'};
   return persist(p,next);
  },
  async apply(id,body){
   const {p,d}=load(id);assertRevision(d,body);
   if(!['current','selected','all'].includes(body.mode))throw Error('请选择明确应用范围');
   const ids=body.mode==='all'?pending(d):(body.ids||[]);
   if(!ids.length||new Set(ids).size!==ids.length||ids.some(x=>!pending(d).includes(x))||body.mode==='current'&&ids.length!==1)throw Error('应用范围已失效，请重新选择');
   const operations=delta(d,ids);
   if(operations.length>16)throw Error('本次变化超过16步，请分组选中应用');
   // Full candidate validates before native writes; each partial scope must also stand alone.
   applyOperations(d.applied,operations);
   const frozen={id:'pc-'+crypto.randomUUID(),project_id:id,scene_identity:d.sceneIdentity,coordinate_space_id:d.coordinateSpaceId,source_fingerprint:d.baseFingerprint,operations};
   persist(p,{...d,application:{state:'APPLYING',change:frozen}});
   let result;
   try{result=await writer(p,frozen);}
   catch(e){
    const blocked=/Godot editor\/play\/unknown process is present/.test(e.message);
    const state=blocked?'BLOCKED_BY_GODOT_PROCESS':/fingerprint|source changed/i.test(e.message)?'EXTERNAL_CHANGE':'NOT_APPLIED';
    return persist(p,{...d,application:{state,message:blocked?'Godot 正在运行或打开。关闭全部 Godot 窗口后，即可重试应用；草稿已保留。':state==='EXTERNAL_CHANGE'?'游戏文件发生外部修改。请重新读取核对；不会覆盖新内容。':'更改未应用，草稿已保留。请查看开发者详情。',errorClass:e.code||'VALIDATION_FAILED',detail:e.message}});
   }
   if(result.status!=='APPLIED')return persist(p,{...d,application:{state:'UNKNOWN',message:'文件状态待核实，请重新读取；不会自动重写或回滚。',change:frozen,result}});
   let n;try{n=await reader(p);}catch(e){return persist(p,{...d,application:{state:'UNKNOWN',message:'写入后重读未确认；请重新读取。',change:frozen,result}});}
   const expected=applyOperations(d.applied,operations);
   if(!same(n.modules,expected)||n.observations.some(o=>o.result!=='APPLIED'))return persist(p,{...d,application:{state:'UNKNOWN',change:frozen,result,message:'引擎重读不一致；请重新核对。'}});
   return persist(p,{...d,revision:d.revision+1,baseFingerprint:n.fingerprint,applied:n.modules,facts:annotatedFacts(n),spatial:n.spatial,undo:[],redo:[],application:{state:pending({...d,applied:n.modules}).length?'PENDING':'SYNCED',result}});
  },
  async reconcile(id,body){
   const {p,d}=load(id);
   if(body.revision!==d.revision)throw Error('草稿版本已变化');
   const n=await reader(p);
   if(n.observations.some(o=>o.result!=='APPLIED'))throw Error('真实场景状态尚不能确认');
   if(same(n.modules,d.applied))return persist(p,{...d,baseFingerprint:n.fingerprint,spatial:n.spatial,facts:annotatedFacts(n),application:{state:pending(d).length?'PENDING':'SYNCED',readback:'NOT_APPLIED'}});
   if(d.application?.change){
    const expected=applyOperations(d.applied,d.application.change.operations);
    if(same(expected,n.modules))return persist(p,{...d,revision:d.revision+1,baseFingerprint:n.fingerprint,applied:n.modules,facts:annotatedFacts(n),spatial:n.spatial,undo:[],redo:[],application:{state:pending({...d,applied:n.modules}).length?'PENDING':'SYNCED',readback:'APPLIED'}});
   }
   if(body.adopt===true)return persist(p,{...d,revision:d.revision+1,baseFingerprint:n.fingerprint,applied:n.modules,modules:n.modules,facts:annotatedFacts(n),spatial:n.spatial,undo:[],redo:[],application:{state:'SYNCED',readback:'EXTERNAL_CHANGE_ADOPTED'}});
   return persist(p,{...d,application:{state:'EXTERNAL_CHANGE',message:'场景存在外部更改。请明确以游戏为准刷新；当前草稿已保留。',readback:'APPLIED_EXTERNAL'}});
  }
 };
}
