import{storyChapters}from'./story-contract.mjs';
import{connectedStoryDocuments}from'./connected-story.mjs';
import{storySources}from'./story-source.mjs';
// A disposable read-only projection of real project files, not a world model.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {projectFile} from './access.mjs';
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const skip=new Set(['.git','.godot','.kokora','.opencode','node_modules']);
export function gameFiles(root){
 const base=fs.realpathSync(root),output=[];
 // Resolve each real directory once, rather than the root and every ancestor
 // again for every leaf. Links are never traversed; private names stay denied.
 function walk(dir){if(fs.realpathSync(dir)!==path.resolve(dir))throw Error('HUB_LINK_ESCAPE_DENIED');
  for(const e of fs.readdirSync(dir,{withFileTypes:true})){
   if(e.name.startsWith('.')||skip.has(e.name)||e.isSymbolicLink())continue;
   const file=path.join(dir,e.name),rel=path.relative(base,file);
   if(rel.startsWith('..')||path.isAbsolute(rel))throw Error('HUB_OUTSIDE_PROJECT_DENIED');
   if(e.isDirectory())walk(file);else if(e.isFile()){if(/(^|[\\/])\.(?:git|env)|auth|credential|secret|provider|opencode\.json/i.test(rel))throw Error('HUB_PRIVATE_FILE_DENIED');if(fs.realpathSync(file)!==file)throw Error('HUB_LINK_ESCAPE_DENIED');output.push(file);}
  }
 }walk(base);return output.sort();
}
function versionFiles(root,files){
 const index=path.join(root,'.kokora','hub-index.json');
 return fs.existsSync(index)?[...files,projectFile(root,index)].sort():files;
}
export function sourceVersion(root,files=gameFiles(root)){return hash(JSON.stringify(versionFiles(root,files).map(f=>[path.relative(root,f),hash(fs.readFileSync(f))])));}
export async function sourceVersionAsync(root){
 const entries=[];
 for(const file of versionFiles(root,gameFiles(root))){const h=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(file))h.update(chunk);entries.push([path.relative(root,file),h.digest('hex')]);}
 return hash(JSON.stringify(entries));
}
export function sceneIdentity(ref){return hash(ref).slice(0,24);}
const quoted=text=>{try{return JSON.parse(text);}catch{return null;}};
const strings=text=>[...text.matchAll(/"(?:[^"\\]|\\.)*"/g)].map(m=>quoted(m[0])).filter(v=>typeof v==='string');
const trim=text=>text.replace(/^[#>*\s-]+/,'').replace(/\*\*/g,'').trim();
export function inspectProject(project,files=gameFiles(project.rootPath)){
 const config=fs.readFileSync(projectFile(project.rootPath,'project.godot'),'utf8');
 const main=config.match(/^run\/main_scene="(res:\/\/[^"\r\n]+)"/m)?.[1]||null;
 const refs=files.filter(f=>/\.(tscn|gd)$/.test(f)).map(f=>({ref:'res://'+path.relative(project.rootPath,f).replaceAll('\\','/'),text:fs.readFileSync(f,'utf8')}));
 // Inspect only resources already in this project's index. Runtime-built levels
 // may create their camera/player in attached or inherited scripts, not the tscn.
 const byRef=new Map(refs.map(f=>[f.ref,f.text]));
 const levelStructure=ref=>{
  const seen=new Set(),pending=[ref];let camera=false,actor=false;
  while(pending.length){const next=pending.pop();if(seen.has(next))continue;seen.add(next);
   const text=(byRef.get(next)||'').replace(/^\s*#.*$/gm,'');
   camera ||= /type="Camera2D"|\bCamera2D\.new\s*\(/.test(text);
   actor ||= /type="CharacterBody2D"|\bextends\s+CharacterBody2D\b|\bCharacterBody2D\.new\s*\(/.test(text);
   for(const m of text.matchAll(/["'](res:\/\/[^"'\r\n]+\.(?:gd|tscn))["']/g))if(byRef.has(m[1]))pending.push(m[1]);
  }
  return camera&&actor;
 };
 const instantiated=new Set(refs.filter(f=>f.ref.endsWith('.tscn')).flatMap(f=>[...f.text.matchAll(/ext_resource type="PackedScene" path="([^"]+)"/g)].map(m=>m[1])));
 const scriptScenes=new Set(refs.filter(f=>f.ref.endsWith('.gd')).flatMap(f=>[...f.text.matchAll(/(?:change_scene_to_file|load|preload)\(\s*"(res:\/\/[^"\n]+\.tscn)"/g)].map(m=>m[1])));
 const reachable=new Set();function visit(ref){if(reachable.has(ref))return;reachable.add(ref);const text=refs.find(f=>f.ref===ref)?.text||'';for(const m of text.matchAll(/res:\/\/[^"'\s)]+\.(?:gd|tscn|json)/g))visit(m[0]);}if(main)visit(main);
 let explicit=null,indexWarning=null;const indexPath=path.join(project.rootPath,'.kokora','hub-index.json');
 if(fs.existsSync(indexPath)){const file=projectFile(project.rootPath,indexPath);try{explicit=JSON.parse(fs.readFileSync(file,'utf8'));}catch{indexWarning={code:'STORY_INDEX_UNREADABLE',source:'res://.kokora/hub-index.json',message:'索引 JSON 无法读取；未采用其中的剧情或场景声明。'};}}
 const declared=new Map((explicit?.scenes||[]).map(s=>[s.ref,s]));
 const runtimePlans=new Map();
 const mainFile=refs.find(f=>f.ref===main),mainScript=mainFile?.text.match(/ext_resource type="Script" path="([^"]+)"/)?.[1],mainCode=refs.find(f=>f.ref===mainScript)?.text||'';
 // Recognize the existing registry-driven runtime contract from actual code,
 // never a package ID or a filename. Other engines/scenes remain standalone.
 const roomEntry=mainCode.match(/func\s+(\w+)\(ref:\s*Dictionary[^\n]*\):([\s\S]*?)(?=\nfunc\s|$)/);
 const bootEntry=roomEntry&&[...mainCode.matchAll(/func\s+(\w+)\(\):([\s\S]*?)(?=\nfunc\s|$)/g)].find(m=>m[2].includes('world.reset()')&&m[2].includes(roomEntry[1]+'(registry.content.start'));
 const registryRuntime=roomEntry&&bootEntry&&roomEntry[2].includes('registry.instantiate(ref)')&&roomEntry[2].includes('add_child(room)')&&roomEntry[2].includes('ref.room_id');
 // Only project indexes actually referenced by the current scene/script chain.
 // Unused historical indexes never become an invented world topology.
 for(const ref of [...reachable].filter(r=>r.endsWith('.json'))){
  const file=projectFile(project.rootPath,ref.slice(6));if(!fs.existsSync(file))continue;
  let data;try{data=JSON.parse(fs.readFileSync(file,'utf8'));}catch{continue;}
  for(const group of [data.scenes,data.rooms])for(const item of Object.values(group||{})){
   const sceneRef=item?.ref||item?.scene;if(typeof sceneRef!=='string'||!refs.some(f=>f.ref===sceneRef&&f.ref.endsWith('.tscn')))continue;
   if(!declared.has(sceneRef))declared.set(sceneRef,{name:item.name||item.displayName,region:item.region||null});visit(sceneRef);
   if(registryRuntime&&data.rooms){const roomId=Object.entries(data.rooms).find(([,r])=>r===item)?.[0],entrance=Object.keys(item.entrances||{}).find(id=>(item.checkpoints||[]).includes(id))||Object.keys(item.entrances||{})[0];
    if(roomId&&entrance)runtimePlans.set(sceneRef,{rootScene:main,bootMethod:bootEntry[1],enterMethod:roomEntry[1],arguments:[{room_id:roomId,entrance_id:entrance},true],source:mainScript,index:ref,bounds:item.bounds||null});
   }
  }
 }
 const excluded=[],scenes=[];
 for(const file of refs.filter(f=>f.ref.endsWith('.tscn'))){
  const node=file.text.match(/^\[node name="([^"]+)"(?: type="([^"]+)")?[^\n]*\]/m);
  const independentLevel=node?.[2]==='Node2D'&&levelStructure(file.ref)&&!/(?:^|[\/_.-])(?:tests?|fixtures?|debug|examples?)(?:[\/_.-]|$)/i.test(file.ref);
  const auxiliary=/(?:^|\/)(?:addons|assets|\d*_?presets|prefabs|components)(?:\/|$)/i.test(file.ref)||['Control','CanvasLayer','AnimatedSprite2D','Sprite2D','CharacterBody2D','Area2D'].includes(node?.[2]);
  if(auxiliary||instantiated.has(file.ref)&&file.ref!==main&&!declared.has(file.ref)&&!independentLevel){excluded.push({ref:file.ref,reason:auxiliary?'RESOURCE_OR_HELPER':'INSTANCED_RESOURCE'});continue;}
  if(node?.[2]!=='Node2D'&&!declared.has(file.ref)&&file.ref!==main){excluded.push({ref:file.ref,reason:'UNCONFIRMED_SCENE_TYPE'});continue;}
  if(file.ref===main&&runtimePlans.size){excluded.push({ref:file.ref,reason:'RUNTIME_BOOTSTRAP_MENU',levels:[...runtimePlans.keys()]});continue;}
  const entry=declared.get(file.ref),script=file.text.match(/ext_resource type="Script" path="([^"]+)"/)?.[1];
  // An independently authored level need not be linked from the current main scene.
  // Require a spatial root, camera and actor; helper/test scenes remain excluded.
  if(script&&!reachable.has(file.ref)&&!entry&&!independentLevel){excluded.push({ref:file.ref,reason:'UNLINKED_SCRIPTED_SCENE'});continue;}
  const gd=refs.find(f=>f.ref===script)?.text||'';
  const ancestors=new Set();let inherited=script,startupCode='';while(inherited&&!ancestors.has(inherited)){ancestors.add(inherited);const text=byRef.get(inherited)||'';startupCode+='\n'+text;inherited=text.match(/^\s*extends\s+["'](res:\/\/[^"'\r\n]+\.gd)["']/m)?.[1];}
  const rootScriptTitle=gd.match(/^#\s*「([^」]+)」/m)?.[1];
  scenes.push({id:sceneIdentity(file.ref),ref:file.ref,name:entry?.name||rootScriptTitle||node?.[1]||path.basename(file.ref),region:entry?.region||null,
   capturePlan:runtimePlans.get(file.ref)||null,
   captureStartup:/var\s+game_started\s*(?::\s*bool\s*)?:?=\s*false\b/.test(startupCode)&&startupCode.includes('Start new run with seed (replaces active run)')&&startupCode.includes('func _menu_action(index: int)')?{kind:'BUTTON',text:'Start new run with seed (replaces active run)',expectedProperty:'game_started'}:/var\s+started\s*(?::\s*bool\s*)?:?=\s*false\b/.test(startupCode)&&startupCode.includes('director.start_run()')&&startupCode.includes('is_action_just_pressed("restart")')?{kind:'ACTION',action:'restart',expectedProperty:'started'}:null,contentKind:runtimePlans.has(file.ref)?'RUNTIME_LEVEL':'STATIC_SCENE',role:file.ref===main?'MAIN':declared.has(file.ref)?'DECLARED':independentLevel?'INDEPENDENT_LEVEL':scriptScenes.has(file.ref)&&reachable.has(file.ref)?'REFERENCED':'UNCONFIRMED',script,sceneSha256:hash(file.text),source:'Godot project files',topology:'NOT_CONFIRMED'});
 }
 scenes.sort((a,b)=>(a.ref===main?-1:b.ref===main?1:a.ref.localeCompare(b.ref)));
 {const seen=new Map();for(const s of scenes)seen.set(s.name,(seen.get(s.name)||0)+1);for(const s of scenes)if(seen.get(s.name)>1)s.name=s.name+'（'+path.basename(s.ref)+'）';}   // same root name in several files: show the file name too
 const declaredStory=storySources(project,refs,explicit),chapters=[],storyWarnings=[...(indexWarning?[indexWarning]:[]),...declaredStory.warnings];
 for(const scene of scenes.filter(s=>s.role!=='UNCONFIRMED')){
  const attached=new Set();const follow=ref=>{if(attached.has(ref))return;attached.add(ref);const text=refs.find(f=>f.ref===ref)?.text||'';for(const m of text.matchAll(/res:\/\/[^"'\s)]+\.(?:gd|tscn)/g))follow(m[0]);};follow(scene.ref);
  const connectedScripts=refs.filter(f=>f.ref.endsWith('.gd')&&attached.has(f.ref));
 const linked=connectedStoryDocuments(project,scene,connectedScripts);chapters.push(...linked.chapters.filter(c=>!declaredStory.consumed.has(scene.ref+'\0'+c.source)));storyWarnings.push(...linked.warnings);
  for(const source of connectedScripts){const gd=source.text;
  // Only literal dialogue arrays connected to the scene's root script.
  for(const m of gd.matchAll(/(?:var|const)\s+(\w*(?:dialogue|lines)\w*)\s*(?::[^=\n]+)?\s*:?=\s*\[([\s\S]*?)\]/gi)){
   const lines=strings(m[2]);if(!lines.length||!new RegExp('\\b'+m[1]+'\\s*\\[').test(gd))continue;
   const heading=lines[0].replace(/^[^：:]{1,20}[：:]\s*/,'');
   const events=[...gd.matchAll(/func\s+(\w+)\([^\n]*\)[^\n]*:\s*\n([\s\S]*?)(?=\nfunc\s|$)/g)].flatMap(f=>{
    const texts=[...f[2].matchAll(/(?:show_hint\(|\.text\s*=\s*)("(?:[^"\\]|\\.)*")/g)].map(m=>quoted(m[1])).filter(Boolean);
    return texts.filter(t=>!t.includes('%s')&&!t.includes('按 R')).map(t=>({id:hash(scene.ref+f[1]+t).slice(0,16),title:t.split(/[——\n。，]/)[0].slice(0,28),description:t,source:source.ref,method:f[1],state:'SOURCE_CONNECTED'}));
   });
   events.splice(Math.max(0,events.length-1),0,{id:hash(scene.ref+source.ref+m[1]).slice(0,16),title:'对话 · '+lines.length+'句',source:source.ref,method:m[1],state:'SOURCE_CONNECTED'});
   chapters.push({id:hash(scene.ref+source.ref+m[1]).slice(0,20),name:heading.split(/[，。]/)[0],title:heading,description:'真实场景中的对话与事件，已找到对应源码。',sceneId:scene.id,sceneRef:scene.ref,source:source.ref,state:'SOURCE_CONNECTED',lines,events});
  }
 }
 }
 chapters.push(...declaredStory.chapters,...storyChapters(project,files));
 return {projectId:project.projectId,mainScene:main,scenes,excluded,chapters,storyWarnings,connections:[],topology:'NOT_CONFIRMED'};
}

// An on-demand read of the same index, not a second index or a gameplay verdict.
export function projectIndexView(project,view){
 if(!['story','scenes'].includes(view))throw Error('HUB_INDEX_VIEW_REQUIRED');
 const index=inspectProject(project);
 return {projectId:project.projectId,rootPath:project.rootPath,view,pageDisplayVerified:false,gameplayVerified:false,...(view==='story'?{chapters:index.chapters.map(({body,...chapter})=>({...chapter,...(body!==undefined?{bodyChars:body.length,bodyLines:body.split(/\r?\n/).length}:{})})),storyWarnings:index.storyWarnings}:{scenes:index.scenes.map(({id,ref,name,role,contentKind})=>({id,ref,name,role,contentKind})),excluded:index.excluded}),note:'Fresh existing index; file/index success is not proof of UI display, screenshot generation or interactive gameplay.'};
}

