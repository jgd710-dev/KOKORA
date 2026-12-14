// Read-only manifest projection alongside the existing aggregate animation registry.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {packedAssets,projectAssets,assetFile} from './assets/pool.mjs';
import {assetMetadata} from './assets/generic.mjs';
import {registeredMaterialClassification} from './material-classification.mjs';
import {characterMetadata} from './character-metadata.mjs';
import {packageAnimations,packageResource} from './package-animation.mjs';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const materialCache=new WeakMap();
export function installedMaterials(packages,installed){
 let signature;try{signature=JSON.stringify(installed.map(p=>{const r=packages.record(p.packageId,p.version);const stamp=ref=>{const s=fs.statSync(path.join(r.folder,ref));return [ref,s.size,s.mtimeMs,s.ctimeMs];};const index=JSON.parse(fs.readFileSync(path.join(r.folder,'integrity.json'),'utf8'));return [p.key,stamp('manifest.json'),stamp('integrity.json'),...index.files.map(f=>stamp(f.path))];}));}catch(e){if(e.code==='ENOENT')return installedMaterialsFresh(packages,installed);throw e;}
 const old=materialCache.get(packages);if(old?.signature===signature)return structuredClone(old.assets);
 const assets=installedMaterialsFresh(packages,installed);materialCache.set(packages,{signature,assets});return structuredClone(assets);
}
function installedMaterialsFresh(packages,installed){
 const existing=packedAssets().filter(a=>installed.some(p=>p.packageId===a.source.packageId&&p.version===a.source.version)),represented=new Set(existing.map(a=>a.source.packageId+'@'+a.source.version));
 const out=[...existing];
 for(const p of installed){
  // A legacy aggregate may cover only some entries, never the entire manifest.
  const r=packages.record(p.packageId,p.version);
  for(const entry of r.manifest.assets||[]){
   if(existing.some(a=>a.source.packageId===p.packageId&&a.source.version===p.version&&a.source.assetKey===entry.id))continue;
   if(!/\.(png|wav|ogg|mp3|flac)$/i.test(entry.ref||''))continue;
   const file=path.resolve(r.folder,entry.ref),rel=path.relative(r.folder,file);
   if(rel.startsWith('..')||path.isAbsolute(rel)||fs.realpathSync(file).toLowerCase()!==file.toLowerCase())continue;
   const bytes=fs.readFileSync(file),png=bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a',format=path.extname(file).slice(1).toLowerCase();
   if(format==='png'&&(!png||bytes.length<24))continue;
   const classification=registeredMaterialClassification(r,entry,sha(bytes));
   const metadata=assetMetadata({assetId:'pack:'+sha(p.key+':'+entry.id).slice(0,24),displayName:entry.displayName||entry.name||entry.id,
    source:{kind:'INSTALLED_PACK',packageId:p.packageId,version:p.version,assetKey:entry.id},semanticType:entry.semanticType||'UNCLASSIFIED',semanticCategory:entry.semanticCategory,subcategory:entry.subcategory,tags:entry.tags||[],
    size:png?[bytes.readUInt32BE(16),bytes.readUInt32BE(20)]:[0,0],pivot:entry.pivot||[0,0],anchor:entry.anchor||'TOP_LEFT',animationStates:packageAnimations(r,entry),supportedTransforms:[],placementSurface:'UNBOUND',
    provenance:entry.provenance||{sourceType:'PACKAGE_MANIFEST'},license:{status:'SEE_PACKAGE_LICENSE'},sha256:sha(bytes),file,...(!png?{format}:{})});
   out.push({...metadata,...(entry.description?{description:entry.description}:{}),...(entry.resourceRef?{resourceRef:entry.resourceRef}:{}),...(classification?{category:classification.primary,subcategory:classification.secondary,classificationSource:classification.source}:{})});
  }
 }
 return characterMetadata(out,packages);
}
// Original manifest IDs are import identities; the compendium supplies the same
// normalized character/animation projection, including older bundled registries.
export function registeredResources(packages,installed,materials=installedMaterials(packages,installed)){
 return installed.flatMap(p=>{
  const r=packages.record(p.packageId,p.version),entries=r.manifest.assets||[],index=JSON.parse(fs.readFileSync(path.join(r.folder,'integrity.json'),'utf8'));
  const own=materials.filter(a=>a.source?.packageId===p.packageId&&a.source?.version===p.version);
  return entries.map(e=>{
   const sourceHash=index.files.find(f=>f.path===e.ref)?.sha256;
   const grouped=own.find(a=>a.animationStates?.length&&a.sha256===sourceHash&&entries.find(v=>index.files.find(f=>f.path===v.ref)?.sha256===a.sha256)?.id===e.id);
   const a=own.find(a=>a.source?.assetKey===e.id)||grouped;
   const clips=e.animationStates||a?.animationStates||[];
   return {id:e.id||e.assetKey,stableAssetId:p.packageId+':'+(e.assetKey||e.id),packageId:p.packageId,version:p.version,name:a?.displayName||e.displayName||e.name||e.id,category:a?.category||a?.semanticCategory||e.semanticCategory,semanticType:a?.semanticType||e.semanticType,size:a?.size||e.size,pivot:a?.pivot||e.pivot,ref:e.ref,resourceRef:e.resourceRef,description:e.description,tags:a?.tags||e.tags||[],characterId:e.characterId||a?.characterId,resourceRole:e.resourceRole||a?.resourceRole,
    ...(e.moduleDescriptorRef?{moduleDescriptorRef:e.moduleDescriptorRef}:{}),actions:clips.map(c=>({...c,frames:c.frames.map(f=>({...f,ref:f.ref&&index.files.some(v=>v.path===f.ref)?f.ref:f.ref&&r.manifest.starter&&index.files.some(v=>v.path===r.manifest.starter+'/'+f.ref)?r.manifest.starter+'/'+f.ref:index.files.find(v=>v.sha256===f.sha256)?.path}))}))};
  });
 });
}
export function materialFile(packages,bindings,projectId,id){
 const p=bindings.get(projectId);
 if(projectAssets(p).some(a=>a.assetId===id)||packedAssets().some(a=>a.assetId===id))return assetFile(p,id);
 // Exact installed manifest identity; no arbitrary local file path is accepted.
 // Resolve this one image without decoding every animation in every installed pack.
 if(fs.existsSync(packages.home))for(const name of fs.readdirSync(packages.home)){
  const folder=path.join(packages.home,name);if(!fs.statSync(folder).isDirectory())continue;
  for(const version of fs.readdirSync(folder)){
   let r;try{r=packages.record(name,version);}catch{continue;}
   const entry=r.manifest.assets?.find(e=>'pack:'+sha(name+'@'+version+':'+e.id).slice(0,24)===id);
   if(entry&&/\.(png|wav|ogg|mp3|flac)$/i.test(entry.ref||''))return packageResource(r,entry.ref).file;
  }
 }
 throw Error('ASSET_NOT_REGISTERED');
}
