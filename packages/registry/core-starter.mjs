// A versioned creation recipe over an already trusted installed package; never changes the source.
import fs from 'node:fs';import fsp from 'node:fs/promises';import path from 'node:path';import crypto from 'node:crypto';
import {declarativeProfile,declarativePlan} from './declarative-starter.mjs';
const profile=JSON.parse(fs.readFileSync(new URL('./core/amber-glade/profile.json',import.meta.url)));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
export function coreProfile(record){const declared=declarativeProfile(record);if(declared)return declared;const s=profile.source;if(record.manifest.packageId!==s.packageId||record.manifest.packageVersion!==s.packageVersion)return null;
 if(record.receipt.zipHash!==s.zipSha256||sha(fs.readFileSync(path.join(record.folder,'manifest.json')))!==s.manifestSha256)return null;return profile;}
const within=(r,f)=>{const p=path.relative(r,f);return p!=='..'&&!p.startsWith('..'+path.sep)&&!path.isAbsolute(p)};
async function exact(root,rel){const file=path.resolve(root,rel);if(!within(root,file)||await fsp.realpath(file)!==file)throw Error('CORE_PATH_UNSAFE');return file;}
export async function corePlan(record,projectId){
 const p=coreProfile(record);if(!p||!/^[-\w]{1,100}$/.test(projectId||''))throw Error('CORE_SOURCE_INCOMPATIBLE');
 if(p.kind)return declarativePlan(record,projectId,p);
 if(await fsp.realpath(record.folder)!==path.resolve(record.folder))throw Error('CORE_PATH_UNSAFE');
 const ib=await fsp.readFile(path.join(record.folder,'integrity.json'));if(sha(ib)!==record.receipt.integrityHash)throw Error('CORE_SOURCE_CHANGED');const index=JSON.parse(ib).files;
 const prefix=record.manifest.starter+'/';
 const legal=new Set([...(record.manifest.licenses||[]),...(record.manifest.provenance||[])].map(x=>x.ref));
 const take=rel=>legal.has(prefix+rel)||rel.startsWith('.opencode/skills/')||/^_Consumer\/platformer_core\/[^/]+\.gd(?:\.uid)?$/.test(rel)||['_Consumer/platformer/main.gd','_Consumer/platformer/actor.gd'].some(x=>rel===x||rel===x+'.uid')||
  /^Characters\/(?:frames|ShowcaseGaitPatchV2\/frames)\/.*\.png$/.test(rel)||rel==='Characters/ShowcaseGaitPatchV2/docs/mapping.json'||
  /^(?:Enemies\/[^/]+|Boss\/Bellroot)\/(?:frames\/.*\.png|metadata\.json)$/.test(rel)||
  /^_Updates\/Pack04-light\/VFX\/(?:Runtime_v2\/.*\.(png|json)|recommended_runtime_manifest\.json)$/.test(rel)||
  /^(?:_Updates\/Pack04-light\/)?HUD\/components\/(?:life_full|life_empty|collection_counter|boss_fill_empty|boss_fill_full|boss_housing)\.png$/.test(rel)||
  /^Environment\/interactive\/.*\.png$/.test(rel)||['Environment/backgrounds/grass_far.png','Environment/modules/grass_decor.png'].includes(rel)||/^Tilesets\/grass\/.*\.png$/.test(rel)||rel==='RoomPresets/sungrass.json';
 const copied=index.filter(f=>f.path.startsWith(prefix)&&take(f.path.slice(prefix.length))).map(f=>({...f,relative:f.path.slice(prefix.length)}));
 const fxRef=prefix+'_Updates/Pack04-light/VFX/recommended_runtime_manifest.json',fxEntry=index.find(f=>f.path===fxRef);if(!fxEntry)throw Error('CORE_DEPENDENCY_MISSING');const fb=await fsp.readFile(await exact(record.folder,fxRef));if(sha(fb)!==fxEntry.sha256)throw Error('CORE_SOURCE_CHANGED');
 for(const group of JSON.parse(fb).groups){let found=false;for(const base of [prefix+'_Updates/Pack04-light/VFX/',prefix+'VFX/']){const entries=index.filter(f=>f.path.startsWith(base+group.preferred_runtime_path+'/')&&/\.(png|json)$/.test(f.path));if(entries.length){for(const f of entries)if(!copied.some(c=>c.path===f.path))copied.push({...f,relative:f.path.slice(prefix.length)});found=true;break;}}if(!found)throw Error('CORE_DEPENDENCY_MISSING');}
 const audioRef=prefix+'Audio/audio_manifest.json',a=index.find(f=>f.path===audioRef);if(!a)throw Error('CORE_DEPENDENCY_MISSING');const ab=await fsp.readFile(await exact(record.folder,audioRef));if(sha(ab)!==a.sha256)throw Error('CORE_SOURCE_CHANGED');
 const events=new Set(['jump','land','collect','stomp','bounce','block_break','checkpoint','hurt','defeat']);const audio=JSON.parse(ab).assets.filter(a=>events.has(a.event));
 for(const a of audio){const ref=prefix+'Audio/SFX/'+a.file,f=index.find(f=>f.path===ref);if(!f)throw Error('CORE_DEPENDENCY_MISSING');copied.push({...f,relative:ref.slice(prefix.length)});}
 const config='config_version=5\n[application]\nconfig/use_custom_user_dir=true\nconfig/custom_user_dir_name='+JSON.stringify('KOKORAHubGames/'+projectId)+'\nconfig/name="Amber Glade · Sungrass Trail"\nrun/main_scene="res://Core/main.tscn"\n[display]\nwindow/size/viewport_width=1280\nwindow/size/viewport_height=720\nwindow/size/window_width_override=1280\nwindow/size/window_height_override=720\n[rendering]\nrenderer/rendering_method="gl_compatibility"\nenvironment/defaults/default_clear_color=Color(0.035,0.045,0.06,1)\n';
 const generated={'project.godot':Buffer.from(config),'Core/audio.json':Buffer.from(JSON.stringify({assets:audio},null,2))};
 for(const f of ['main.gd','main.tscn','terrain.gd','trail.tscn'])generated['Core/'+f]=await fsp.readFile(new URL('./core/amber-glade/'+f,import.meta.url));
 generated['AGENTS.md']=Buffer.from('# Core project\nExisting player, actor and mechanism implementations are real Godot code. Extend them freely.\nThe installed original package and independent assets remain available through hub_assets scope=installed.\nFull Demo examples not copied here can be read with hub_reference using source packageId/version and a package-relative ref (for example starter/Stage6/showcase.gd). This is optional read-only reference, not an obligatory tool order.\nThis project contains a small complete Sungrass Trail starting level with named terrain/route nodes (Core/trail.tscn), shared textures, and original gameplay scripts. The Core is internal implementation. The starting environment retains, the original physics, mechanisms, enemy/Boss logic, HUD and local saves. Additional visual presets/director and BGM remain in the read-only original Demo reference.\n');
 const recipeFingerprint=sha(JSON.stringify({profile:p,copied:copied.map(f=>[f.relative,f.sha256]),templates:Object.entries(generated).filter(([k])=>k!=='project.godot').map(([k,b])=>[k,sha(b)])}));
 generated['.kokora/core-source.json']=Buffer.from(JSON.stringify({schemaVersion:1,profileId:p.profileId,recipeFingerprint,source:p.source,projectId,entry:p.scene,files:copied.map(({path,relative,sha256,bytes})=>({sourceRef:path,path:relative,sha256,bytes})),generated:Object.fromEntries(Object.entries(generated).map(([k,b])=>[k,sha(b)]))},null,2));
 return {profile:p,recipeFingerprint,copied,generated,bytes:copied.reduce((n,f)=>n+f.bytes,0)+Object.values(generated).reduce((n,b)=>n+b.length,0)};
}
export async function createCore(record,target,{projectId}={}){
 const began=performance.now(),plan=await corePlan(record,projectId),dest=path.resolve(target);if(await fsp.realpath(path.dirname(dest))!==path.dirname(dest))throw Error('CORE_PATH_UNSAFE');await fsp.mkdir(dest);
 for(const f of plan.copied){const source=await exact(f.sourceFolder||record.folder,f.path),file=path.join(dest,f.relative);if(!within(dest,file))throw Error('CORE_PATH_UNSAFE');await fsp.mkdir(path.dirname(file),{recursive:true});await fsp.copyFile(source,file,fs.constants.COPYFILE_EXCL);if(sha(await fsp.readFile(file))!==f.sha256)throw Error('CORE_SOURCE_CHANGED');}
 for(const [rel,b]of Object.entries(plan.generated)){const f=path.join(dest,rel);await fsp.mkdir(path.dirname(f),{recursive:true});await fsp.writeFile(f,b,{flag:'wx'});}
 return {profileId:plan.profile.profileId,recipeFingerprint:plan.recipeFingerprint,files:plan.copied.length+Object.keys(plan.generated).length,bytes:plan.bytes,copyMs:performance.now()-began,entry:plan.profile.scene,gameplaySourceUnchanged:true};
}
export async function coreCopyMatches(record,folder,{projectId}={}){try{const plan=await corePlan(record,projectId);for(const f of plan.copied){const b=await fsp.readFile(await exact(folder,f.relative));if(sha(b)!==f.sha256)return false;}for(const [rel,b]of Object.entries(plan.generated))if(sha(await fsp.readFile(await exact(folder,rel)))!==sha(b))return false;return true;}catch{return false;}}
