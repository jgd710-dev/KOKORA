import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';
import {hash,config} from './config.mjs';
const exec=promisify(execFile);
import {validateLayout,validateScenePlan,editLayout,undoLayout,layoutDelta} from './scene-layout-contract.mjs';
import {requireReloadAdapter,reloadAppliedScene} from './scene-layout-reload.mjs';
const read=f=>JSON.parse(fs.readFileSync(f,'utf8'));
function resource(p,ref){
  if(typeof ref!=='string'||!/^res:\/\/[\w/.-]+$/.test(ref)||ref.includes('..'))throw Error('资源路径无效');
  const f=path.join(p.rootPath,ref.slice(6)),rel=path.relative(fs.realpathSync(p.rootPath),fs.realpathSync(f));
  if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('资源超出当前工程');return f;
}
export function layoutProfile(p){
  const f=path.join(p.rootPath,'workbench-scene-layout.json');if(!fs.existsSync(f))return null;
  resource(p,'res://workbench-scene-layout.json');const s=read(f);
  if(s.profileId!=='kokora-scene-layout-r7@0.1.0'||s.modules.length>32)throw Error('场景布局配置不受支持');
  for(const m of s.modules){resource(p,m.godotResourceRef);resource(p,m.thumbnailRef);}
  return {...s,profileHash:hash(f)};
}
export function layoutAsset(p,id,dir){const imported=fs.existsSync(path.join(dir,'world-design.json'))?Object.values(read(path.join(dir,'world-design.json')).sceneLayouts||{}).flatMap(l=>l.modules):[];const m=[...(layoutProfile(p)?.modules||[]),...imported].find(m=>m.moduleId===id);if(!m)throw Error('模块不存在');return {file:resource(p,m.thumbnailRef),type:m.thumbnailRef.endsWith('.png')?'image/png':'image/svg+xml'};}
export function scenePlacements(scene){
  return scene.nodes.filter(n=>n.properties['metadata/kokora_placement']).map(n=>{
    const placementId=n.properties['metadata/kokora_placement'],moduleId=n.properties['metadata/kokora_module'];
    if(n.nodePath!==placementId)throw Error('场景对象身份发生外部变化，请人工核对');
    return {placementId,moduleId,x:n.properties.position?.x||0,y:n.properties.position?.y||0};
  });
}
// A bounded text delta preserves unselected nodes and all existing file sections byte-for-byte.
// Native Godot independently reads before/after. No general .tscn parser or scene reconstruction.
export function patchSceneText(text,layout,delta){
  let output=text;
  for(const d of delta){
    const name=d.targetId;if(!/^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(name))throw Error('不安全对象身份');
    const re=new RegExp('\\[node name="'+name+'"[^\\n]*\\]\\r?\\n[\\s\\S]*?(?=\\n\\[|$)','g');
    const blocks=[...output.matchAll(re)];
    if(d.before){
      if(blocks.length!==1||!blocks[0][0].includes(`metadata/kokora_placement = "${name}"`))throw Error('目标对象不是已核验的受管理实例');
      if(!blocks[0][0].split('\n')[0].includes('parent="."'))throw Error('对象父级已变化');
    }else if(blocks.length||output.includes(`[node name="${name}"`))throw Error('同名对象已存在，不按名称覆盖');
    if(d.kind==='REMOVE'){output=output.replace(re,'');continue;}
    const m=layout.modules.find(m=>m.moduleId===d.after.moduleId);if(!m)throw Error('模块不存在');
    const extId='r7_'+m.moduleId;
    if(!/^[\w]+$/.test(extId)||!/^res:\/\/[\w/.-]+\.tscn$/.test(m.godotResourceRef))throw Error('模块资源身份无效');
    if(!output.includes(`id="${extId}"`)){
      const at=output.indexOf('[node ');if(at<0)throw Error('场景根不存在');
      output=output.slice(0,at)+`[ext_resource type="PackedScene" path="${m.godotResourceRef}" id="${extId}"]\n\n`+output.slice(at);
    }else if(!output.includes(`[ext_resource type="PackedScene" path="${m.godotResourceRef}" id="${extId}"]`))throw Error('资源引用冲突');
    if(d.kind==='MOVE'){
      const original=blocks[0][0],line=`position = Vector2(${d.after.x}, ${d.after.y})`;
      const moved=/^position = .*$/m.test(original)?original.replace(/^position = .*$/m,line):original.replace(/\n/,'\n'+line+'\n');
      output=output.replace(re,()=>moved);
    }else{
      const block=`[node name="${name}" parent="." instance=ExtResource("${extId}")]\nposition = Vector2(${d.after.x}, ${d.after.y})\nmetadata/kokora_placement = "${name}"\nmetadata/kokora_module = "${m.moduleId}"\n`;
      output=d.before?output.replace(re,()=>block):output.trimEnd()+'\n\n'+block;
    }
  }
  // load_steps is a Godot hint, not an identity; reflect added resource references.
  output=output.replace(/load_steps=\d+/,`load_steps=${[...output.matchAll(/^\[(?:ext_resource|sub_resource) /gm)].length+1}`);
  return output;
}
export async function sceneLayoutRoute({p,dir,s,action,body,save,readScene,editorStatus}){
  const profile=layoutProfile(p);if(!profile)throw Error('此 Toolkit 工程未启用场景布局');
  const taskScope=['scene-plan-context','scene-propose'].includes(action)?read(path.join(dir,'godot-task.json')).world?.scopeId:null;
  const scope=s.nodes[taskScope||body.scopeId||s.active],ref=scope?.binding?.sceneRef;
  if(!ref||!profile.scenes.includes(ref))throw Error('当前地点没有有效且受支持的真实场景绑定');
  s.sceneLayouts??={};let layout=s.sceneLayouts[scope.id];
  if(!layout){
    const scene=await readScene(p,ref);if(scene.inherited||scene.truncated)throw Error('当前场景超出轻量布局支持范围');
    layout={projectId:p.projectId,sceneRef:ref,coordinateSpaceId:'scene_'+crypto.createHash('sha256').update(p.projectId+ref).digest('hex').slice(0,24),mappingMode:'GODOT_2D_LOCAL',width:profile.width,height:profile.height,grid:profile.grid,snap:true,showGrid:true,modules:profile.modules,profileHash:profile.profileHash,sourceFingerprint:scene.sourceHash,placements:scenePlacements(scene),lastAppliedSceneLayout:scenePlacements(scene),changes:[],revision:0,view:null};
    validateLayout(layout);s.sceneLayouts[scope.id]=layout;save(dir,s,false);
  }
  if(layout.projectId!==p.projectId||layout.sceneRef!==ref||layout.profileHash!==profile.profileHash)throw Error('场景布局身份或模块配置已变化');
  // Reuse the world ChangeSet ledger, scoped by explicit coordinateSpaceId.
  layout.changes=s.changes.filter(c=>c.coordinateSpaceId===layout.coordinateSpaceId);
  const persist=(next=layout,design=true)=>{
    next.revision++;s.changes=[...s.changes.filter(c=>c.coordinateSpaceId!==next.coordinateSpaceId),...next.changes];
    s.sceneLayouts[scope.id]=next;save(dir,s,design);return next;
  };
  if(action==='scene-state')return layout;
  if(action==='scene-plan-context'||action==='scene-propose'){
    const task=read(path.join(dir,'godot-task.json')),result=read(path.join(dir,'result.json')),c=task.world?.sceneLayout;
    if(!c||task.cancelled||result.status!=='running'||task.turn!==result.turn||task.projectId!==p.projectId||task.sessionId!==p.executorSessionId||c.sceneRef!==ref||c.coordinateSpaceId!==layout.coordinateSpaceId||c.revision!==layout.revision||c.sourceFingerprint!==layout.sourceFingerprint)throw Error('没有匹配的冻结场景任务');
    if(hash(resource(p,ref))!==layout.sourceFingerprint)throw Error('场景发生外部修改，请同步');
    if(action==='scene-plan-context')return {projectId:p.projectId,sceneRef:ref,coordinateSpaceId:layout.coordinateSpaceId,mappingMode:layout.mappingMode,bounds:{width:layout.width,height:layout.height},grid:layout.grid,modules:layout.modules.map(({moduleId,displayName,category,role,bounds})=>({moduleId,displayName,category,role,bounds})),placements:layout.placements,rules:'Only propose registered module placements using scene_propose_plan. No direct file/scene writes. Coordinates are top-left in scene local pixels. One spawn; no marker overlap. User must apply. Never claim VERIFIED.'};
    for(const placement of validateScenePlan(layout,body.plan))layout=editLayout(layout,'ADD_INSTANCE',placement,crypto.randomUUID());
    persist(layout);return {status:'DESIGN_ONLY',placements:body.plan.placements,modelWrites:0,message:'场景设计已提交，等待用户调整和应用；没有写入 Godot。'};
  }
  if(body.revision!==layout.revision)throw Error('场景设计已更新，请刷新');
  if(action==='scene-import'){
    if(typeof body.sourcePath!=='string'||!path.isAbsolute(body.sourcePath)||path.extname(body.sourcePath).toLowerCase()!=='.png')throw Error('请选择本机 PNG 完整路径');
    const file=fs.realpathSync(body.sourcePath),stat=fs.statSync(file);if(!stat.isFile()||stat.size>8*1024*1024||stat.size<24)throw Error('PNG 大小无效或超过 8MB');
    const data=fs.readFileSync(file);if(data.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('文件不是 PNG');
    const width=data.readUInt32BE(16),height=data.readUInt32BE(20);if(!width||!height||width>layout.width||height>layout.height)throw Error('图片尺寸超出当前轻量场景');
    const digest=crypto.createHash('sha256').update(data).digest('hex'),moduleId='png2_'+digest.slice(0,16),projectAssetRef=`res://r7_imports/${moduleId}.png`,godotResourceRef=`res://r7_imports/${moduleId}.tscn`;
    const destination=path.join(p.rootPath,'r7_imports');fs.mkdirSync(destination,{recursive:true});const rel=path.relative(fs.realpathSync(p.rootPath),fs.realpathSync(destination));if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('导入目录超出当前工程');
    const png=path.join(destination,moduleId+'.png'),scene=path.join(destination,moduleId+'.tscn');
    if(fs.existsSync(png)&&hash(png)!==digest)throw Error('导入资源身份冲突');if(!fs.existsSync(png))fs.writeFileSync(png,data,{flag:'wx'});
    const textureRef=`res://r7_imports/${moduleId}.res`;
    if(!fs.existsSync(path.join(destination,moduleId+'.res')))await exec(config().consoleExecutable,['--headless','--path',p.rootPath,'--script',fileURLToPath(new URL('./scene-png-import.gd',import.meta.url)),'--',projectAssetRef,textureRef],{windowsHide:true,timeout:20000});
    const text=`[gd_scene load_steps=3 format=3]\n\n[ext_resource type="Image" path="${textureRef}" id="pixels"]\n\n[sub_resource type="ImageTexture" id="image"]\nimage = ExtResource("pixels")\n\n[node name="ImportedImage" type="Node2D"]\n\n[node name="Image" type="Sprite2D" parent="."]\ntexture = SubResource("image")\ncentered = false\n`;
    if(fs.existsSync(scene)&&fs.readFileSync(scene,'utf8')!==text)throw Error('导入模块已有外部修改');if(!fs.existsSync(scene))fs.writeFileSync(scene,text,{flag:'wx'});
    if(!layout.modules.some(m=>m.moduleId===moduleId))layout.modules.push({moduleId,displayName:path.basename(file),category:'environment',role:'decoration',thumbnailRef:projectAssetRef,sourceType:'PackedScene',godotResourceRef,allowedSceneTypes:['fixture_2d'],bounds:{width,height},supportsRotation:false,supportsFlip:false,sourcePath:file,sourceAssetRef:file,projectAssetRef,assetType:'image/png',projectId:p.projectId,usage:'scene-decoration',sourceHash:digest});
    return persist();
  }
  if(action==='scene-view'){
    if(body.view!==undefined){const v=body.view;if(!v||![v.viewport?.x,v.viewport?.y,v.viewport?.k].every(Number.isFinite)||v.viewport.k<=0||v.viewport.k>10||!Array.isArray(v.selection))throw Error('场景视图无效');layout.view=v;}
    if(body.snap!==undefined){if(typeof body.snap!=='boolean')throw Error('吸附设置无效');layout.snap=body.snap;}
    if(body.showGrid!==undefined){if(typeof body.showGrid!=='boolean')throw Error('网格设置无效');layout.showGrid=body.showGrid;}
    return persist(layout,false);
  }
  if(action==='scene-edit')return persist(editLayout(layout,body.operation,body.args,crypto.randomUUID()));
  if(action==='scene-undo')return persist(undoLayout(layout,body.changeId));
  if(action==='scene-verify'){
    const live=await editorStatus(p,true),actual=await readScene(p,ref);
    if(body.confirmed!==true||!live.is_playing||live.current_scene!==ref||live.unsaved_scenes.length||actual.sourceHash!==layout.sourceFingerprint||layout.externalChange||layout.changes.some(c=>!c.undone&&c.status==='PENDING'))throw Error('请先应用全部设计、运行当前场景并核对真实画面；无法确认时保持已应用');
    for(const c of layout.changes)if(!c.undone&&c.status==='APPLIED')c.status='VERIFIED';
    layout.verification={sourceFingerprint:actual.sourceHash,observedAt:new Date().toISOString(),basis:'independent_reread_and_operator_graphical_confirmation'};return persist();
  }
  if(action==='scene-sync'){
    const actual=await readScene(p,ref);
    if(actual.sourceHash!==layout.sourceFingerprint){
      layout.verification=null;for(const c of layout.changes)if(c.status==='VERIFIED')c.status='APPLIED';
      layout.externalChange=true;for(const c of layout.changes)if(!c.undone&&c.status==='PENDING')c.status='CONFLICT';
      if(body.acceptGodot===true){const positions=scenePlacements(actual);validateLayout(layout,positions);layout.placements=positions;layout.lastAppliedSceneLayout=positions;layout.sourceFingerprint=actual.sourceHash;layout.externalChange=false;for(const c of layout.changes)if(c.status==='CONFLICT')c.undone=true;}
      return persist();
    }return layout;
  }
  if(action==='scene-apply'){
    if(layout.externalChange)throw Error('场景发生外部修改；请先明确以 Godot 为准');
    const actual=await readScene(p,ref),live=await editorStatus(p,true);
    if(live.unsaved_scenes.length||live.current_scene!==ref||live.is_playing)throw Error('请停止试玩，并确认目标场景已保存且在编辑器中打开');
    requireReloadAdapter(p);
    if(actual.sourceHash!==layout.sourceFingerprint)throw Error('场景发生外部修改，未写入；请同步');
    const {delta,targets,placements}=layoutDelta(layout,body.mode,body.ids);
    for(const d of delta)if(d.before){const n=actual.nodes.find(n=>n.nodePath===d.targetId);if(!n||n.properties['metadata/kokora_placement']!==d.targetId||n.properties['metadata/kokora_module']!==d.before.moduleId||n.definitionRef!==layout.modules.find(m=>m.moduleId===d.before.moduleId)?.godotResourceRef)throw Error('目标实例身份已变化，禁止同名盲写');}
    if(!delta.length){for(const c of layout.changes)if(!c.undone&&targets.includes(c.targetId)&&c.status==='PENDING')c.status='APPLIED';persist();return {layout,result:{writes:0,message:'设计与已保存场景一致，无需写入'}};}
    const file=resource(p,ref),text=fs.readFileSync(file,'utf8'),next=patchSceneText(text,layout,delta);
    for(const m of layout.modules)resource(p,m.godotResourceRef);
    const latest=await editorStatus(p,true);if(latest.unsaved_scenes.length||latest.current_scene!==ref||latest.is_playing||hash(file)!==actual.sourceHash)throw Error('写入前状态已变化，已停止');
    const evidence={projectId:p.projectId,sceneRef:ref,coordinateSpaceId:layout.coordinateSpaceId,before:actual.sourceHash,delta,phase:'write_dispatched'};
    fs.writeFileSync(path.join(dir,'scene-layout-operation.json'),JSON.stringify(evidence));
    // Synchronous CAS + rename. Unknown reread results remain APPLIED and are not retried.
    fs.writeFileSync(file+'.kokora-r7.tmp',next);if(hash(file)!==actual.sourceHash)throw Error('写入竞争，保留临时结果供核对');fs.renameSync(file+'.kokora-r7.tmp',file);
    layout.sourceFingerprint=hash(file);layout.lastAppliedSceneLayout=placements;layout.verification=null;
    for(const c of layout.changes)if(!c.undone&&targets.includes(c.targetId)&&c.status==='PENDING')c.status='APPLIED';persist();
    const after=await readScene(p,ref),positions=scenePlacements(after);
    const sorted=v=>JSON.stringify([...v].sort((a,b)=>a.placementId.localeCompare(b.placementId)).map(p=>[p.placementId,p.moduleId,p.x,p.y]));
    if(sorted(positions)!==sorted(placements))throw Error('文件已写入，但独立重读不一致；请核对，禁止自动重试');
    const editorReload=await reloadAppliedScene(p,ref,after.sourceHash);if(sorted(editorReload.placements)!==sorted(placements))throw Error('磁盘已应用，但编辑器重载位置不一致；请核对');
    evidence.editorReload=editorReload;
    evidence.after=after.sourceHash;evidence.phase='independent_reread';fs.writeFileSync(path.join(dir,'scene-layout-operation.json'),JSON.stringify(evidence));
    return {layout,result:{writes:1,delta,independentReread:true,message:'已应用并独立重读；图形试玩尚待核验'}};
  }
  throw Error('未知场景布局操作');
}
