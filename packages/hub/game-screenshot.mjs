// One bounded, fresh player viewport, using the existing capture runner on an
// isolated game copy. No arbitrary path, command, desktop or live-window access.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';
import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {fileURLToPath} from 'node:url';import {crc32,inflateSync} from 'node:zlib';
import {projectWork} from './project-work.mjs';
import {projectFile} from './access.mjs';
import {attachmentParts} from '../../apps/web/src/canvas-context/context.mjs';
const busy=new Set(),execute=promisify(execFile),MAX_BYTES=4*1024*1024;
// Public plugin observation only: never changes chat parameters or permissions.
export function viewportModelCapabilities(){const caps=new Map();return {observe:async({sessionID,model})=>{const value=model?.capabilities?.input?.image;if(typeof value==='boolean'){caps.set(sessionID,value);if(caps.size>16)caps.delete(caps.keys().next().value);}else caps.delete(sessionID);},get:sessionID=>caps.get(sessionID)};}
// Engine output is judged line by line. The ONE tolerated line is Godot's shutdown report "ERROR: N resources still in use at exit" (with its "at:" detail): it is printed AFTER the capture is complete and
// the process exited normally (seen with scenes that were playing audio), so it becomes a warning. Any other SCRIPT ERROR / Parse Error / ERROR: line still fails, and the image and capture record are still
// verified afterwards, so a crash, timeout, non-zero exit or empty/invalid picture is never excused by this.
export function classifyEngineOutput(text){
 const warnings=[],kept=[];
 for(const line of String(text).split(/\r?\n/)){
  if(/^ERROR: \d+ resources? still in use at exit\b/.test(line)){warnings.push(line.trim());continue;}
  if(warnings.length&&/^\s+at: clear \(core\/io\/resource\.cpp:\d+\)\s*$/.test(line))continue;
  kept.push(line);
 }
 return {fatal:/SCRIPT ERROR|Parse Error|ERROR:/i.test(kept.join('\n')),warnings};
}
export function validateViewportImage(bytes){
 const fail=()=>{throw Error('HUB_VIEWPORT_IMAGE_INVALID');};
 if(bytes.length<57||bytes.length>MAX_BYTES||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')fail();
 const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20),channels=bytes[25]===6?4:bytes[25]===2?3:0;
 if(!w||!h||w>1536||h>1536||!channels||bytes[24]!==8||bytes[28]!==0)fail();
 let at=8,count=0,ended=false;const data=[];
 while(at+12<=bytes.length){const n=bytes.readUInt32BE(at),end=at+12+n;if(end>bytes.length||++count>10000)fail();
  const type=bytes.toString('ascii',at+4,at+8);if((crc32(bytes.subarray(at+4,end-4))>>>0)!==bytes.readUInt32BE(end-4))fail();
  if(at===8&&(type!=='IHDR'||n!==13))fail();if(type==='IDAT')data.push(bytes.subarray(at+8,end-4));if(type==='IEND'){ended=n===0&&end===bytes.length;break;}at=end;
 }
 if(!ended||!data.length)fail();try{if(inflateSync(Buffer.concat(data),{maxOutputLength:10*1024*1024}).length!==h*(1+w*channels))fail();}catch{fail();}return [w,h];
}
// The AI gets a smaller JPEG copy made by the capture step (longest edge <= 1280, quality 0.8; 2.9 MB PNG -> ~0.27 MB measured). The PNG stays the evidence image the user sees and the sha256 below.
// Anything wrong with the JPEG (missing, not a JPEG, too big, wrong size) falls back to the PNG as before.
export function jpegSize(bytes){
 if(!Buffer.isBuffer(bytes)||bytes.length<125||bytes.length>2*1024*1024||bytes[0]!==0xff||bytes[1]!==0xd8||bytes[bytes.length-2]!==0xff||bytes[bytes.length-1]!==0xd9)return null;
 let at=2;while(at+4<=bytes.length){if(bytes[at]!==0xff){at++;continue;}const m=bytes[at+1];if(m===0xff){at++;continue;}if(m===0xd8||m===0x01||(m>=0xd0&&m<=0xd7)){at+=2;continue;}
  const n=bytes.readUInt16BE(at+2);if([0xc0,0xc1,0xc2].includes(m)){const h=bytes.readUInt16BE(at+5),w=bytes.readUInt16BE(at+7);return w&&h&&w<=1280&&h<=1280?[w,h]:null;}at+=2+n;}
 return null;
}
export function viewportToolResult(bytes,metadata,jpeg=null){
 const imageSize=validateViewportImage(bytes),jpegDims=jpegSize(jpeg),
  part=jpegDims?{type:'image/jpeg',name:'Godot-player-view.jpg',dataUrl:'data:image/jpeg;base64,'+jpeg.toString('base64')}:{type:'image/png',name:'Godot-player-view.png',dataUrl:'data:image/png;base64,'+bytes.toString('base64')},
  attachments=attachmentParts([part],{capabilities:{input:{image:true}}});
 // This is the native plugin result schema supported by pinned OpenCode, not a
 // text JSON containing base64. It becomes a model image part via attachments.
 return {title:'Godot 玩家视口',output:JSON.stringify({...metadata,imageSize,sha256:crypto.createHash('sha256').update(bytes).digest('hex'),visualQualityVerified:false,...(jpegDims?{aiAttachment:{format:'jpeg',size:jpegDims,bytes:jpeg.length}}:{})}),metadata:{projectId:metadata.projectId},attachments};
}
export function selectViewportScene(project,scene,index){
 if(scene===undefined)throw Error('HUB_VIEWPORT_SCENE_REQUIRED: specify the saved res:// scene from the current creation context; no main-scene fallback');
 if(typeof scene!=='string'||!/^res:\/\/[^\\:\x00-\x1f?#]+\.tscn$/.test(scene)||scene.slice(6).split('/').some(p=>!p||p==='.'||p==='..'))throw Error('HUB_VIEWPORT_SCENE_PATH_INVALID');
 const file=projectFile(project.rootPath,scene.slice(6));if(!fs.existsSync(file)||!fs.statSync(file).isFile()||fs.lstatSync(file).isSymbolicLink()||fs.realpathSync(file)!==path.resolve(file))throw Error('HUB_VIEWPORT_SCENE_NOT_FOUND');
 const registered=index.scenes?.find(s=>s.ref===scene);if(registered?.capturePlan)throw Error('HUB_VIEWPORT_SCENE_NOT_STANDALONE: registered runtime scene requires its main-scene boot context');
 return {scene,role:registered?.role||'EXPLICIT_SAVED_SCENE'};
}
export async function captureGameViewport({project,scene,expectedSourceVersion,cacheRoot,executable,signal,run=execute}){
 const key=fs.realpathSync(project.rootPath);if(busy.has(key))throw Error('HUB_VIEWPORT_CAPTURE_BUSY');busy.add(key);
 const deadline=AbortSignal.timeout(170000),abort=signal?AbortSignal.any([signal,deadline]):deadline;
 let job,preview,processOpen=false;const processes=[],engineWarnings=[];
 const work=(op,args)=>projectWork(op,args,{signal:abort,timeout:30000});
 const LIMITS={import:100000,render:60000};   // fresh copy = full re-import each call; 40 s was too tight on a loaded machine (33 calls took 44-58 s regardless of scene)
 const command=async(args,phase)=>{
  abort.throwIfAborted();const env={...process.env};for(const k of Object.keys(env))if(/API[_-]?KEY|TOKEN|SECRET|PASSWORD/i.test(k))delete env[k];
  for(const k of ['APPDATA','LOCALAPPDATA','USERPROFILE']){env[k]=path.join(job,'user',k);fs.mkdirSync(env[k],{recursive:true});}
  const task=run(executable,args,{cwd:preview,env,windowsHide:true,timeout:LIMITS[phase]||60000,signal:abort,maxBuffer:512*1024});
  if(!task.child?.pid){await task.catch(()=>{});throw Error('HUB_VIEWPORT_PROCESS_RECORD_REQUIRED');}
  processOpen=true;const closed=new Promise(resolve=>task.child.once('close',()=>{processOpen=false;resolve();}));
  const receipt={phase,pid:task.child.pid,executable,args,startedAt:new Date().toISOString(),state:'RUNNING'};processes.push(receipt);
  fs.writeFileSync(path.join(job,'processes.json'),JSON.stringify(processes));
  try{const r=await task;receipt.state='EXITED';receipt.exitCode=0;fs.writeFileSync(path.join(job,phase+'.log'),r.stdout+'\n'+r.stderr);const verdict=classifyEngineOutput(r.stdout+'\n'+r.stderr);if(verdict.fatal)throw Object.assign(Error('HUB_VIEWPORT_ENGINE_FAILED'),{stdout:r.stdout,stderr:r.stderr});for(const w of verdict.warnings)if(!engineWarnings.includes(w))engineWarnings.push(w);return r;}
  catch(e){receipt.state=e.killed||abort.aborted?'TIMEOUT_OR_CANCELLED':'FAILED';receipt.exitCode=e.code??null;const out=String(e.stdout||'')+'\n'+String(e.stderr||e.message);fs.writeFileSync(path.join(job,phase+'.failure.log'),out);
   const spent=Math.round((Date.now()-Date.parse(receipt.startedAt))/1000),code=e.killed||abort.aborted?'HUB_VIEWPORT_TIMEOUT_OR_CANCELLED ('+phase+' phase stopped after '+spent+' s; limit '+Math.round((LIMITS[phase]||60000)/1000)+' s; not scene-specific - report this reason instead of splitting the scene)':/KOKORA_VIEWPORT_NOT_RENDERED/.test(out)?'HUB_VIEWPORT_NOT_RENDERED':phase==='render'&&/SCRIPT ERROR|Parse Error|KOKORA_VIEWPORT_TARGET_CHANGED|KOKORA_CAPTURE_TARGET_NOT_PRESENT/.test(out)?'HUB_VIEWPORT_SCENE_NOT_STANDALONE: isolated target failed (dependency or script error); no game changes made':phase==='render'?'HUB_VIEWPORT_CAPTURE_FAILED':'HUB_VIEWPORT_ENGINE_FAILED';throw Error(code);}
  finally{let timer;try{await Promise.race([closed,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('HUB_VIEWPORT_PROCESS_NOT_CLOSED')),5000);})]);}finally{clearTimeout(timer);receipt.closeVerified=!processOpen;receipt.endedAt=new Date().toISOString();fs.writeFileSync(path.join(job,'processes.json'),JSON.stringify(processes));}}
 };
 try{
  abort.throwIfAborted();if(!path.isAbsolute(executable)||!fs.existsSync(executable))throw Error('HUB_ENGINE_REQUIRED');
  const before=await work('version',{root:key}),index=await work('index',{project});
  const target=selectViewportScene(project,scene,index);
  if(expectedSourceVersion!==undefined&&expectedSourceVersion!==before)throw Error('HUB_SCENE_SOURCE_CHANGED');
  fs.mkdirSync(cacheRoot,{recursive:true});if(fs.realpathSync(cacheRoot)!==path.resolve(cacheRoot))throw Error('HUB_VIEWPORT_UNSAFE_CACHE');
  job=fs.mkdtempSync(path.join(cacheRoot,'viewport-'));preview=path.join(job,'preview');
  const T0=Date.now();await work('copy',{source:key,target:preview});const copyMs=Date.now()-T0;
  if(await work('version',{root:key})!==before)throw Error('HUB_SCENE_SOURCE_CHANGED');
  // Reuse the project's own import cache (the copy skips dot directories, which forced a full re-import every call: measured 10.3 s -> 4.8 s on a 549-file project).
  // The cache is optional: any problem (missing, link, too large) just means a normal full import.
  try{const cache=path.join(key,'.godot'),dest=path.join(preview,'.godot');if(fs.existsSync(path.join(cache,'imported'))&&!fs.lstatSync(cache).isSymbolicLink()&&fs.realpathSync(cache)===cache){
   let bytes=0;const guard=src=>{const st=fs.lstatSync(src);if(st.isSymbolicLink())throw Error('LINK');if(!st.isDirectory()){bytes+=st.size;if(bytes>400*1024*1024)throw Error('TOO_LARGE');}return true;};
   fs.cpSync(cache,dest,{recursive:true,filter:guard});}}catch{fs.rmSync(path.join(preview,'.godot'),{recursive:true,force:true});}
  const T1=Date.now();await command(['--headless','--path',preview,'--editor','--import','--quit'],'import');const importMs=Date.now()-T1;
  fs.writeFileSync(path.join(job,'target.json'),JSON.stringify({mode:'PLAYER_VIEW'}));
  const T2=Date.now();const r=await command(['--path',preview,'--script',fileURLToPath(new URL('./scene-capture.gd',import.meta.url)),'--',target.scene,job,path.join(job,'target.json')],'render');
  const safe=(name,max)=>{const file=path.join(job,name);if(fs.lstatSync(file).isSymbolicLink()||fs.realpathSync(file)!==path.resolve(file)||fs.statSync(file).size>max)throw Error('HUB_VIEWPORT_UNSAFE_RESULT');return fs.readFileSync(file);};
  const info=JSON.parse(safe('capture.json',32768)),bytes=safe('scene.png',MAX_BYTES);
  if(info.mode!=='PLAYER_VIEW'||info.pid!==processes.at(-1).pid||!info.rendered||!r.stdout.includes('KOKORA_CAPTURE_COMPLETE '+info.actualScene)||info.actualScene!==target.scene||!Number.isInteger(info.readiness?.visibleFrames)||info.readiness.visibleFrames<3)throw Error('HUB_VIEWPORT_RESULT_MISMATCH');
  projectFile(key,info.actualScene.slice(6));
  if(await work('version',{root:key})!==before)throw Error('HUB_SCENE_SOURCE_CHANGED');
  let jpeg=null;try{jpeg=safe('scene-ai.jpg',2*1024*1024);}catch{}
  return viewportToolResult(bytes,{status:'TARGET_SCENE_CAPTURED',...(engineWarnings.length?{warnings:engineWarnings.slice(0,4)}:{}),projectId:project.projectId,sourceVersion:before,scene:info.actualScene,sceneRole:target.role,mode:'PLAYER_VIEW',camera:info.camera,viewport:info.viewport,readiness:info.readiness,engine:info.engine,origin:'fresh isolated explicit target scene; not the user live game state',conditionalUI:'Only actually visible UI is captured; untriggered dialogue/HUD states are NOT VERIFIED',captureId:path.basename(job),timingsMs:{copy:copyMs,import:importMs,render:Date.now()-T2}},jpeg);
 }finally{
  // Only this call's disposable copy/user data/image. A link created by game
  // code prevents recursive cleanup; preserve it as a diagnosed failure.
  try{if(processOpen)throw Error('HUB_VIEWPORT_PROCESS_NOT_CLOSED');if(job){const remove=dir=>{if(!fs.existsSync(dir))return;const visit=d=>{if(fs.lstatSync(d).isSymbolicLink()||fs.realpathSync(d)!==path.resolve(d))throw Error('HUB_VIEWPORT_CLEANUP_LINK');for(const e of fs.readdirSync(d,{withFileTypes:true}))if(e.isDirectory())visit(path.join(d,e.name));else if(e.isSymbolicLink())throw Error('HUB_VIEWPORT_CLEANUP_LINK');};visit(dir);fs.rmSync(dir,{recursive:true});};remove(preview);remove(path.join(job,'user'));const image=path.join(job,'scene.png');if(fs.existsSync(image)&&!fs.lstatSync(image).isSymbolicLink())fs.unlinkSync(image);}}
  finally{if(!processOpen)busy.delete(key);}
 }
}
