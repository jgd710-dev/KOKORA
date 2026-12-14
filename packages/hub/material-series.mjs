// Presentation-only series view. Exact approved configuration, never the draft map.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {packageResource} from './package-animation.mjs';import {characterCards} from './characters.mjs';import {materialCards,materialSourceKey} from './material-presentation.mjs';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
export const pilotConfig=JSON.parse(fs.readFileSync(new URL('./material-series-pilot.json',import.meta.url),'utf8'));
export function discoverMaterialSeries(installed,packages,config=pilotConfig){
 return (config.series||[]).map(s=>{const members=[];for(const spec of s.members){const p=installed.find(p=>p.packageId===spec.packageId&&p.version===spec.version);if(!p)continue;try{const r=packages.record(p.packageId,p.version),mb=fs.readFileSync(path.join(r.folder,'manifest.json')),ib=fs.readFileSync(path.join(r.folder,'integrity.json'));if(hash(mb)!==spec.manifestSha256||hash(ib)!==spec.integritySha256||r.receipt.integrityHash!==spec.integritySha256||r.receipt.zipHash!==spec.zipSha256||(r.manifest.packageType||'toolkit')!==spec.packageType)continue;members.push({...p});}catch{}}
  return {id:s.id,name:s.name,members:members.map(p=>({key:p.key,packageId:p.packageId,version:p.version,name:p.name,packageType:p.packageType||'toolkit'}))};}).filter(s=>s.members.length);
}
// Called inside the existing indexing Worker; WAV is self-contained, no scene/animation guesses.
export function wavEquivalenceProofs(record,assets){
 const index=JSON.parse(fs.readFileSync(path.join(record.folder,'integrity.json'),'utf8')),proofs=[];
 for(const a of assets){const e=record.manifest.assets.find(e=>e.id===a.source?.assetKey);if(!e||!/^AUDIO$|^SFX$|^UI_SFX$|^VOICE$|^COMBAT_SFX$|^INTERACTION_SFX$/.test(a.semanticType)||!e.ref.toLowerCase().endsWith('.wav')||e.resourceRef||e.dependsOn?.length||e.animationStates?.length||a.animationStates?.length||a.character||a.characterId)continue;
  const v=packageResource(record,e.ref,index),b=v.bytes;if(b.length<12||b.toString('ascii',0,4)!=='RIFF'||b.toString('ascii',8,12)!=='WAVE'||v.sha256!==a.sha256)continue;proofs.push({key:materialSourceKey(a),proof:{complete:true,mainSha256:a.sha256,dependencies:[]}});
 }return proofs;
}
export async function loadMaterialSeries({seriesId,packages,index,config=pilotConfig}){
 const all=await packages.list({metadataOnly:true}),found=discoverMaterialSeries(all,packages,config).find(s=>s.id===seriesId);if(!found)throw Error('未找到已确认且完整性身份匹配的素材系列，请重新选择单包。');
 const resources=[],proofs=new Map();for(const member of found.members){const p=all.find(p=>p.key===member.key);await packages.verify(packages.record(p.packageId,p.version));const result=await index.load(p);resources.push(...result.assets.map(a=>({...a,resourceId:a.source?.assetKey})));for(const v of result.equivalenceProofs||[])proofs.set(v.key,v.proof);}
 // Recheck approved membership after asynchronous verification/index work.
 const fresh=discoverMaterialSeries(await packages.list({metadataOnly:true}),packages,config).find(s=>s.id===seriesId);if(JSON.stringify(fresh?.members.map(m=>m.key))!==JSON.stringify(found.members.map(m=>m.key)))throw Error('素材系列来源已变化，请重试。');
 const browse=characterCards(resources),cards=materialCards(browse,{proofs,seriesForSource:()=>seriesId});
 return {series:found,installed:resources,project:[],displayCards:cards.cards,counts:{rawResources:resources.length,preFoldCards:browse.length,visibleCards:cards.cards.length,retainedSources:cards.cards.reduce((n,c)=>n+c.members.reduce((k,a)=>k+(a.character?.resources?.length||1),0),0)}};
}
