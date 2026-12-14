// M4a: official prefab blocks ("积木") in an installed package. Format = PREFAB-MAP-SPEC-v1 (prefab-map.json at the package root, covered by integrity.json). Pure parsing and
// checking plus one loader; every block must also be registered in the package manifest as an ordinary placeable asset (ref = the scene, dependsOn = its closure), which is what the
// existing import closure uses - this file only adds behaviour and placement facts. Nothing here writes anything.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';

const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
export const ANCHORS=['bottom-center','top-center'];
const safeRel=p=>typeof p==='string'&&p.length>0&&p.length<=300&&!/[\x00-\x1f"\\:?#%]/.test(p)&&!path.posix.isAbsolute(p)&&!p.split('/').some(s=>!s||s==='.'||s==='..');
const resRel=(p,ext)=>typeof p==='string'&&p.startsWith('res://')&&safeRel(p.slice(6))&&(!ext||p.toLowerCase().endsWith(ext))?p.slice(6):null;
const ident=s=>typeof s==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(s);
const size2=v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isInteger(n)&&n>=1&&n<=4096);
const text=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max;

// -> {entries:[normalised], problems:[{code,assetId?,field?}]}. An invalid entry is dropped (never half-trusted).
export function parsePrefabMap(json){
  const problems=[],entries=[],seen=new Set();
  if(!Array.isArray(json)){return {entries,problems:[{code:'PREFAB_MAP_INVALID'}]};}
  json.forEach((e,i)=>{
    const id=e&&typeof e==='object'?String(e.assetId||'#'+i):'#'+i,bad=(code,field)=>{problems.push({code,assetId:id,...(field?{field}:{})});};
    if(!e||typeof e!=='object'||Array.isArray(e))return bad('PREFAB_MAP_INVALID');
    if(e.specVersion!=='1')return bad('PREFAB_SPEC_VERSION','specVersion');
    for(const f of ['assetId','type','displayName','description','prefabScenePath','defaultWorldSize','defaultScale','anchor','collision','behavior','requiredMethods','dependencies','dependencyHashes','prefabSha256','requiresToolkit','sourcePackage','validation'])
      if(e[f]===undefined||e[f]===null)return bad('PREFAB_FIELD_MISSING',f);
    if(!text(e.assetId,200)||!text(e.type,40)||!text(e.displayName,64)||!text(e.description,120)||typeof e.collision!=='boolean'||typeof e.behavior!=='boolean')return bad('PREFAB_FIELD_INVALID');
    if(!Array.isArray(e.requiredMethods)||!e.requiredMethods.every(ident)||(e.requiredPlayerMethods!==undefined&&(!Array.isArray(e.requiredPlayerMethods)||!e.requiredPlayerMethods.every(ident))))return bad('PREFAB_FIELD_INVALID','requiredMethods');
    if(!Array.isArray(e.requiresToolkit)||!e.requiresToolkit.length||!e.requiresToolkit.every(t=>t&&text(t.packageId,200)&&text(t.versionRange,40)))return bad('PREFAB_FIELD_INVALID','requiresToolkit');
    if(!size2(e.defaultWorldSize))return bad('PREFAB_SIZE_INVALID','defaultWorldSize');
    if(!(Array.isArray(e.defaultScale)&&e.defaultScale.length===2&&e.defaultScale.every(n=>n===1)))return bad('PREFAB_SCALE_NOT_ONE','defaultScale');
    if(!ANCHORS.includes(e.anchor))return bad('PREFAB_ANCHOR_INVALID','anchor');
    const sceneKey=resRel(e.prefabScenePath,'.tscn');if(!sceneKey)return bad('PREFAB_PATH_INVALID','prefabScenePath');
    if(!Array.isArray(e.dependencies)||!e.dependencies.every(d=>resRel(d)))return bad('PREFAB_PATH_INVALID','dependencies');
    if(e.replacesAssetRef!==undefined&&!safeRel(e.replacesAssetRef))return bad('PREFAB_PATH_INVALID','replacesAssetRef');
    if(e.thumbnailRef!==undefined&&!(safeRel(e.thumbnailRef)&&/\.png$/i.test(e.thumbnailRef)))return bad('PREFAB_PATH_INVALID','thumbnailRef');
    if(seen.has(e.assetId))return bad('PREFAB_ID_DUPLICATE','assetId');seen.add(e.assetId);
    const firstPng=e.dependencies.map(d=>resRel(d)).find(d=>/\.png$/i.test(d));
    // stateAssets (optional, candidate.4): [{assetKey,label}] - the block's other pictures, in display order. A malformed list never drops the block: the block stays, the states are dropped with a code.
    let stateAssets=[];
    if(e.stateAssets!==undefined){
      const sa=e.stateAssets,shapeOk=Array.isArray(sa)&&sa.length<=8&&sa.every(x=>x&&typeof x==='object'&&!Array.isArray(x)&&text(x.assetKey,200)&&text(x.label,24))&&new Set(sa.map(x=>x.assetKey)).size===sa.length;
      if(shapeOk)stateAssets=sa.map(x=>({assetKey:x.assetKey,label:x.label}));else problems.push({code:'PREFAB_STATE_INVALID',assetId:id,field:'stateAssets'});
    }
    entries.push({...e,stateAssets,requiredPlayerMethods:e.requiredPlayerMethods||[],sceneKey,thumbnailRef:e.thumbnailRef||firstPng||null});
  });
  return {entries,problems};
}

