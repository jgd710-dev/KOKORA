import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';import {config} from '../godot/config.mjs';
import {readJson} from '../../settings/ownership.mjs';
import {assetMetadata} from './generic.mjs';
import {sceneBlocks} from './scene-blocks.mjs';
import {presetProjection} from '../creator/block-presets.mjs';
import {workspaceRoot} from '../paths.mjs';
import {personalAssetWork} from './personal-work.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const packedFrames=new Map();
const packageRoot=pathToFileURL(path.join(workspaceRoot,'work/basic-package-r1/installed-packages')+path.sep);
let packedCache,packedSignature;
export function packedAssets(){
 const stamps=[];if(fs.existsSync(packageRoot))for(const name of fs.readdirSync(packageRoot))for(const version of fs.readdirSync(new URL(name+'/',packageRoot))){const folder=new URL(name+'/'+version+'/',packageRoot);for(const f of [new URL('manifest.json',folder),new URL('starter/visual-assets.json',folder),...((()=>{const dir=new URL('starter/visuals/',folder);return fs.existsSync(dir)?fs.readdirSync(dir).map(n=>new URL(n,dir)):[];})())])if(fs.existsSync(f)){const s=fs.statSync(f);stamps.push([f.href,s.mtimeMs,s.size]);}}
 const signature=JSON.stringify(stamps);if(signature!==packedSignature){packedCache=packedAssetsFresh();packedSignature=signature;}return structuredClone(packedCache);
}
// File serving still validates exact source SHA. Cached metadata never authorizes a changed image.
function packedAssetsFresh(){
 const list=[];if(!fs.existsSync(packageRoot))return list.map(assetMetadata);
 for(const name of fs.readdirSync(packageRoot))for(const version of fs.readdirSync(new URL(name+'/',packageRoot))){
  const folder=new URL(name+'/'+version+'/',packageRoot),file=new URL('manifest.json',folder),manifest=new URL('starter/visual-assets.json',folder);if(!fs.existsSync(file)||!fs.existsSync(manifest))continue;
  const m=readJson(fileURLToPath(file)),visuals=readJson(fileURLToPath(manifest));
  const start=list.length;
  for(const entry of m.assets||[]){const v=visuals.assets[entry.id];if(!v||!/^starter\/visuals\/[a-z0-9_-]+\.png$/.test(entry.ref))continue;const resource=new URL(entry.ref,folder);if(!fs.existsSync(resource))continue;
   packedFrames.set(sha(fs.readFileSync(resource)),fileURLToPath(resource));list.push({assetId:'pack:'+sha(m.packageId+'@'+version+':'+entry.id).slice(0,24),displayName:({player:'玩家外观',enemy:'骷髅战士',platform:'石质平台',checkpoint:'检查点',double_jump:'二段跳拾取物',slide:'滑行拾取物',entrance:'房间门',gate:'能力门',stone:'石柱装饰',reward:'遗物宝箱',future_chest:'石箱装饰',far:'远景背景',foreground:'前景装饰'})[entry.id]||entry.id,source:{kind:'INSTALLED_PACK',packageId:m.packageId,version,assetKey:entry.id,bundled:true},semanticType:({player:'PLAYER',entrance:'ENTRANCE',gate:'ABILITY_GATE',future_chest:'DECORATION',enemy:'ENEMY',platform:'PLATFORM',checkpoint:'CHECKPOINT',double_jump:'ABILITY_PICKUP',slide:'ABILITY_PICKUP',reward:'ONE_TIME_REWARD',far:'FAR',foreground:'FOREGROUND',stone:'DECORATION'})[entry.id]||'VISUAL',tags:[entry.id,m.gameType],size:v.size,pivot:v.pivot,anchor:v.anchor||'TOP_LEFT',placementSurface:'UNBOUND',supportedTransforms:['scale','flip'],animationStates:[],style:m.gameType,provenance:{...v,provider:visuals.provider,generationRecord:visuals.generation_record},license:{redistribution:visuals.redistribution||'HOLD'},sha256:sha(fs.readFileSync(resource)),file:fileURLToPath(resource)});
  }
  const stateKeys=Object.values(visuals.player_states||{}).flat(),raw=list.slice(start),states=Object.entries(visuals.player_states||{}).map(([name,keys])=>({name,frames:keys.map(key=>raw.find(a=>a.source.assetKey===key)).filter(Boolean).map(a=>({ref:'res://semantic-assets/'+a.sha256+'.png',sha256:a.sha256,pivot:a.pivot,size:a.size})),fps:12,loop:!['death','attack','hurt'].includes(name),size:raw.find(a=>keys.includes(a.source.assetKey))?.size,pivot:raw.find(a=>keys.includes(a.source.assetKey))?.pivot})).filter(c=>c.frames.length);
  if(states.length){const first=raw.find(a=>stateKeys.includes(a.source.assetKey));list.splice(start,list.length-start,...raw.filter(a=>!stateKeys.includes(a.source.assetKey)));list.push({...first,assetId:'pack:'+sha(m.packageId+'@'+version+':player-animation').slice(0,24),displayName:'角色动画',source:{...first.source,assetKey:'player_animation'},semanticType:'PLAYER',animationStates:states,recommendedCapability:null});}
 }
 return list.map(assetMetadata);
}
const poolFile=p=>path.join(p.rootPath,'.kokora/assets.json');
export function projectAssets(p){return fs.existsSync(poolFile(p))?readJson(poolFile(p)).assets??[]:[];}
// Read-only projection of official-import receipts (.kokora/assets.json "imports") into cards. Never written back to "assets".
function pngSize(file){try{const fd=fs.openSync(file,'r');try{const b=Buffer.alloc(24);fs.readSync(fd,b,0,24,0);return b.subarray(1,4).toString()==='PNG'?[b.readUInt32BE(16),b.readUInt32BE(20)]:null;}finally{fs.closeSync(fd);}}catch{return null;}}
export function importedProjectAssets(p){
 if(!fs.existsSync(poolFile(p)))return [];const out=[];
 for(const r of readJson(poolFile(p)).imports??[]){
  const files=Array.isArray(r.files)?r.files:[],primary=files.find(f=>f.role==='primary'),shown=primary&&/\.png$/i.test(primary.path)?primary:files.find(f=>/\.png$/i.test(f.path||''));
  if(!primary||!shown||!r.assetKey||typeof shown.path!=='string'||shown.path.includes('..')||path.isAbsolute(shown.path))continue;
  const key=String(r.assetKey);out.push(assetMetadata({assetId:'import:'+key,sourceRef:primary.sourceRef||null,displayName:path.basename(primary.sourceRef||key).replace(/\.[^.]+$/,'')||key,ref:'res://'+shown.path.replace(/\\/g,'/'),sha256:shown.sha256,size:pngSize(path.join(p.rootPath,shown.path))||[64,64],animationStates:[],tags:[],
   ...(shown!==primary?{primaryRef:'res://'+primary.path.replace(/\\/g,'/')}:{}),source:{kind:'PROJECT',origin:'PACKAGE_IMPORT',packageId:r.source?.packageId,packageVersion:r.source?.packageVersion,assetKey:key}}));
 }
 return out;
}
export function assetPool(p){const imported=[...projectAssets(p),...importedProjectAssets(p)],shared=sceneBlocks();return [...imported.map(a=>{const b=shared.find(b=>b.assetId===a.assetId);return b?{...a,tags:[...new Set([...(a.tags||[]),...b.tags])],...(b.creatorPreset?{creatorPreset:b.creatorPreset}:{})}:a;}),...packedAssets(),...shared.filter(a=>!imported.some(b=>b.assetId===a.assetId))].map(a=>assetMetadata(presetProjection(a)));}
export function assetFile(p,id){const a=assetPool(p).find(a=>a.assetId===id);if(!a)throw Error('ASSET_NOT_REGISTERED');const f=a.source.kind==='PROJECT'?path.join(p.rootPath,a.ref.slice(6)):a.file;if(fs.realpathSync(f).toLowerCase()!==path.resolve(f).toLowerCase()||sha(fs.readFileSync(f))!==a.sha256)throw Error('ASSET_SOURCE_CHANGED');return f;}
export function prepareImageAsset(p,body,engine={}){const b=Buffer.from(body.data||'','base64');if(b.length<24||b.length>8*1024*1024||b.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Object.assign(Error('PERSONAL_PNG_INVALID'),{code:'PERSONAL_PNG_INVALID'});const size=[b.readUInt32BE(16),b.readUInt32BE(20)];if(size.some(v=>!v||v>8192))throw Object.assign(Error('PERSONAL_PNG_DIMENSIONS'),{code:'PERSONAL_PNG_DIMENSIONS'});const sha256=sha(b),assetId='image:'+sha256.slice(0,24),ref='res://semantic-assets/'+sha256+'.png';const folder=path.join(p.rootPath,'semantic-assets');fs.mkdirSync(folder,{recursive:true});if(fs.realpathSync(folder).toLowerCase()!==folder.toLowerCase())throw Error('ASSET_PATH_ESCAPE');const file=path.join(folder,sha256+'.png');if(fs.existsSync(file)){if(sha(fs.readFileSync(file))!==sha256)throw Error('ASSET_SOURCE_CHANGED');}else fs.writeFileSync(file,b,{flag:'wx'});
 const existing=engine.existingAssets?.find(a=>a.assetId===assetId);if(existing&&existing.sha256===sha256&&existing.ref===ref&&existing.source?.kind==='PROJECT')return existing;
 let output;try{output=execFileSync(engine.consoleExecutable||config().consoleExecutable,['--headless','--script',fileURLToPath(new URL('./image-facts.gd',import.meta.url)),'--',file],{encoding:'utf8',windowsHide:true,timeout:10000,maxBuffer:1024*1024});}catch{throw Object.assign(Error('PERSONAL_PNG_DECODE_FAILED'),{code:'PERSONAL_PNG_DECODE_FAILED'});}const line=output.split(/\r?\n/).find(s=>s.startsWith('KOKORA_IMAGE_FACTS:'));if(!line)throw Object.assign(Error('PERSONAL_PNG_DECODE_FAILED'),{code:'PERSONAL_PNG_DECODE_FAILED'});const facts=JSON.parse(line.slice('KOKORA_IMAGE_FACTS:'.length));if(JSON.stringify(facts.size)!==JSON.stringify(size))throw Object.assign(Error('PERSONAL_PNG_DECODE_FAILED'),{code:'PERSONAL_PNG_DECODE_FAILED'});const displayName=String(body.name||'导入图片').replace(/\.[^.]+$/,'').slice(0,80),record={assetId,displayName,source:{kind:'PROJECT',originalName:String(body.name||'').slice(0,200)},semanticType:'UNCLASSIFIED',tags:[],size,bbox:facts.bbox,alpha:facts.alpha,pivot:[(facts.bbox[0]+facts.bbox[2])/2,facts.bbox[3]],anchor:'BOTTOM_CENTER',placementSurface:'UNBOUND',supportedTransforms:['scale','flip'],animationStates:[],style:'USER_DEFINED',provenance:{sourceType:'USER_IMPORTED',generationRecord:'NOT_PROVIDED',sha256},license:{status:'USER_CONFIRMATION_REQUIRED',redistribution:'HOLD'},recommendedCapability:null,ref,sha256};record.mediaKind='IMAGE';record.semanticCategory='UNCLASSIFIED';return record;}
export function boundAsset(p,id){const a=assetPool(p).find(a=>a.assetId===id);if(!a||a.format)throw Error('ASSET_NOT_REGISTERED');const file=assetFile(p,id),folder=path.join(p.rootPath,'semantic-assets');fs.mkdirSync(folder,{recursive:true});if(fs.realpathSync(folder).toLowerCase()!==folder.toLowerCase())throw Error('ASSET_PATH_ESCAPE');
 const sources=new Map([[a.sha256,file]]);if(a.source.kind==='INSTALLED_PACK'&&a.animationStates.length){const root=fileURLToPath(new URL(a.source.packageId+'/'+a.source.version+'/starter/visuals/',packageRoot));for(const name of fs.readdirSync(root)){if(!/^[a-z0-9_-]+\.png$/.test(name))continue;const file=path.join(root,name);sources.set(sha(fs.readFileSync(file)),file);}}
 const frames=[{sha256:a.sha256,ref:'res://semantic-assets/'+a.sha256+'.png'},...a.animationStates.flatMap(c=>c.frames)];for(const frame of frames){if(!/^res:\/\/semantic-assets\/[a-f0-9]{64}\.png$/.test(frame.ref)||frame.ref!=='res://semantic-assets/'+frame.sha256+'.png')throw Error('ASSET_PATH_ESCAPE');const target=path.join(p.rootPath,frame.ref.slice(6)),source=sources.get(frame.sha256)||target;if(!fs.existsSync(source)||sha(fs.readFileSync(source))!==frame.sha256)throw Error('ASSET_SOURCE_CHANGED');if(!fs.existsSync(target))fs.writeFileSync(target,fs.readFileSync(source),{flag:'wx'});if(sha(fs.readFileSync(target))!==frame.sha256)throw Error('ASSET_SOURCE_CHANGED');}
 const {file:_,...v}=a;return {...v,ref:'res://semantic-assets/'+a.sha256+'.png'};}

export function animationFrameFile(p,key){if(!/^[a-f0-9]{64}$/.test(key))throw Error('FRAME_NOT_REGISTERED');const owner=assetPool(p).find(a=>a.animationStates.some(c=>c.frames.some(f=>f.sha256===key)));if(!owner)throw Error('FRAME_NOT_REGISTERED');const file=owner.source.kind==='PROJECT'?path.join(p.rootPath,'semantic-assets',key+'.png'):packedFrames.get(key);if(!file||fs.realpathSync(file).toLowerCase()!==path.resolve(file).toLowerCase()||sha(fs.readFileSync(file))!==key)throw Error('ASSET_SOURCE_CHANGED');return file;}

// Public writers always enter the shared project Worker queue. Preparation is Worker-only.
export async function importImage(p,body,engine={},options={}){return (await personalAssetWork('image',p,body,engine,options)).records[0];}
