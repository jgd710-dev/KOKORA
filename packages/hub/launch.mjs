import {projectWork} from './project-work.mjs';
import {assertPlayTaskCompatible} from './play-task-state.mjs';
import {importResources} from './import-resources.mjs';

// Fixed Godot launch actions only. Native Agent permissions/config are untouched.
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {spawn,execFile} from 'node:child_process';import {promisify} from 'node:util';
import {atomicJson} from '../settings/ownership.mjs';
import {inspect,matches} from './delivery/process.mjs';
import {fileURLToPath} from 'node:url';

import {projectFile} from './access.mjs';
const execute=promisify(execFile),excluded=new Set(['.git','.godot','.kokora','.opencode','.env']);
export function copyPreview(source,destination,{isolateSave=true}={}){
 const walk=(from,to)=>{fs.mkdirSync(to,{recursive:true});for(const e of fs.readdirSync(from,{withFileTypes:true})){if(excluded.has(e.name)||e.name.startsWith('.'))continue;const f=path.join(from,e.name);if(e.isSymbolicLink()||fs.realpathSync(f)!==path.resolve(f))throw Error('HUB_UNSAFE_PROJECT_LINK');if(e.isDirectory())walk(f,path.join(to,e.name));else fs.copyFileSync(f,path.join(to,e.name),fs.constants.COPYFILE_EXCL);}};
 walk(source,destination);
 if(!isolateSave)return;
 const f=path.join(destination,'project.godot');let text=fs.readFileSync(f,'utf8').replace(/^config\/(use_custom_user_dir|custom_user_dir_name)=.*\r?\n/gm,'');
 if(!/^\[application\][ \t]*\r?$/m.test(text))throw Error('HUB_GODOT_PROJECT_REQUIRED');
 text=text.replace(/^\[application\][ \t]*\r?$/m,'[application]\nconfig/use_custom_user_dir=true\nconfig/custom_user_dir_name="KOKORAHubPreviews/'+path.basename(path.dirname(destination))+'"');fs.writeFileSync(f,text);
}
// Reused copies may contain import caches; refuse links anywhere in that tree.
function safePreviewTree(root){const pending=[root];while(pending.length){for(const entry of fs.readdirSync(pending.pop(),{withFileTypes:true})){if(entry.isSymbolicLink())throw Error('HUB_UNSAFE_PROJECT_LINK');if(entry.isDirectory())pending.push(path.join(entry.parentPath,entry.name));}}return true;}
export function createHubLaunch({root,hub,bindings,locations,run=execute,spawnProcess=spawn,checkProcesses=true}){
 let inFlight=false;const running=new Map();
 const launch=async(body,requestTiming={})=>{
  if(inFlight)throw Error('HUB_LAUNCH_BUSY');inFlight=true;const started=performance.now(),timings={},mark=name=>{timings[name]=Number((performance.now()-started).toFixed(3));};
  try{
   const demo=body.action==='PLAY_DEMO';if(!demo&&!['OPEN_ENGINE','PLAY','PLAY_SCENE'].includes(body.action))throw Error('HUB_ACTION_UNSUPPORTED');
   // PLAY_DEMO uses the same reviewed installed-Demo permission as creation.
   await hub.authorize(demo?'CREATE_DEMO':body.action==='PLAY_SCENE'?'PLAY':body.action,body);
   let source,key;
   if(demo){const p=(await hub.packages.list({packageKey:body.packageKey})).find(p=>p.key===body.packageKey&&p.creatable);if(!p)throw Error('HUB_DEMO_UNAVAILABLE');const r=await hub.packages.verify(hub.packages.record(p.packageId,p.version));source=path.join(r.folder,r.manifest.starter);key=p.key;}
   else{
    const p=bindings.get(body.projectId),l=locations(p.projectId);source=p.rootPath;key=p.projectId;
    // Existing 44 projects have no Hub opt-in; opening them never broadens permissions.
    if(!fs.existsSync(path.join(l.dir,'hub/opencode.process.json')))throw Error('HUB_PROJECT_NOT_OPTED_IN');
    await assertPlayTaskCompatible({executorPort:l.executorPort,rootPath:p.rootPath,isolated:body.action==='PLAY_SCENE'});
   }
   const previous=running.get(body.action+key);if(previous&&previous.exitCode===null&&!previous.killed)return {status:'ALREADY_RUNNING',pid:previous.pid,action:body.action};
   if(checkProcesses&&!demo){const {stdout}=await run('powershell.exe',['-NoProfile','-Command',"Get-CimInstance Win32_Process | Where-Object {$_.Name -like 'Godot*'} | Select-Object ProcessId,CommandLine | ConvertTo-Json -Compress"],{windowsHide:true,timeout:10000});const found=stdout.trim()?JSON.parse(stdout):[];if([found].flat().some(p=>p.CommandLine?.replaceAll('\\','/').toLowerCase().includes(source.replaceAll('\\','/').toLowerCase())))throw Error('HUB_ENGINE_ALREADY_OPEN');}
   mark('checksReadyMs');
   const operationId=crypto.randomUUID(),dir=path.join(root,'work/hub-launches',operationId);fs.mkdirSync(dir,{recursive:true});let target=source;
   let validatedCurrent=false;
   if(body.action==='PLAY'){
    const p=bindings.get(body.projectId);
    if(/^[\w-]{8,64}$/.test(p.creationId||''))try{
     const r=JSON.parse(fs.readFileSync(path.join(root,'work/foundation-r4','creation-'+p.creationId+'.json'),'utf8'));
     const engine=await hub.engine();validatedCurrent=r.projectId===p.projectId&&r.rootPath===p.rootPath&&r.status==='REGISTERED'&&r.preparation?.validation==='PASS'&&r.preparation.engine===engine.version&&r.preparation.sourceVersion===await projectWork('version',{root:p.rootPath});
    }catch{/* Unknown/stale evidence uses the original strict import path. */}
   }
   fs.writeFileSync(path.join(dir,'import-reuse.json'),JSON.stringify({validatedCurrent,scope:'exact created-project source content and engine version; no package verification skipped'}));
   let reusable=null,reused=false,cacheState=null;
   if(body.action!=='OPEN_ENGINE'&&!validatedCurrent){
    const version=await projectWork('version',{root:source}),engine=await hub.engine();mark('sourceCheckedMs');
    if(body.action==='PLAY_SCENE'&&version!==body.sourceVersion)throw Error('HUB_SCENE_SOURCE_CHANGED');
    // Reuse only a successful, normally exited, unchanged isolated copy. Runtime
    // writes, source edits, engine changes or uncertain ownership take the old path.
    const cacheFile=['PLAY_DEMO','PLAY_SCENE'].includes(body.action)?path.join(root,'work/hub-launches','reuse-'+crypto.createHash('sha256').update(body.action+'|'+key).digest('hex')+'.json'):null;
    if(cacheFile)try{
     const c=JSON.parse(fs.readFileSync(cacheFile,'utf8'));
     if(c.source===source&&c.sourceVersion===version&&c.engine===engine.executable&&c.engineVersion===engine.version&&/^[0-9a-f-]{36}$/.test(c.operationId)&&/^[0-9a-f-]{36}$/.test(c.previewOperationId||c.operationId)){
      const folder=path.join(root,'work/hub-launches',(c.previewOperationId||c.operationId)),candidate=path.join(folder,'preview'),previous=JSON.parse(fs.readFileSync(path.join(root,'work/hub-launches',c.operationId,'launch.json'),'utf8'));
      if(previous.state==='EXITED'&&previous.exitCode===0&&previous.target===candidate&&fs.realpathSync(folder)===path.resolve(folder)&&fs.realpathSync(candidate)===path.resolve(candidate)&&(!checkProcesses||!await inspect(previous.pid))&&safePreviewTree(candidate)&&await projectWork('version',{root:candidate})===c.previewVersion&&(!c.cacheState||await projectWork('cache-valid',{root:candidate,state:c.cacheState}))){target=candidate;reused=true;cacheState=c.cacheState||null;}
     }
    }catch{/* Missing/stale evidence never skips validation. */}
    mark('reuseCheckedMs');
    if(reused){
     // Retain the original per-launch save isolation, even when imports are reused.
     const configFile=path.join(target,'project.godot'),config=fs.readFileSync(configFile,'utf8');
     fs.writeFileSync(configFile,config.replace(/^config\/custom_user_dir_name=.*$/m,'config/custom_user_dir_name="KOKORAHubPreviews/'+operationId+'"'));
    }
    if(!reused){
     target=path.join(dir,'preview');await projectWork('copy',{source,target});mark('copyReadyMs');
     if(await projectWork('version',{root:source})!==version)throw Error('HUB_SCENE_SOURCE_CHANGED');
     const seed=await projectWork('seed',{source,target,engine,version});fs.writeFileSync(path.join(dir,'preimport-cache.json'),JSON.stringify(seed));mark('cacheReadyMs');
     // Godot still checks the copied cache and imports all new/changed resources.
     await importResources({executable:engine.executable,project:target,run,log:path.join(dir,'validation.log')});mark('importReadyMs');cacheState=await projectWork('cache-state',{root:target});mark('cacheCheckedMs');
    }
    if(await projectWork('version',{root:source})!==version)throw Error('HUB_SCENE_SOURCE_CHANGED');
    if(cacheFile)reusable={cacheFile,cacheState,source,sourceVersion:version,engine:engine.executable,engineVersion:engine.version,previewOperationId:reused?(JSON.parse(fs.readFileSync(cacheFile,'utf8')).previewOperationId||JSON.parse(fs.readFileSync(cacheFile,'utf8')).operationId):operationId,previewVersion:await projectWork('version',{root:target})};mark('previewVersionReadyMs');
    fs.writeFileSync(path.join(dir,'preview-reuse.json'),JSON.stringify({reused,sourceVersion:version,target}));
   }
   // Current-game play runs the actual bound project; only Demo play uses a copy.
   if(body.action==='PLAY')target=source;
   mark('engineCheckStartedMs');const engine=await hub.engine();mark('engineCheckFinishedMs');const log=path.join(dir,'godot.log'),args=[...(body.action==='OPEN_ENGINE'?['--editor']:[]),'--path',target,'--log-file',log];
   if(body.action==='PLAY_SCENE'){const f=projectFile(target,body.scene.replace(/^res:\/\//,''));if(!f.endsWith('.tscn')||!fs.existsSync(f))throw Error('HUB_SCENE_REQUIRED');if(body.scenePlan){const plan=path.join(dir,'play-target.json');fs.writeFileSync(plan,JSON.stringify({runtime:body.scenePlan,mode:'PLAY'}));args.push('--script',fileURLToPath(new URL('./scene-capture.gd',import.meta.url)),'--',body.scene,dir,plan);}else args.push(f);}
   const file=path.join(dir,'launch.json');let exitResult=null,recordReady=false;
   const saveExit=()=>{if(recordReady&&exitResult){const at=performance.now();atomicJson(file,{...JSON.parse(fs.readFileSync(file,'utf8')),...exitResult});fs.writeFileSync(path.join(dir,'exit-performance.json'),JSON.stringify({persistMs:performance.now()-at,recordPersistedWallMs:performance.timeOrigin+performance.now(),exit:exitResult}));}};
   mark('spawnRequestedMs');const child=spawnProcess(engine.executable,args,{cwd:target,windowsHide:false,stdio:'ignore'});
   // Observe exit before any asynchronous identity inspection; even a short-lived
   // process must retain its actual result rather than an inferred status.
   child.once('exit',(code,signal)=>{exitResult={state:code===0?'EXITED':'CRASHED',exitCode:code,signal,endedAt:new Date().toISOString()};saveExit();});
   await new Promise((resolve,reject)=>{child.once('spawn',resolve);child.once('error',e=>{fs.writeFileSync(path.join(dir,'launch-error.json'),JSON.stringify({action:body.action,code:e.code||'SPAWN_FAILED'}));reject(Error('HUB_ENGINE_LAUNCH_FAILED'));});});running.set(body.action+key,child);child.unref();mark('spawnedMs');
   const live=checkProcesses?await inspect(child.pid):null;
   const record={operationId,action:body.action,pid:child.pid,source,target,args,projectId:body.projectId||null,packageKey:body.packageKey||null,state:'STARTING',at:new Date().toISOString(),process:live?{pid:live.pid,exe:live.exe,startedAt:live.startedAt,token:log}:null};
   atomicJson(file,record);recordReady=true;saveExit();mark('readyMs');fs.writeFileSync(path.join(dir,'performance.json'),JSON.stringify({timings,reused,requestTiming,backendStartWallMs:performance.timeOrigin+started,clock:'cumulative milliseconds; first rendered frame is measured separately'}));
   if(reusable){const {cacheFile,...value}=reusable;atomicJson(cacheFile,{...value,operationId});mark('reuseReceiptWrittenMs');const f=path.join(dir,'performance.json'),saved=JSON.parse(fs.readFileSync(f));fs.writeFileSync(f,JSON.stringify({...saved,timings}));}
   return {status:'STARTED',action:body.action,pid:child.pid,operationId,isolatedPreview:['PLAY_DEMO','PLAY_SCENE'].includes(body.action)};
  }finally{inFlight=false;}
 };
 launch.status=async body=>{
  const p=bindings.get(body.projectId);for(const key of ['projectId','rootPath','canvasId','executorSessionId'])if(body[key]!==p[key])throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
  const home=path.join(root,'work/hub-launches'),items=[];
  if(fs.existsSync(home))for(const id of fs.readdirSync(home)){const file=path.join(home,id,'launch.json');if(!fs.existsSync(file))continue;let r=JSON.parse(fs.readFileSync(file,'utf8'));if(r.projectId!==p.projectId&&!(r.action==='PLAY_DEMO'&&r.packageKey===body.packageKey))continue;
   if(r.state==='STARTING'||r.state==='RUNNING'){
    const live=await inspect(r.pid);
    // The exit callback may have completed while inspection was awaiting Windows.
    // Re-read synchronously and preserve its terminal state, exit code and time.
    r=JSON.parse(fs.readFileSync(file,'utf8'));
    if(r.state==='STARTING'||r.state==='RUNNING'){if(!live)r.state='EXITED';else if(!r.process||!matches(r.process,live))r.state='UNKNOWN';else if(live.hasWindow)r.state='RUNNING';atomicJson(file,r);}
   }items.push({operationId:r.operationId,action:r.action,state:r.state||'HISTORICAL',pid:r.pid,packageKey:r.packageKey,at:r.at,exitCode:r.exitCode});
  }
  return {launches:items.sort((a,b)=>String(b.at||'').localeCompare(String(a.at||''))).slice(0,3)};
 };
 return launch;
}

