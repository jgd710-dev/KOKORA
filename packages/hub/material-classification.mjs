// Read-only join of existing package metadata. No filename inference or asset rewriting.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {assetClassification} from './asset-categories.mjs';
const aliases={PLAYER_SPAWN:'PLAYER',FLOATING_PLATFORM:'PLATFORM',MOVING_PLATFORM:'PLATFORM',FALLING_PLATFORM:'PLATFORM',SPIKE_HAZARD:'TRAP',BOUNCE_PAD:'OBJECT',ENEMY_PATROL:'ENEMY',GOAL:'OBJECT',BACKGROUND_FAR:'FAR',BACKGROUND_MID:'MIDGROUND'};
// Compatibility for the reviewed production HUD documents, not a filename classifier.
// Names below identify exact records in generation.json; an unverified/other pack falls back.
const hudIcons={icon_double_jump:'技能图标',icon_slide:'技能图标',icon_potion:'道具图标',icon_soul:'道具图标',icon_sword:'装备图标',icon_sanctuary:'图标'};
function registeredHudSubtype(record,entry,imageHash){
 if(record.manifest?.packageId!=='kokora.assets.mv-scenes'||entry.semanticType!=='HUD'||entry.subcategory)return null;
 try{
  const integrity=JSON.parse(fs.readFileSync(path.join(record.folder,'integrity.json'),'utf8'));
  const refs=['09_ui/hud/docs/asset_manifest.json','09_ui/hud/docs/generation.json'];
  const read=ref=>{const file=path.join(record.folder,ref),expected=integrity.files.find(f=>f.path===ref);if(!expected||fs.realpathSync(file).toLowerCase()!==path.resolve(file).toLowerCase())throw Error('UNVERIFIED_METADATA');const bytes=fs.readFileSync(file);if(crypto.createHash('sha256').update(bytes).digest('hex')!==expected.sha256)throw Error('UNVERIFIED_METADATA');return JSON.parse(bytes);};
  const [hud,generation]=refs.map(read),asset=hud.assets.find(a=>'09_ui/hud/'+a.path===entry.ref&&a.sha256===imageHash);if(!asset)return null;
  const names=new Set(generation.map(g=>g.name));let secondary;
  for(const [name,category] of Object.entries(hudIcons))if(names.has(name)&&asset.path===`assets/icons/${name}.png`)secondary=category;
  if(names.has('menu_background')&&asset.path==='assets/menu/menu_background.png')secondary='菜单背景';
  if(names.has('bar_frame')&&names.has('bar_fill')&&Object.keys(hud.bar_alignment||{}).some(name=>['frame','empty','fill'].some(part=>asset.path===`assets/bars/${name}_${part}.png`)))secondary='界面框架';
  return secondary?{primary:'UI-HUD',secondary,source:{kind:'VERIFIED_PACKAGE_HUD_METADATA',refs,imageHash}}:null;
 }catch{return null;}
}
function registeredAudioSubtype(record,entry,fileHash){
 if(!['AUDIO','BGM','AMBIENCE','SFX','SOUND'].includes(entry.semanticType)||entry.subcategory)return null;
 try{
  const prefix=record.manifest.starter?record.manifest.starter+'/':'',ref=prefix+'Audio/audio-index.json',indexBytes=fs.readFileSync(path.join(record.folder,'integrity.json'));
  if(crypto.createHash('sha256').update(indexBytes).digest('hex')!==record.receipt?.integrityHash)return null;
  const index=JSON.parse(indexBytes),expected=index.files.find(f=>f.path===ref);if(!expected)return null;
  const file=path.resolve(record.folder,ref);if(fs.realpathSync(file).toLowerCase()!==file.toLowerCase())return null;
  const bytes=fs.readFileSync(file);if(crypto.createHash('sha256').update(bytes).digest('hex')!==expected.sha256)return null;
  const metadata=JSON.parse(bytes),local=entry.ref.startsWith(prefix)?entry.ref.slice(prefix.length):entry.ref,rows=(metadata.files||[]).filter(a=>a.ref===local&&a.sha256===fileHash);if(rows.length!==1)return null;
  const secondary={BGM:'BGM',AMBIENCE:'环境音',SFX:'音效'}[String(rows[0].category).toUpperCase()];return secondary?{primary:'音频',secondary,source:{kind:'VERIFIED_PACKAGE_AUDIO_METADATA',ref,fileHash}}:null;
 }catch{return null;}
}
export function registeredMaterialClassification(record,entry,imageHash){
 const audio=registeredAudioSubtype(record,entry,imageHash);if(audio)return audio;
 const hud=registeredHudSubtype(record,entry,imageHash);if(hud)return hud;
 const declared=assetClassification(entry);if(declared.primary!=='未分类')return {...declared,source:{kind:'PACKAGE_MANIFEST'}};
 try{
  const integrity=JSON.parse(fs.readFileSync(path.join(record.folder,'integrity.json'),'utf8'));
  const read=ref=>{const file=path.join(record.folder,ref),expected=integrity.files.find(f=>f.path===ref);if(!expected||fs.realpathSync(file).toLowerCase()!==path.resolve(file).toLowerCase())throw Error('UNVERIFIED_METADATA');const bytes=fs.readFileSync(file);if(crypto.createHash('sha256').update(bytes).digest('hex')!==expected.sha256)throw Error('UNVERIFIED_METADATA');return JSON.parse(bytes);};
  const provenanceRef='provenance/assets.json',registryRef='starter/config/module-registry.json';
  const provenance=read(provenanceRef),registry=read(registryRef),matches=provenance.filter(p=>p.sha256===imageHash&&p.asset_id);
  if(matches.length!==1)return null;const asset=matches[0],candidates=Object.entries(registry).filter(([,d])=>d.seed_asset_id===asset.asset_id),exact=candidates.filter(([,d])=>d.visual_ref===asset.alias);
  const facts=(exact.length?exact:candidates).map(([type])=>assetClassification({semanticType:aliases[type]||type})).filter(c=>c.primary!=='未分类');
  if(!facts.length||facts.some(c=>c.primary!==facts[0].primary||c.secondary!==facts[0].secondary))return null;
  return {...facts[0],source:{kind:'VERIFIED_PACKAGE_REGISTRY',refs:[provenanceRef,registryRef],assetId:asset.asset_id,imageHash}};
 }catch{return null;}
}
