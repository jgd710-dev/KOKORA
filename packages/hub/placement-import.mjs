// P4a S6: make a build-tray item placeable. A thin layer over the P3-2 import (createAgentAssets().importAssets); no second importer.
//  - package items: copied with their dependency closure only when the project does not already hold a verified, Godot-imported copy
//    (receipt in .kokora/assets.json + file hash + .import sidecar + cache file). Nothing to import = Godot is not started at all.
//  - several items of one package go to ONE importAssets call (one Godot import run + P3-2's one load check).
//  - project items (personal / already imported) are referenced in place and never copied.
// Static single images only: animated or scene-backed items are refused BEFORE anything is copied.
// Returns, per item, what the scene patch needs: {res, textureUid, size}. Failures carry a code and a plain reason; nothing is retried.
import {loadPrefabMap,prefabView} from './prefab-map.mjs';
import {customBlock,purposeIdOf} from './asset-purposes.mjs';
import {traySourceKey} from './build-tray-key.mjs';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {execFile} from 'node:child_process';import {promisify} from 'node:util';

const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const NOT_STATIC_TYPES=['ENEMY','BOSS','PLAYER','VFX','HUD','AUDIO','SCENE_PRESET','NPC'];
export const MAX_PLACEABLE_EDGE=2048;
const reasons={
 ITEM_INVALID:'栏里的这一格内容无效。',PACKAGE_UNAVAILABLE:'素材包不可用（可能已卸载），已放进工程的素材不受影响。',ASSET_NOT_FOUND:'素材包里找不到这个素材。',
 NOT_STATIC_IMAGE:'动画、特效或带场景的素材暂不支持放入场景。',TOO_LARGE:'图片尺寸超过限制，无法放置。',PROJECT_FILE_MISSING:'工程里找不到这个素材文件。',
 PROJECT_FILE_CHANGED:'素材文件已变化，请重新导入。',NOT_IMPORTED:'这个素材还没有被 Godot 导入，请先导入后再放置。',IMPORT_FAILED:'导入失败，场景没有被改动。'
};
const fail=(code,extra={})=>Object.assign(Error(code),{code,reason:reasons[code]||code,...extra});

function pngSize(file){const fd=fs.openSync(file,'r');try{const b=Buffer.alloc(24);fs.readSync(fd,b,0,24,0);if(b.subarray(1,4).toString()!=='PNG')return null;return [b.readUInt32BE(16),b.readUInt32BE(20)];}finally{fs.closeSync(fd);}}
const underProject=(root,rel)=>{const full=path.resolve(root,rel),r=path.relative(path.resolve(root),full);return !r.startsWith('..')&&!path.isAbsolute(r)?full:null;};
// Sidecar facts: the uid and whether every cache file it points to exists (that is what "Godot has imported it" means on disk).
function importFacts(root,rel){
 const side=underProject(root,rel+'.import');if(!side||!fs.existsSync(side))return {imported:false};
 const text=fs.readFileSync(side,'utf8'),uid=text.match(/^uid="(uid:\/\/[a-z0-9]+)"/m)?.[1];
 const files=[...text.matchAll(/^(?:path|dest_files)(?:\.[a-z0-9_]+)?=(?:\[)?"?(res:\/\/[^"\]]+)"?/gm)].map(m=>m[1]);
 const cacheOk=files.length>0&&files.every(f=>{const p=underProject(root,f.slice(6));return p&&fs.existsSync(p);});
 return {imported:cacheOk,uid};
}
function readReceipts(root){try{return JSON.parse(fs.readFileSync(path.join(root,'.kokora/assets.json'),'utf8').replace(/^\uFEFF/,'')).imports||[];}catch(e){if(e.code==='ENOENT')return [];throw e;}}

