import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
// A small adapter for metadata already present in installed packages, not image inference.
export function characterMetadata(assets,packages){
 const records=new Map();
 for(const a of assets){const key=a.source?.packageId+'@'+a.source?.version;if(a.source?.kind==='INSTALLED_PACK'&&!records.has(key)){try{records.set(key,packages.record(a.source.packageId,a.source.version));}catch{records.set(key,null);}}}
 const result=assets.map(a=>{
  const record=records.get(a.source?.packageId+'@'+a.source?.version),entry=record?.manifest.assets?.find(e=>e.id===a.source.assetKey);
  return {...a,...(entry?.characterId?{characterId:entry.characterId,characterName:entry.characterName,resourceRole:entry.resourceRole==='PORTRAIT'?'PORTRAIT':'RUNTIME',characterIdentitySource:'PACKAGE_MANIFEST'}:{})};
 });
 for(const [key,record] of records){if(!record)continue;
  const read=ref=>{const index=JSON.parse(fs.readFileSync(path.join(record.folder,'integrity.json'),'utf8')),expected=index.files.find(f=>f.path===ref);if(!expected)throw Error('UNREGISTERED_METADATA');const f=path.resolve(record.folder,ref);if(fs.realpathSync(f).toLowerCase()!==f.toLowerCase())throw Error('UNSAFE_METADATA');const b=fs.readFileSync(f);if(crypto.createHash('sha256').update(b).digest('hex')!==expected.sha256)throw Error('CHANGED_METADATA');return b.toString('utf8');};
  try{
   const visuals=JSON.parse(read('starter/visual-assets.json')),runtime=read('starter/visual-layer.gd');
   const player=result.find(a=>a.source.packageId+'@'+a.source.version===key&&a.source.assetKey==='player'),animation=result.find(a=>a.source.packageId+'@'+a.source.version===key&&a.source.assetKey==='player_animation');
   if(!player||!animation||!visuals.player_states||player.sha256!==visuals.assets?.player?.derived_sha256||!animation.animationStates.some(c=>c.frames.some(f=>f.sha256===player.sha256)))continue;
   // Same explicit player registry plus byte-identical registered first frame.
   for(const a of [player,animation])Object.assign(a,{characterId:'player',characterName:'主角',characterIdentitySource:'VERIFIED_PLAYER_STATES_AND_IDENTICAL_FRAME'});
   const fps=Number(runtime.match(/set_animation_speed\(state,\s*(\d+(?:\.\d+)?)\)/)?.[1]);
   const looping=runtime.match(/set_animation_loop\(state,state in \[([^\]]+)\]/)?.[1].match(/"[^"]+"/g)?.map(s=>JSON.parse(s));
   if(fps>0&&looping)animation.animationStates=animation.animationStates.map(c=>({...c,fps,loop:looping.includes(c.name),playbackSource:'VERIFIED_GODOT_VISUAL_LAYER'}));
  }catch{/* Missing provenance retains separate raw file cards; no guessed identity. */}
 }
 return result;
}
