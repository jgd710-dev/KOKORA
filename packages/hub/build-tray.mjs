// P4a S1/S3: the build tray ("建造栏"): 30 slots per project, kept in the project's own `.kokora/build-tray.json`.
// .kokora/assets.json is never touched. Writes run in the shared project worker (one writer per project, atomic temp+rename).
// Reading, resolving and the Godot "tray-set" messages are plain functions of the file plus the installed packages / project assets.
import {recommendedWorldSize,placementCategory} from './placement-size.mjs';
import {loadPrefabMap,prefabView} from './prefab-map.mjs';
import {scanProjectCached,compatVerdict} from './prefab-compat.mjs';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {placeability} from './placeability.mjs';
import {thumbnailPng,decodePng,downscale,encodePng} from './png-thumb.mjs';
import {traySourceKey} from './build-tray-key.mjs';
import {customBlock,customPrefabOf} from './asset-purposes.mjs';

export const TRAY_SLOTS=30,TRAY_FILE='.kokora/build-tray.json',SCHEMA='0.1.0';
// Limits shared with the Godot receiver (editor.gd): one UDP packet per message, thumbnails are small PNGs.
export const PREVIEW_EDGE=256,MAX_PREVIEW_BYTES=40*1024,THUMB_EDGE=64,MAX_THUMB_BYTES=24*1024,MAX_MESSAGE_BYTES=48*1024,MAX_TRAY_BYTES=600*1024;
const REASON={full:'建造栏已满（30 格），先右键清空一格。',dup:'这个素材已经在建造栏里。',busy:'AI 正在执行，结束后再调整建造栏。',gone:'来源不可用（素材包已卸载或文件已变化）。',bigThumb:'图片太大或格式特殊，无法在栏里预览。',budget:'建造栏预览数据超出总量限制，这一格暂不显示图片。'};
const fail=(code,reason,extra={})=>Object.assign(Error(code),{code,reason:reason||code,...extra});