// Registration rules between the map and the package manifest. -> [{code,ref?,assetId?}]
export function crossCheck(entries,manifest){
  const assets=Array.isArray(manifest?.assets)?manifest.assets:[],byRef=new Map(assets.map(a=>[a.ref,a])),out=[];
  for(const e of entries){
    const card=byRef.get(e.sceneKey);
    if(!card){out.push({code:'PREFAB_NOT_IN_MANIFEST',ref:e.sceneKey,assetId:e.assetId});continue;}
    if(card.placeable!==true)out.push({code:'PREFAB_CARD_NOT_PLACEABLE',ref:e.sceneKey,assetId:e.assetId});
    const dep=new Set((card.dependsOn||[]).map(String));
    for(const d of e.dependencies){const rel=resRel(d);if(rel&&!dep.has(rel))out.push({code:'PREFAB_DEPENDS_MISSING',ref:rel,assetId:e.assetId});}
    if(e.replacesAssetRef&&!byRef.has(e.replacesAssetRef))out.push({code:'PREFAB_REPLACES_UNKNOWN',ref:e.replacesAssetRef,assetId:e.assetId});
  }
  return out;
}

// The manifest card of each block is its identity for the tray and the import (assetKey, e.g. "prefab.spring" in the real package; the map's assetId is only an identity label).
export function annotate(entries,manifest){
  const byRef=new Map((Array.isArray(manifest?.assets)?manifest.assets:[]).map(a=>[a.ref,a]));
  return entries.map(e=>{const c=byRef.get(e.sceneKey);return {...e,cardKey:c?(c.assetKey||c.id):null,thumbnailRef:e.thumbnailRef||(c?.dependsOn||[]).find(d=>/\.png$/i.test(d))||null};});
}
// The grouping facts checked against the manifest: every stateAssets key must be an ordinary manifest entry that is not a block's own scene card; a picture claimed by two blocks belongs to the first.
// The states that fail are dropped with a code, never the block. -> {entries (each with `states:[{assetKey,label,ref}]`), problems}
export function resolveStates(entries,manifest){
  const assets=Array.isArray(manifest?.assets)?manifest.assets:[],byKey=new Map(assets.map(a=>[a.assetKey||a.id,a])),claimed=new Map(),problems=[];
  const out=entries.map(e=>{
    const states=[];
    for(const s of e.stateAssets||[]){
      const a=byKey.get(s.assetKey);
      if(!a){problems.push({code:'PREFAB_STATE_NOT_FOUND',assetId:e.assetId,assetKey:s.assetKey});continue;}
      if(entries.some(x=>x.sceneKey===a.ref)){problems.push({code:'PREFAB_STATE_IS_BLOCK',assetId:e.assetId,assetKey:s.assetKey});continue;}
      if(claimed.has(s.assetKey)){problems.push({code:'PREFAB_STATE_DUPLICATE',assetId:e.assetId,assetKey:s.assetKey,firstBlock:claimed.get(s.assetKey)});continue;}
      claimed.set(s.assetKey,e.assetId);states.push({assetKey:s.assetKey,label:s.label,ref:a.ref});
    }
    return {...e,states};
  });
  return {entries:out,problems};
}
// Reads <package>/prefab-map.json through integrity.json. No file = no prefabs (not an error). -> {entries,problems}
const cache=new Map();
export function loadPrefabMap(rec){
  const folder=rec?.folder;if(!folder)return {entries:[],problems:[]};
  const file=path.join(folder,'prefab-map.json');
  let stat;try{stat=fs.statSync(file);}catch{return {entries:[],problems:[]};}
  const key=folder+'|'+stat.mtimeMs+'|'+stat.size;if(cache.has(key))return cache.get(key);
  const done=v=>{cache.set(key,v);if(cache.size>64)cache.delete(cache.keys().next().value);return v;};
  let index;try{index=JSON.parse(fs.readFileSync(path.join(folder,'integrity.json'),'utf8'));}catch{return done({entries:[],problems:[{code:'PREFAB_MAP_NOT_IN_INTEGRITY'}]});}
  const listed=(index.files||[]).find(f=>f.path==='prefab-map.json');
  if(!listed)return done({entries:[],problems:[{code:'PREFAB_MAP_NOT_IN_INTEGRITY'}]});
  const bytes=fs.readFileSync(file);
  if(sha(bytes)!==listed.sha256)return done({entries:[],problems:[{code:'PREFAB_MAP_HASH'}]});
  let json;try{json=JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/,''));}catch{return done({entries:[],problems:[{code:'PREFAB_MAP_INVALID'}]});}
  const parsed=parsePrefabMap(json),cross=crossCheck(parsed.entries,rec.manifest),dropped=new Set(cross.map(p=>p.assetId));
  const st=resolveStates(annotate(parsed.entries.filter(e=>!dropped.has(e.assetId)),rec.manifest),rec.manifest);
  return done({entries:st.entries,problems:[...parsed.problems,...cross,...st.problems]});
}

// How a manifest card relates to the prefabs: 'own' (the card IS the block's scene) | 'replaced' (the original PNG card the block replaces in the library) | null.
export function prefabView(card,entries){
  if(!card||!Array.isArray(entries))return null;
  const own=entries.find(e=>e.sceneKey===card.ref);if(own)return {kind:'own',prefab:own};
  const rep=entries.find(e=>e.replacesAssetRef&&e.replacesAssetRef===card.ref);if(rep)return {kind:'replaced',prefab:rep};
  return null;
}

// Compatibility, pure part: what the project's scripts do not provide that this block declares it needs. `scan` = {levelMethods, playerMethods, playerGroup} read from the project.
// A block that declares nothing (scriptless, e.g. Platform) is compatible with every project - an empty requirement is never "missing".
export function missingInterfaces(prefab,scan){
  const level=new Set(scan?.levelMethods||[]),player=new Set(scan?.playerMethods||[]);
  return [...(prefab.requiredMethods||[]).filter(m=>!level.has(m)),...(prefab.requiredPlayerMethods||[]).filter(m=>!player.has(m))];
}
