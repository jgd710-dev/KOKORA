import fs from 'node:fs';
import path from 'node:path';
// Observe only this frozen task root. No project inventory or binary hashing on chat.
// Bounded observation is supporting evidence, never an authorization mechanism.
export function observeTaskFiles(root,{maxPaths=2000,watch=fs.watch}={}){
 const base=fs.realpathSync(root),events=new Map(),warnings=new Set();let watcher,closed=false,result;
 const ignored=new Set(['.git','.godot','.openloaf','node_modules','.infinite-canvas','.opencode']);
 // Hub-owned metadata the user edits while the AI works (build tray). Exact path only: every other .kokora file is still observed.
 const hubMetadata=rel=>/^\.kokora\/build-tray\.json(\.tmp-\d+|\.damaged-.*)?$/.test(String(rel).split(path.sep).join('/'));
 const allowed=rel=>rel&&!hubMetadata(rel)&&!path.isAbsolute(rel)&&!rel.split(/[\\/]/).some(x=>x==='..'||ignored.has(x)||x.startsWith('.env')||/auth|credential|provider|secret/i.test(x));
 const event=(type,name)=>{
  try{
   if(!name){warnings.add('EVENT_PATH_UNAVAILABLE');return;}
   const rel=String(name).split(path.sep).join('/');if(!allowed(rel))return;
   const full=path.resolve(base,rel);let parent=path.dirname(full);
   // Reject directory links/junctions, including for a deleted file.
   while(!fs.existsSync(parent)&&parent!==base)parent=path.dirname(parent);
   const actual=fs.realpathSync(parent),tail=path.relative(base,actual);
   if(tail.startsWith('..')||path.isAbsolute(tail))return;
   if(fs.existsSync(full)){
    const stat=fs.lstatSync(full);if(stat.isSymbolicLink()||stat.isDirectory())return;
    const real=path.relative(base,fs.realpathSync(full));if(real.startsWith('..')||path.isAbsolute(real))return;
   }
   if(events.size>=maxPaths&&!events.has(rel)){warnings.add('OBSERVATION_PATH_BUDGET');return;}
   events.set(rel,{path:rel,kind:fs.existsSync(full)?'changed':'deleted',before:null,after:null,evidence:'FILESYSTEM_EVENT',event:type});
  }catch{warnings.add('OBSERVATION_EVENT_UNAVAILABLE');}
 };
 try{watcher=watch(base,{recursive:true},event);watcher.on('error',()=>warnings.add('OBSERVATION_UNAVAILABLE'));watcher.unref?.();}
 catch{warnings.add('OBSERVATION_UNAVAILABLE');}
 return {async finish(){
  if(result)return result;
  // Let already completed native writes reach the task-local event observer.
  await new Promise(resolve=>setTimeout(resolve,25));
  if(!closed){closed=true;try{watcher?.close();}catch{warnings.add('OBSERVATION_CLOSE_FAILED');}}
  result={changes:[...events.values()],observation:{method:'FROZEN_ROOT_FILESYSTEM_EVENTS',complete:warnings.size===0,warnings:[...warnings],maxPaths,hashInventory:false}};return result;
 }};
}
