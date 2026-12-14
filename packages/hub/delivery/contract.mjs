import fs from 'node:fs';
import path from 'node:path';
import {hash,digest} from '../survivor/catalog.mjs';
import {isBasic} from '../platformer/basic/scope.mjs';
import {isBasic as isMetroidvania} from '../metroidvania/basic/identity.mjs';

export const supported = p => isMetroidvania(p)||isBasic(p)||['kokora.survivor.classic.basic@0.1.0-candidate.2','kokora.survivor.classic.basic@0.1.0-candidate.3'].some(k=>p?.enabledToolkits?.includes(k));
export function appliedVersion(p,state,sources){
  const d=state.draft,op=d?.application;
  if(state.conflict || (op && (op.phase!=='applied'||op.reread!=='PASS')))throw Error('游戏版本待核对，请先处理场景外部修改或未确认的应用');
  const pending=(d?.changes||[]).filter(c=>!c.undone&&c.status==='PENDING');
  return {projectId:p.projectId,canvasId:p.canvasId,sessionId:p.executorSessionId,rootPath:p.rootPath,
    sceneRef:'res://scenes/main.tscn',appliedRevision:op?.draftRevision??0,operationId:op?.operationId??'starter',
    engineFingerprint:state.facts.baseFingerprint,sourceFingerprint:digest(JSON.stringify(sources)),
    draftRevision:d?.revision??0,excludedDraft:pending.map(c=>c.changeId),sources};
}
// Only explicit runtime roots/extensions; never copy user credentials, sessions,
// addons, hidden metadata, caches or arbitrary project files into a game build.
export function runtimeSources(root,metroidvania=false){
  const base=fs.realpathSync(root),out={};
  function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name))){
    if(e.name.startsWith('.'))continue;
    const f=path.join(dir,e.name),rel=path.relative(base,f).replaceAll('\\','/');
    if(e.isSymbolicLink())throw Error('游戏源文件含链接，无法锁定安全构建版本');
    if(e.isDirectory()){walk(f);continue;}
    if(!/\.(gd|gdshader|gdshaderinc|tscn|tres|res|png|jpg|jpeg|webp|svg|wav|ogg|mp3|flac|json|uid|ttf|otf|cfg)$/i.test(e.name))continue;
    if(/auth|credential|secret|(^|[._-])key([._-]|$)/i.test(e.name))throw Error('运行目录含敏感文件名，停止导出');
    out[rel]=hash(f);
  }}
  for(const name of metroidvania?['rooms','visuals','semantic-assets','kokora/controls','addons/MetroidvaniaSystem/Scripts','addons/MetroidvaniaSystem/Nodes']:['scenes','scripts','config','assets','audio'])if(fs.existsSync(path.join(base,name)))walk(path.join(base,name));
  if(metroidvania){
    for(const name of fs.readdirSync(base).filter(f=>/\.(gd|uid)$/.test(f)))out[name]=hash(path.join(base,name));
    for(const name of ['main.tscn','content.json','MapData.txt','MetSysSettings.tres','visual-assets.json'])out[name]=hash(path.join(base,name));
    delete out['visuals/future_chest.png'];
  }
  if(fs.existsSync(path.join(base,'platformer-basic.json')))walk(path.join(base,'kokora/controls'));
  out['project.godot']=hash(path.join(base,'project.godot'));
  if(!out[metroidvania?'main.tscn':'scenes/main.tscn'])throw Error('游戏启动场景缺失');
  return Object.fromEntries(Object.entries(out).sort(([a],[b])=>a.localeCompare(b)));
}
export function assertFrozen(before,after){if(JSON.stringify(before)!==JSON.stringify(after))throw Error('已应用游戏版本发生外部变化，未启动或导出；请刷新核对');}
export function verifyArtifacts(dir,stem='SurvivorBasic'){
  if(!['SurvivorBasic','PlatformerBasic','MetroidvaniaBasic','KOKORAGame'].includes(stem))throw Error('未登记导出身份');
  return [stem+'.exe',stem+'.pck'].map(name=>{
    const f=path.join(dir,name);if(!fs.existsSync(f)||!fs.statSync(f).isFile()||fs.statSync(f).size===0)throw Error('游戏产物缺失或为空：'+name);
    return {name,path:f,bytes:fs.statSync(f).size,sha256:hash(f)};
  });
}
export function outputDirectory(base,projectRoot,buildId){
  if(typeof base!=='string'||!path.isAbsolute(base)||!fs.existsSync(base)||!fs.statSync(base).isDirectory())throw Error('请选择可访问的导出目录');
  const dest=fs.realpathSync(base),source=fs.realpathSync(projectRoot),rel=path.relative(source,dest);
  if(rel===''||(!rel.startsWith('..')&&!path.isAbsolute(rel)))throw Error('导出目录不能位于工程源码内');
  const f=path.join(dest,'KOKORA-Windows-'+buildId);if(fs.existsSync(f))throw Error('该构建目录已存在，未覆盖旧产物');return f;
}
