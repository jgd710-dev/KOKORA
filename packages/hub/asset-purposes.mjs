// Asset purposes ("素材库用途", docs/DESIGN-ASSET-PURPOSE-REGISTRY.md): the user gives a library asset a purpose in plain words; the AI builds a prefab scene under res://Custom/;
// once a real run has verified it the asset becomes a placeable "自定义" block. This file is the registry (.kokora/asset-purposes.json, written only by the Hub, same
// atomic temp+rename as the build tray; assets.json is never touched) and the rule for "done". Nothing here limits what the AI may build.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {CUSTOM_DIR,purposeTaskText} from './purpose-task.mjs';
export {purposeTaskText};

export const PURPOSE_FILE='.kokora/asset-purposes.json',SCHEMA='0.1.0',ANCHORS=['bottom-center','top-center'],DEFAULT_ANCHOR='bottom-center',DEFAULT_SIZE=[64,64];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const fail=(code,message)=>Object.assign(Error(code+(message?': '+message:'')),{code});
const str=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const size2=v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isInteger(n)&&n>=1&&n<=4096);
const safeScene=p=>typeof p==='string'&&p.length<=300&&p.toLowerCase().endsWith('.tscn')&&!/[\u0000-\u001f"\\:?#%]/.test(p)&&!p.startsWith('/')&&!p.split('/').some(s=>!s||s==='.'||s==='..');
const fileOf=root=>path.join(root,PURPOSE_FILE);
export const purposeIdOf=key=>'custom:'+crypto.createHash('sha1').update(String(key)).digest('hex').slice(0,12);

function cleanBlock(b){
  if(!b||typeof b!=='object')return null;
  if(!safeScene(b.scene)||!str(b.summary,120)||!size2(b.size)||!ANCHORS.includes(b.anchor)||!/^[a-f0-9]{64}$/.test(b.sceneSha256||''))return null;
  const v=b.verification;if(!v||v.mode!=='run'||!Number.isInteger(v.exitCode)||!str(v.at,40))return null;
  return {scene:b.scene,summary:b.summary,size:[...b.size],anchor:b.anchor,sceneSha256:b.sceneSha256,verification:{mode:'run',scene:typeof v.scene==='string'?v.scene.slice(0,300):'',exitCode:v.exitCode,at:v.at}};
}
function cleanEntry(key,e){
  if(!str(key,400)||!e||typeof e!=='object')return null;
  if(!str(e.label,80)||!str(e.purpose,600)||!['pending','done','failed'].includes(e.status)||!size2(e.size)||!ANCHORS.includes(e.anchor)||!str(e.updatedAt,40))return null;
  let block;if(e.block!==undefined){block=cleanBlock(e.block);if(!block)return null;}
  if(e.status==='done'&&!block)return null;
  return {key,label:e.label,purpose:e.purpose,status:e.status,size:[...e.size],anchor:e.anchor,updatedAt:e.updatedAt,...(block?{block}:{}),...(typeof e.reason==='string'&&e.reason?{reason:e.reason.slice(0,200)}:{})};
}

// {entries,revision,damaged}: a missing file is an empty registry; an unreadable one is empty + damaged (kept as a backup at the next write).
export function readPurposes(root){
  let text;try{text=fs.readFileSync(fileOf(root),'utf8').replace(/^\uFEFF/,'');}catch(e){if(e.code==='ENOENT')return {entries:{},revision:0,damaged:false};throw e;}
  try{
    const j=JSON.parse(text);if(!j||typeof j.entries!=='object'||Array.isArray(j.entries))throw Error('shape');
    const entries={};for(const [k,v] of Object.entries(j.entries)){const e=cleanEntry(k,v);if(!e)throw Error('entry');entries[k]=e;}
    return {entries,revision:Number.isInteger(j.revision)&&j.revision>=0?j.revision:0,damaged:false};
  }catch{return {entries:{},revision:0,damaged:true};}
}
// Runs where the Hub writes project files. change: {op:'request',key,label,purpose,size?,anchor?} | {op:'verified',key,block} | {op:'failed',key,reason} | {op:'delete',key}
export function applyPurposeChange(root,change){
  const op=change?.op,key=change?.key;
  if(!['request','verified','failed','delete'].includes(op))throw fail('PURPOSE_OP_UNSUPPORTED');
  if(!str(key,400))throw fail('PURPOSE_KEY_INVALID');
  const cur=readPurposes(root),now=new Date().toISOString(),entries={...cur.entries},old=entries[key];
  if(op==='request'){
    if(!str(change.label,80))throw fail('PURPOSE_LABEL_INVALID');
    if(!str(change.purpose,600))throw fail('PURPOSE_TEXT_INVALID','用途说明不能为空、不超过 600 字、不含控制字符。');
    const size=change.size===undefined?(old?.size||DEFAULT_SIZE):change.size,anchor=change.anchor===undefined?(old?.anchor||DEFAULT_ANCHOR):change.anchor;
    if(!size2(size))throw fail('PURPOSE_SIZE_INVALID');if(!ANCHORS.includes(anchor))throw fail('PURPOSE_ANCHOR_INVALID');
    entries[key]={key,label:change.label,purpose:change.purpose,status:'pending',size:[...size],anchor,updatedAt:now,...(old?.block?{block:old.block}:{})};   // an earlier verified block stays placeable until the new one is verified
  }else if(op==='verified'){
    if(!old)throw fail('PURPOSE_UNKNOWN_KEY');const block=cleanBlock(change.block);if(!block)throw fail('PURPOSE_BLOCK_INVALID');
    entries[key]={...old,status:'done',block,updatedAt:now};delete entries[key].reason;
  }else if(op==='failed'){
    if(!old)throw fail('PURPOSE_UNKNOWN_KEY');entries[key]={...old,status:'failed',updatedAt:now,reason:String(change.reason||'').slice(0,200)};
  }else{delete entries[key];}
  if(cur.damaged){const keep=fileOf(root)+'.damaged-'+now.replace(/[:.]/g,'-');fs.copyFileSync(fileOf(root),keep);}
  const next={schemaVersion:SCHEMA,revision:cur.revision+1,entries};
  fs.mkdirSync(path.dirname(fileOf(root)),{recursive:true});
  const tmp=fileOf(root)+'.tmp-'+process.pid;fs.writeFileSync(tmp,JSON.stringify(next,null,1));fs.renameSync(tmp,fileOf(root));
  return {revision:next.revision,entry:entries[key]||null};
}

// The verified prefab of a key, usable only while the scene file still is the one that was verified. -> {ok:true,block,entry} | {ok:false,state:'none'|'missing'|'changed'}
export function customBlock(root,key){
  const entry=readPurposes(root).entries[key];if(!entry?.block)return {ok:false,state:'none'};
  const file=path.resolve(root,entry.block.scene),rel=path.relative(path.resolve(root),file);
  if(rel.startsWith('..')||path.isAbsolute(rel))return {ok:false,state:'missing'};
  let bytes;try{bytes=fs.readFileSync(file);}catch{return {ok:false,state:'missing'};}
  if(sha(bytes)!==entry.block.sceneSha256)return {ok:false,state:'changed'};
  return {ok:true,block:entry.block,entry};
}
// The prefab description the tray, the placement and the library share with the official blocks (same fields), marked custom.
export const customPrefabOf=(key,block,label)=>({assetId:purposeIdOf(key),type:'custom',custom:true,displayName:label,description:block.summary,defaultWorldSize:[...block.size],anchor:block.anchor,sceneKey:'res://'+block.scene});

// ---------- the scene the AI wrote ----------
// Root node metadata of a .tscn: {name:value} for the first node without a parent, up to the next section.
export function sceneRootMeta(text){
  const lines=String(text).split(/\r?\n/),out={};let inRoot=false,seen=false;
  for(const l of lines){
    if(l.startsWith('[')){if(seen&&inRoot)break;if(/^\[node\s/.test(l)&&!/\sparent=/.test(l)){inRoot=true;seen=true;}else inRoot=false;continue;}
    if(inRoot){const m=l.match(/^metadata\/(kokora_[a-z_]+)\s*=\s*"([^"\\]*)"\s*$/);if(m)out[m[1]]=m[2];}
  }
  return out;
}
function customScenes(root){
  const out=[],base=path.join(root,CUSTOM_DIR);
  const walk=(dir,depth)=>{let es;try{es=fs.readdirSync(dir,{withFileTypes:true});}catch{return;}for(const e of es){if(out.length>=200)return;const p=path.join(dir,e.name);if(e.isSymbolicLink())continue;if(e.isDirectory()){if(depth<4)walk(p,depth+1);}else if(/\.tscn$/i.test(e.name)){let text;try{text=fs.readFileSync(p,'utf8');}catch{continue;}out.push({rel:path.relative(root,p).split(path.sep).join('/'),file:p,meta:sceneRootMeta(text)});}}};
  walk(base,0);return out;
}
const printedSomething=(stdout,stderr)=>String(stdout||'').split(/\r?\n/).filter(l=>l.trim()&&!/^Godot Engine v/.test(l)).join('').length+String(stderr||'').trim().length>0;
const norm=p=>String(p||'').replace(/\\/g,'/').toLowerCase();
// For every pending entry: did this task produce a scene that carries its key, and a real run of it after its last write?
// messages: the native messages of the task ({info,parts}); only completed tool parts count. -> [{key,outcome:'verified'|'failed'|'pending',reason?,block?}]
export function evaluatePurposes({root,messages}){
  const pending=Object.values(readPurposes(root).entries).filter(e=>e.status==='pending');if(!pending.length)return [];
  const scenes=customScenes(root),tools=[];
  for(const m of messages||[])for(const p of m.parts||[])if(p.type==='tool'&&p.state?.status==='completed')tools.push(p);
  return pending.map(entry=>{
    const scene=scenes.find(s=>s.meta.kokora_purpose_key===entry.key);
    if(!scene)return {key:entry.key,outcome:'pending',reason:'NO_SCENE'};
    const rel=scene.rel.toLowerCase();let lastWrite=-1;
    tools.forEach((t,i)=>{if((t.tool==='write'||t.tool==='edit')&&norm(t.state.input?.filePath).endsWith('/'+rel))lastWrite=i;});
    const runs=[];
    // a main-scene run only counts for a scene written in this same task
    tools.forEach((t,i)=>{if(t.tool!=='hub_godot_check'||i<=lastWrite)return;let o;try{o=JSON.parse(t.state.output);}catch{return;}
      if(o?.mode!=='run')return;const target=norm(o.scene),mine=target===('res://'+rel)||(lastWrite>=0&&target==='project main scene');if(mine)runs.push(o);});
    if(!runs.length)return {key:entry.key,outcome:'pending',reason:'NO_RUN_AFTER_LAST_WRITE'};
    const good=runs.find(o=>o.passed===true&&o.exitCode===0&&printedSomething(o.stdout,o.stderr));
    if(!good){const last=runs.at(-1);return last.passed===true?{key:entry.key,outcome:'pending',reason:'RUN_PRINTED_NOTHING'}:{key:entry.key,outcome:'failed',reason:'RUN_FAILED'};}
    const summary=scene.meta.kokora_about&&str(scene.meta.kokora_about,120)?scene.meta.kokora_about:[...entry.purpose].slice(0,60).join('');
    return {key:entry.key,outcome:'verified',block:{scene:scene.rel,summary,size:[...entry.size],anchor:entry.anchor,sceneSha256:sha(fs.readFileSync(scene.file)),verification:{mode:'run',scene:good.scene||'',exitCode:0,at:new Date().toISOString()}}};
  });
}
// Task end (hub): apply the verdicts. Never throws; a registry problem must not turn a finished task into a failed one.
export function registerPurposes({root,messages}){
  try{
    const results=evaluatePurposes({root,messages}),applied=[];
    for(const r of results){
      if(r.outcome==='verified'){applyPurposeChange(root,{op:'verified',key:r.key,block:r.block});applied.push(r);}
      else if(r.outcome==='failed'){applyPurposeChange(root,{op:'failed',key:r.key,reason:r.reason});applied.push(r);}
      else applied.push(r);
    }
    return applied;
  }catch(e){return [{outcome:'error',reason:String(e.code||e.message).slice(0,120)}];}
}