export {traySourceKey};
const str=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x1f]/.test(v);
export function cleanSource(s){
  if(!s||typeof s!=='object')return null;
  if(s.kind==='package'&&str(s.packageId,160)&&str(s.version,80)&&str(s.assetId,200))return {kind:'package',packageId:s.packageId,version:s.version,assetId:s.assetId};
  if(s.kind==='project'&&str(s.ref,400)){const ref=s.ref.replace(/^res:\/\//,'');if(!/^[^\\:?*"<>|]+$/.test(ref)||ref.startsWith('/')||ref.split('/').includes('..'))return null;
    return {kind:'project',ref,...(str(s.assetId,200)?{assetId:s.assetId}:{}),...(typeof s.sha256==='string'&&/^[a-f0-9]{64}$/.test(s.sha256)?{sha256:s.sha256}:{})};}
  return null;
}
const emptySlots=()=>Array(TRAY_SLOTS).fill(null);

// ---------- file ----------
const fileOf=root=>path.join(root,TRAY_FILE);
// {slots,revision,damaged}: a missing file is an empty tray; an unreadable one is an empty tray that is reported as damaged (and left alone until a write).
export function readTray(root){
  let text;try{text=fs.readFileSync(fileOf(root),'utf8').replace(/^\uFEFF/,'');}catch(e){if(e.code==='ENOENT')return {slots:emptySlots(),revision:0,damaged:false};throw e;}
  try{
    const j=JSON.parse(text);if(!j||!Array.isArray(j.slots)||j.slots.length!==TRAY_SLOTS)throw Error('shape');
    const slots=j.slots.map(x=>{if(x===null)return null;const source=cleanSource(x.source);return source&&str(x.label,80)?{source,label:x.label}:undefined;});
    if(slots.includes(undefined))throw Error('slot');
    return {slots,revision:Number.isInteger(j.revision)&&j.revision>=0?j.revision:0,damaged:false};
  }catch{return {slots:emptySlots(),revision:0,damaged:true};}
}
// Runs inside the project worker. change: {op:'put',item:{source,label},slot?} | {op:'clear',slot}
export function applyTrayChange(root,change){
  const cur=readTray(root);
  if(cur.damaged){const keep=fileOf(root)+'.damaged-'+new Date().toISOString().replace(/[:.]/g,'-');fs.copyFileSync(fileOf(root),keep);}
  const slots=[...cur.slots];
  if(change?.op==='put'){
    const source=cleanSource(change.item?.source),label=change.item?.label;
    if(!source||!str(label,80))throw fail('TRAY_ITEM_INVALID','这个素材无法放进建造栏。');
    if(slots.some(s=>s&&traySourceKey(s.source)===traySourceKey(source)))throw fail('ALREADY_IN_TRAY',REASON.dup);
    let slot=change.slot;
    if(slot===undefined){slot=slots.findIndex(s=>s===null);if(slot<0)throw fail('TRAY_FULL',REASON.full);}
    else if(!Number.isInteger(slot)||slot<0||slot>=TRAY_SLOTS)throw fail('SLOT_INVALID','格子编号无效。');
    else if(slots[slot])throw fail('SLOT_OCCUPIED','这一格已有素材，先清空它。');
    slots[slot]={source,label};
  }else if(change?.op==='clear'){
    if(!Number.isInteger(change.slot)||change.slot<0||change.slot>=TRAY_SLOTS)throw fail('SLOT_INVALID','格子编号无效。');
    slots[change.slot]=null;
  }else throw fail('TRAY_OP_UNSUPPORTED','不支持的操作。');
  const next={schemaVersion:SCHEMA,revision:cur.revision+1,slots};
  fs.mkdirSync(path.dirname(fileOf(root)),{recursive:true});
  const tmp=fileOf(root)+'.tmp-'+process.pid;fs.writeFileSync(tmp,JSON.stringify(next,null,1));fs.renameSync(tmp,fileOf(root));
  return {revision:next.revision,slots};
}

// ---------- resolving ----------
// deps: {packages, pool:{assetPool,assetFile}, projectWork, projectActive}
export function createBuildTray(deps){
  const {packages,pool}=deps;
  const insideFolder=(folder,rel)=>{const f=path.resolve(folder,rel),r=path.relative(folder,f);if(r.startsWith('..')||path.isAbsolute(r)||!fs.existsSync(f))return null;return fs.realpathSync(f).toLowerCase()===f.toLowerCase()?f:null;};
  // -> {label,placement,file|null,available}
  // A user-purpose block (asset-purposes.mjs): the source card, judged as a custom block while its verified scene still matches the file. The picture stays the thumbnail.
  function resolve(project,source){
    const r=resolveCard(project,source);if(!r.available||r.prefab)return r;
    let cb;try{cb=customBlock(fs.realpathSync(project.rootPath),traySourceKey(source));}catch{return r;}
    if(!cb.ok)return r;
    const prefab=customPrefabOf(traySourceKey(source),cb.block,r.label);
    return {...r,prefab,placement:placeability({...(r.asset||{}),prefab})};
  }
  function resolveCard(project,source){
    if(source.kind==='package'){
      let rec;try{rec=packages.record(source.packageId,source.version);}catch{rec=null;}
      const entry=rec?.manifest?.assets?.find(a=>a.id===source.assetId||a.assetKey===source.assetId);
      if(!entry)return {label:null,available:false,placement:{placeable:false,code:'unavailable',reason:'来源不可用（素材包已卸载）。'},file:null};
      const file=insideFolder(rec.folder,entry.ref);
      // M4a: the card IS an official prefab block: judged as a block; the picture used for the thumbnail is the map's thumbnailRef
      const pv=prefabView(entry,loadPrefabMap(rec).entries);
      if(pv?.kind==='own'){const thumb=pv.prefab.thumbnailRef?insideFolder(rec.folder,pv.prefab.thumbnailRef):null,ok=!!(file&&thumb);
        // does THIS project support what the block calls? Not supported = shown but greyed with the reason (never hidden, never "fixed" by touching the core or the block)
        let placement=ok?placeability({...entry,prefab:pv.prefab}):{placeable:false,code:'missing',reason:'素材文件不存在。'};
        if(ok){const v=compatVerdict(pv.prefab,scanProjectCached(project.rootPath));if(!v.ok)placement={placeable:false,code:'incompatible',reason:v.reason,category:'block',badge:'prefab',prefab:pv.prefab};}
        return {label:pv.prefab.displayName,available:ok,placement,file:thumb,asset:entry,prefab:pv.prefab};}
      return {label:entry.displayName||entry.name||String(entry.ref).split('/').pop().replace(/\.[^.]+$/,''),available:!!file,placement:file?placeability(entry):{placeable:false,code:'missing',reason:'素材文件不存在。'},file,asset:entry};
    }
    const card=pool.assetPool(project).find(a=>a.source?.kind==='PROJECT'&&((source.assetId&&a.assetId===source.assetId)||String(a.ref||'').replace(/^res:\/\//,'')===source.ref));
    if(!card)return {label:null,available:false,placement:{placeable:false,code:'unavailable',reason:'来源不可用（工程里已找不到这个素材）。'},file:null};
    let file=null;try{file=pool.assetFile(project,card.assetId);}catch{}
    if(!file)return {label:card.displayName,available:false,placement:{placeable:false,code:'changed',reason:'素材文件已变化，请重新导入。'},file:null};
    return {label:card.displayName,available:true,placement:placeability(card),file,asset:card};
  }
  // Server-side judgement of the card/source a client claims; the client never decides placeability.
  async function put(project,sourceInput){
    const source=cleanSource(sourceInput);if(!source)throw fail('TRAY_ITEM_INVALID','这个素材无法放进建造栏。');
    const r=resolve(project,source);
    if(!r.available||!r.placement.placeable)throw fail('NOT_PLACEABLE',r.placement.reason||REASON.gone,{placement:r.placement});
    return deps.projectWork('tray-update',{root:fs.realpathSync(project.rootPath),change:{op:'put',item:{source,label:r.label}}},{timeout:15000});
  }
  async function clear(project,slot){
    return deps.projectWork('tray-update',{root:fs.realpathSync(project.rootPath),change:{op:'clear',slot}},{timeout:15000});
  }
  function view(project){
    const t=readTray(fs.realpathSync(project.rootPath));
    const items=t.slots.map((s,slot)=>{
      if(!s)return null;const r=resolve(project,s.source);
      return {slot,label:r.label||s.label,source:s.source,key:traySourceKey(s.source),status:r.available?'ok':'unavailable',placeable:r.available&&r.placement.placeable,badge:r.placement.badge||null,wiring:r.placement.wiring||null,hint:r.placement.hint||null,reason:r.available?(r.placement.placeable?'':r.placement.reason):r.placement.reason};
    });
    return {revision:t.revision,damaged:t.damaged,used:items.filter(Boolean).length,unavailable:items.filter(i=>i?.status==='unavailable').length,max:TRAY_SLOTS,items};
  }
  // Messages for the Godot "tray-set" control action: whole tray, split into parts that each fit one packet. Nothing is cut: an item whose
  // preview cannot be made small enough is sent without a picture and marked not placeable, with the reason.
  function traySetMessages(project){
    const t=readTray(fs.realpathSync(project.rootPath)),items=[];let budget=MAX_TRAY_BYTES;
    t.slots.forEach((s,slot)=>{
      if(!s)return;const r=resolve(project,s.source),it={slot,label:(r.label||s.label).slice(0,64),placeable:r.available&&r.placement.placeable};
      if(!it.placeable)it.reason=r.placement.reason;
      else{it.badge=r.placement.badge||'decoration';it.assetId=s.source.kind==='package'?s.source.assetId:s.source.assetId||s.source.ref;if(r.placement.wiring){it.wiring=r.placement.wiring;it.hint=r.placement.hint;}
        // first-placement size inputs (Godot decides): what kind of picture it is, and the recommended world size when one is known
        it.category=placementCategory(r.placement);const rec=r.prefab?null:recommendedWorldSize(r.asset,s.source.ref||r.asset?.ref);if(rec)it.rec=rec;}
      if(r.available&&r.file){
        let png=null;
        try{const bytes=fs.readFileSync(r.file),th=thumbnailPng(bytes,THUMB_EDGE);png=th?th.png:(bytes.length<=MAX_THUMB_BYTES?bytes:null);if(th)it.size=[th.sourceWidth,th.sourceHeight];else if(bytes.subarray(1,4).toString()==='PNG')it.size=[bytes.readUInt32BE(16),bytes.readUInt32BE(20)];}catch{}
        if(png&&png.length<=MAX_THUMB_BYTES&&png.length<=budget){it.thumbPng=png.toString('base64');budget-=png.length;}
        else{it.placeable=false;it.reason=png&&png.length>MAX_THUMB_BYTES?REASON.bigThumb:png?REASON.budget:REASON.bigThumb;}
      }
      // M4a: a block's world size is authored in its scene (never the PNG size); the anchor tells Godot where the root's origin sits for the preview and the placement
      if(r.prefab&&it.placeable){it.size=[...r.prefab.defaultWorldSize];it.anchor=r.prefab.anchor;it.prefab=r.prefab.assetId;it.behavior=true;if(typeof r.prefab.description==='string'&&r.prefab.description.trim())it.description=[...r.prefab.description.trim()].slice(0,60).join('');}
      items.push(it);
    });
    const parts=[];let cur=[],size=0;
    for(const it of items){const n=JSON.stringify(it).length+1;if(cur.length&&size+n>MAX_MESSAGE_BYTES){parts.push(cur);cur=[];size=0;}cur.push(it);size+=n;}
    parts.push(cur);
    return parts.map((list,i)=>({action:'tray-set',revision:t.revision,part:i,parts:parts.length,items:list}));
  }
  // A larger preview (<=256px) for the slot that was just selected, small enough for one control packet. null when it cannot be made.
  function previewPng(project,slot){
    const t=readTray(fs.realpathSync(project.rootPath)),s=Number.isInteger(slot)?t.slots[slot]:null;if(!s)return null;
    const r=resolve(project,s.source);if(!r.available||!r.placement.placeable||!r.file)return null;
    let img;try{img=decodePng(fs.readFileSync(r.file));}catch{return null;}
    if(!img)return null;
    for(const edge of [PREVIEW_EDGE,192,128,96,64]){const png=encodePng(downscale(img,edge));if(png.length<=MAX_PREVIEW_BYTES)return {png:png.toString('base64'),edge,bytes:png.length};}
    return null;
  }
  return {put,clear,view,traySetMessages,previewPng,resolve};
}
