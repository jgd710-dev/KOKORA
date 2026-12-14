// Reuse the installed package index and project asset pool. No new registry.
import fs from 'node:fs';import path from 'node:path';
import {importAssets} from './assets/import.mjs';
import {personalAssetStore} from './assets/personal-work.mjs';
import {configGate} from '../settings/ownership.mjs';
import {assertProjectIdentity,godotExecutable} from './access.mjs';
export function createHubImports({root,hub,bindings,locations,importer=importAssets}) {
 const pending=new Map();
 return {
  async preflight(body){
   if(!['resources','assets','toolkit'].includes(body.kind)||!(Buffer.isBuffer(body.archive)||body.archive?.[Symbol.asyncIterator]||typeof body.data==='string'))throw Error('HUB_IMPORT_INVALID');
   const result=await hub.packages.preflight(body.archive||Buffer.from(body.data,'base64'),{operationId:body.operationId});
   try {
    const m=result.manifest;
    // Current installer supports the existing reviewed 0.1.0 game-package standard.
    if(m.packageType==='asset_pack'){
     if(!['assets','resources'].includes(body.kind))throw Error('HUB_ASSET_PACK_NOT_TOOLKIT');
    } // Existing manifest validator owns engine/type compatibility; no genre-specific install gate.
    if(body.kind==='resources'&&m.packageType!=='asset_pack')throw Error('HUB_RESOURCE_PACKAGE_REQUIRED');
    if(['assets','resources'].includes(body.kind)&&!m.assets?.length)throw Error('HUB_ASSET_PACK_EMPTY');
    for(const skill of m.skills||[]){const ref=skill.ref||`${m.starter}/.opencode/skills/${skill.id}/SKILL.md`;if(!result.size.refs.includes(ref))throw Error('HUB_SKILL_MISSING');}
    pending.set(result.token,{kind:body.kind,resourceContent:result.resourceContent});
    return {...result,kind:body.kind,packageType:m.packageType||'toolkit',compatibility:'NOT_ENGINE_TESTED',note:'仅校验包身份和文件完整性，不自动接入当前工程、不执行脚本。'};
   }catch(e){await hub.packages.cancel(result.token);throw e;}
  },
  async install(body){
   const item=pending.get(body.token);if(!item)throw Error('PREFLIGHT_EXPIRED');
   // Join an in-flight confirmation. A busy configuration lock has not consumed
   // the package service's verified staging, so retain its ticket for retry.
   if(item.installing)return item.installing;
   item.installing=configGate(root,async()=>{item.consumed=true;return {installed:await hub.packages.install(body.token),engine:await hub.engine(),compatibility:'NOT_ENGINE_TESTED',projectChanged:false,resourceContent:item.resourceContent,libraryScope:'WORKSPACE'};});
   try{return await item.installing;}
   finally{if(item.consumed)pending.delete(body.token);else delete item.installing;}
  },
  status(body){return hub.packages.progress(body.token);},
  async cancel(body){const result=await hub.packages.cancel(body.token);if(!result.cancelling&&!result.committing)pending.delete(body.token);return result;},
  async local(body,action='import'){
   const p=bindings.get(body.projectId);assertProjectIdentity(p,body);
   if(fs.realpathSync(p.rootPath).toLowerCase()!==path.resolve(p.rootPath).toLowerCase())throw Error('HUB_UNSAFE_PROJECT_LINK');
   if(!fs.existsSync(path.join(locations(p.projectId).dir,'hub/opencode.process.json')))throw Error('HUB_PROJECT_NOT_OPTED_IN');
   const statuses=await fetch('http://127.0.0.1:'+locations(p.projectId).executorPort+'/session/status',{signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)throw Error('HUB_EXECUTOR_UNAVAILABLE');return r.json();});
   if(Object.values(statuses).some(s=>s.type!=='idle'))throw Error('HUB_TASK_ACTIVE');
   const before=JSON.stringify(p);
   return await configGate(root,async()=>{
    if(JSON.stringify(bindings.get(p.projectId))!==before)throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
    for(const dir of ['.kokora','semantic-assets']){const f=path.join(p.rootPath,dir);if(fs.existsSync(f)&&fs.realpathSync(f).toLowerCase()!==path.resolve(f).toLowerCase())throw Error('HUB_UNSAFE_PROJECT_LINK');}
    if(body.mode&&body.mode!=='assets')throw Error('HUB_IMPORT_INVALID');
    const engine={consoleExecutable:godotExecutable.replace('_win64.exe','_win64_console.exe'),recordState:locations(p.projectId).dir};
    if(action!=='import'){
     const store=personalAssetStore(p,engine);
     if(action==='undo')await store.undoLast(body.receiptId);
     const r=await store.status();
     return {projectId:p.projectId,revision:r.snapshot.revision,recovery:r.recovery,receiptId:r.receiptId,assets:r.snapshot.data.assets.length,imports:r.snapshot.data.imports.length,gameplayChanged:false};
    }
    const records=await importer(p,{files:body.files,mode:'assets'},engine);
    return {imported:records.map(a=>({assetId:a.assetId,displayName:a.displayName})),metadata:records.metadata,projectId:p.projectId,gameplayChanged:false};
   });
  },
  async 'local-status'(body){return this.local(body,'status');},
  async 'local-undo'(body){return this.local(body,'undo');}
 };
}