export function createPlacementImport({project,packages,agent,engine,state}){
  let queue=Promise.resolve();
  const root=()=>fs.realpathSync(project.rootPath);
  // A placeable answer for a file that already lives in the project (no copying).
  function describeProjectFile(rel,expectSha){
    const file=underProject(root(),rel);if(!file||!fs.existsSync(file))throw fail('PROJECT_FILE_MISSING');
    if(!/\.png$/i.test(rel))throw fail('NOT_STATIC_IMAGE');
    if(expectSha&&sha(fs.readFileSync(file))!==expectSha)throw fail('PROJECT_FILE_CHANGED');
    const size=pngSize(file);if(!size)throw fail('NOT_STATIC_IMAGE');if(Math.max(...size)>MAX_PLACEABLE_EDGE)throw fail('TOO_LARGE');
    const facts=importFacts(root(),rel);if(!facts.imported)throw fail('NOT_IMPORTED');
    return {res:'res://'+rel.replace(/\\/g,'/'),textureUid:facts.uid||null,size};
  }
  // M4a: an official prefab block: the scene and its closure (script + PNG) are imported by the same package import; the verified project copy must match the receipt
  // (scene, script and picture hashes; the pictures imported by Godot). One copy serves every instance and block.
  function describePrefabFile(primary,files,prefab){
    const scene=underProject(root(),primary.path);if(!scene||!fs.existsSync(scene)||sha(fs.readFileSync(scene))!==primary.sha256||!/\.tscn$/i.test(primary.path))throw fail('PROJECT_FILE_CHANGED');
    for(const f of files||[]){
      if(!f.path||/\.import$/i.test(f.path)||f===primary)continue;
      const p=underProject(root(),f.path);if(!p||!fs.existsSync(p)||(f.sha256&&sha(fs.readFileSync(p))!==f.sha256))throw fail('PROJECT_FILE_CHANGED');
      if(/\.png$/i.test(f.path)&&!importFacts(root(),f.path).imported)throw fail('NOT_IMPORTED');
    }
    return {kind:'prefab',res:'res://'+primary.path.split(String.fromCharCode(92)).join('/'),textureUid:null,size:[...prefab.defaultWorldSize],anchor:prefab.anchor,prefab:prefab.assetId};
  }
  function resolveEntry(item){
    const rec=packages.record(item.packageId,item.version);if(!rec)throw fail('PACKAGE_UNAVAILABLE');
    const e=rec.manifest.assets.find(a=>a.id===item.assetId||a.assetKey===item.assetId);if(!e)throw fail('ASSET_NOT_FOUND');
    const pv=prefabView(e,loadPrefabMap(rec).entries);if(pv?.kind==='own')return {entry:e,key:item.packageId+':'+(e.assetKey||e.id),prefab:pv.prefab};
    if(!/\.png$/i.test(e.ref||'')||e.resourceRef||e.animationStates?.length||NOT_STATIC_TYPES.includes(e.semanticType))throw fail('NOT_STATIC_IMAGE');
    return {entry:e,key:item.packageId+':'+(e.assetKey||e.id)};
  }
  // The project's verified copy of a package asset, or null when it has to be imported (or re-imported).
  function importedCopy(item,key,prefab){
    const r=readReceipts(root()).find(x=>x.assetId===key&&x.source?.packageId===item.packageId&&x.source?.packageVersion===item.version&&x.complete===true);
    const primary=r?.files?.find(f=>f.role==='primary');if(!primary)return null;
    if(prefab){try{return describePrefabFile(primary,r.files,prefab);}catch{return null;}}
    if(!/\.png$/i.test(primary.path))return null;
    try{return describeProjectFile(primary.path,primary.sha256);}catch{return null;}
  }
  // A picture the user imported themselves is in the project but Godot may never have imported it (no .import sidecar / cache yet).
  // One plain project import makes it loadable; it is only run when such an item is in the batch.
  let godotImports=0;
  async function importProjectOnce(){
    const exe=engine||(await import('./access.mjs')).godotExecutable;if(!exe||!fs.existsSync(exe))return false;
    await promisify(execFile)(exe,['--headless','--editor','--path',root(),'--import','--quit'],{cwd:root(),windowsHide:true,timeout:180000,maxBuffer:4*1024*1024});godotImports++;return true;
  }
  const customBlockOf=item=>{
    let key;try{key=traySourceKey(item);}catch{return null;}
    const cb=customBlock(root(),key);if(!cb.ok)return null;
    return {kind:'prefab',res:'res://'+cb.block.scene,textureUid:null,size:[...cb.block.size],anchor:cb.block.anchor,prefab:purposeIdOf(key)};
  };
  async function runBatch(items){
    const out=new Array(items.length).fill(null),todo=new Map(),prefabs=new Map();
    const needImport=items.some(it=>{if(it?.kind!=='project')return false;try{describeProjectFile(String(it.ref||'').replace(/^res:\/\//,''),it.sha256);return false;}catch(e){return e.code==='NOT_IMPORTED';}});
    if(needImport)try{await importProjectOnce();}catch{}
    items.forEach((item,i)=>{
      try{
        if(!item||typeof item!=='object')throw fail('ITEM_INVALID');
        // a user-purpose block: its verified scene lives in the project already (nothing to import); the hash must still match what was verified
        const custom=customBlockOf(item);if(custom){out[i]={status:'ready',reused:true,...custom};return;}
        if(item.kind==='project'){out[i]={status:'ready',reused:true,...describeProjectFile(String(item.ref||'').replace(/^res:\/\//,''),item.sha256)};return;}
        if(item.kind!=='package'||!item.packageId||!item.version||!item.assetId)throw fail('ITEM_INVALID');
        const {key,prefab}=resolveEntry(item),have=importedCopy(item,key,prefab);if(prefab)prefabs.set(key,prefab);
        if(have){out[i]={status:'ready',reused:true,...have};return;}
        const group=todo.get(item.packageId+'@'+item.version)||todo.set(item.packageId+'@'+item.version,{packageId:item.packageId,version:item.version,ids:new Map()}).get(item.packageId+'@'+item.version);
        group.ids.set(key,[...(group.ids.get(key)||[]),i]);
      }catch(e){out[i]={status:'error',code:e.code||'IMPORT_FAILED',reason:e.reason||reasons.IMPORT_FAILED};}
    });
    const calls=[];
    for(const g of todo.values()){
      const operationId='placement-'+crypto.randomUUID();
      try{
        const keys=[...g.ids.keys()];
        const res=await agent.importAssets({packageId:g.packageId,version:g.version,assetIds:keys.map(k=>k.slice(g.packageId.length+1)),operationId,by:'user'},{engine,state});
        calls.push({packageId:g.packageId,version:g.version,operationId,assets:keys.length,written:(res.written||[]).length,existing:(res.existing||[]).length});
        const receipts=readReceipts(root());
        for(const [key,idx] of g.ids){
          const r=receipts.find(x=>x.assetId===key&&x.source?.packageId===g.packageId&&x.source?.packageVersion===g.version);
          const primary=r?.files?.find(f=>f.role==='primary');
          try{
            if(!primary)throw fail('IMPORT_FAILED');
            const d=prefabs.has(key)?describePrefabFile(primary,r.files,prefabs.get(key)):describeProjectFile(primary.path,primary.sha256);
            for(const i of idx)out[i]={status:'ready',reused:false,...d};
          }catch(e){for(const i of idx)out[i]={status:'error',code:e.code||'IMPORT_FAILED',reason:e.reason||reasons.IMPORT_FAILED};}
        }
      }catch(e){
        calls.push({packageId:g.packageId,version:g.version,operationId,assets:g.ids.size,error:e.code||String(e.message||e).slice(0,120)});
        for(const idx of g.ids.values())for(const i of idx)out[i]={status:'error',code:e.code||'IMPORT_FAILED',reason:reasons.IMPORT_FAILED+(e.message?'（'+String(e.message).slice(0,120)+'）':'')};
      }
    }
    return {items:out,calls,importCalls:calls.length+(needImport&&godotImports?1:0)};
  }
  // Serialised per project: two placements never start two imports at once.
  const prepare=items=>{const next=queue.then(()=>runBatch(items));queue=next.catch(()=>{});return next;};
  return {prepare};
}
