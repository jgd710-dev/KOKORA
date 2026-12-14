import {projectCoverFile} from './project-cover.mjs';
import {listGameModules,gameModuleMedia} from './game-modules.mjs';
import {createRequestScope,requestDiagnostic} from './request-scope.mjs';
import {publicFailure} from './errors.mjs';
import {creatorTourEntry} from './creator-tour-entry.mjs';
import {storyCover,storyPackageCover} from './story-cover.mjs';
// Hub-only registration. No Creator service, Draft endpoint, editor UI or Godot MCP.
import http from 'node:http';
import architecture from '../diagnostics/trace.cjs';
import crypto from 'node:crypto';
import {trace,monitorApi} from './performance-trace.mjs';
monitorApi();
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {root,state,bindings,locations,connection} from './runtime.mjs';
import {createSettings} from '../settings/service.mjs';
import {createHub} from './service.mjs';
import {createHubProjects,initializeHubProject} from './project-entry.mjs';
import {settings} from './runtime.mjs';
import {createHubMedia} from './media.mjs';
import {packageDocument} from './package-view.mjs';
import {createHubLaunch} from './launch.mjs';
import {createHubImports} from './imports.mjs';
import {createHubExport} from './export.mjs';
import {materialFile} from './materials.mjs';
import {configGate} from '../settings/ownership.mjs';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {lastHubProject,selectHubProject} from './project-selection.mjs';
import {createWorldStory} from './world-story.mjs';
import {inspectProject} from './scene-index.mjs';
import {projectWork} from './project-work.mjs';
import {programFile} from './paths.mjs';
import {Lifecycle} from './project/lifecycle.mjs';
import {projectActive,assertEngineClosed} from './project-operation.mjs';
import {assertProjectIdentity,projectFile} from './access.mjs';
import {assertPlayTaskCompatible} from './play-task-state.mjs';
import {sendFile} from './preview/file-response.mjs';
import {uiOrigin,apiPort} from '../../apps/desktop/network.mjs';
const origin=uiOrigin,port=apiPort;
const hub=createHub({root,state,bindings,locations,packageActivity:async p=>{if(await projectActive(locations,p))throw Error('HUB_TASK_ACTIVE');await assertEngineClosed(p.rootPath);}});
import {createAnnouncements,readConfig as readAnnouncementConfig} from './announcements.mjs';
import {createBuildTray,cleanSource} from './build-tray.mjs';import {traySourceKey} from './build-tray-key.mjs';import {purposeTaskText} from './purpose-task.mjs';import {assetPool,assetFile} from './assets/pool.mjs';
import {createTrayPlacer} from './tray-place.mjs';
// Announcements: dormant unless announcements.config.json lists a feed address. The user's read state and the last good copy live in the profile folder, never in a project.
// KOKORA_ANNOUNCEMENTS_CONFIG (test bench only) points at another config and then also allows a loopback http address.
const announcementConfigFile=process.env.KOKORA_ANNOUNCEMENTS_CONFIG||new URL('./announcements.config.json',import.meta.url);
const announcements=createAnnouncements({dir:process.env.KOKORA_DESKTOP_TEST_PROFILE?path.join(process.env.KOKORA_DESKTOP_TEST_PROFILE,'announcements'):path.join(root,'work','announcements'),config:readAnnouncementConfig(announcementConfigFile),allowLoopbackHttp:!!process.env.KOKORA_ANNOUNCEMENTS_CONFIG});
let announcementsAt=0;const refreshAnnouncements=()=>{if(!announcements.enabled||Date.now()-announcementsAt<30*60*1000)return;announcementsAt=Date.now();void announcements.refresh();};
const buildTray=createBuildTray({packages:hub.packages,pool:{assetPool,assetFile},projectWork,projectActive:p=>projectActive(locations,p)});
const placeFromTray=createTrayPlacer({buildTray,packages:hub.packages});
const lifecycle=new Lifecycle({root,state,bindings,busy:p=>projectActive(locations,p)});
const worldStory=createWorldStory({root,bindings,hub});
const media=createHubMedia({root,packages:hub.packages,bindings,resolveAsset:(p,id)=>materialFile(hub.packages,bindings,p.projectId,id)});
const launch=createHubLaunch({root,hub,bindings,locations});
const imports=createHubImports({root,hub,bindings,locations});
const delivery=createHubExport({root,hub,bindings,locations});
const preferences=createSettings({root,state,bindings,locations,restartNative:async p=>{
  const record=path.join(locations(p.projectId).dir,'hub/opencode.process.json');
  if(!fs.existsSync(record))return false;
  await promisify(execFile)(settings.node,[programFile(root,'packages/hub/start.mjs'),'--project',p.projectId,'--reload-native','--native-process-record',record],{cwd:root,windowsHide:true,timeout:60000});return true;
}});
const entries=createHubProjects({root,state,bindings,hub,initialize:projectId=>initializeHubProject({root,bindings,locations,settings,projectId})});
const directory=fileURLToPath(new URL('.',import.meta.url));
async function bytes(req,limit){if(Number(req.headers['content-length'])>limit)throw Error('REQUEST_TOO_LARGE');const chunks=[];let size=0;for await(const part of req){size+=part.length;if(size>limit)throw Error('REQUEST_TOO_LARGE');chunks.push(part);}return Buffer.concat(chunks,size);}
async function body(req,limit=16384){return JSON.parse((await bytes(req,limit)).toString('utf8')||'{}');}
architecture.monitor('hub-api');
const requests=createRequestScope(state);
const server=http.createServer((req,res)=>architecture.context(req.headers['x-kokora-trace'],()=>requests.run(req,res,async()=>{
 const at=performance.now();const route=(req.url||'/').split('?')[0];architecture.event('http-received',{route,method:req.method});res.once('finish',()=>architecture.event('http-complete',{route,durationMs:performance.now()-at,status:res.statusCode}));
  const json=(value,status=200)=>{if(res.destroyed||res.writableEnded)return;if(status>=400&&value?.error)requests.failure(Object.assign(Error(value.error),{phase:value.phase||'HTTP'}),req.url);res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(value));};
  try{
    if(req.headers.origin&&req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
    res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','content-type,x-kokora-trace');res.setHeader('Access-Control-Allow-Methods','GET,POST,OPTIONS');res.setHeader('Cache-Control','no-store');
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    const requestStart=performance.now(),requestId=requestDiagnostic();res.setHeader('X-KOKORA-Trace',requestId);if(req.url.startsWith('/hub/world-story')||req.url.startsWith('/hub/scene/')||req.url.startsWith('/hub/live-preview/'))trace('api-received',{correlationId:requestId,route:req.url.split('?')[0]});res.once('finish',()=>{if(req.url.startsWith('/hub/world-story')||req.url.startsWith('/hub/scene/')||req.url.startsWith('/hub/live-preview/'))trace('api-request',{correlationId:requestId,route:req.url.split('?')[0],elapsedMs:performance.now()-requestStart,status:res.statusCode})});
    const u=new URL(req.url,'http://127.0.0.1:'+port),parts=u.pathname.split('/').filter(Boolean);
    if(u.pathname==='/hub/request-status'&&req.method==='GET')return json(requests.status(u.searchParams.get('id')));
    if(u.pathname==='/health')return json({mode:'hub',legacyCreatorRegistered:false,...(process.env.KOKORA_DESKTOP_OWNER?{desktopOwner:process.env.KOKORA_DESKTOP_OWNER}:{})});
    // R6: scene saves requested by the desktop main process (same private token as the live-preview authorisation). The AI-activity check is repeated
    // here because this is the authority; the toolbar only mirrors it.
    if(u.pathname.startsWith('/hub/scene-edit/')&&req.method==='POST'){
      if(!process.env.KOKORA_LIVE_PREVIEW_TOKEN||req.headers['x-kokora-live-token']!==process.env.KOKORA_LIVE_PREVIEW_TOKEN)throw Error('UNTRUSTED_SCENE_EDIT');
      const data=await body(req),p=bindings.get(data.projectId);assertProjectIdentity(p,data);
      const op=u.pathname.slice('/hub/scene-edit/'.length),common={project:p,root:p.rootPath,state,projectId:p.projectId};
      const fail=error=>json({ok:false,code:error.code||'SCENE_EDIT_FAILED',message:error.message,detail:error.detail,rolledBack:error.rolledBack},200);
      try{
        if(op==='status')return json({ok:true,aiActive:await projectActive(locations,p),...await projectWork('scene-last-save',common,{timeout:30000})});
        // P4a build tray, reached by the desktop main process only (same token): sync to the game, previews, clearing a slot, placing.
        if(op==='wiring'){
          const {wiringItems,resolveScene}=await import('./scene-edit.mjs'),{wiringTaskText}=await import('./wiring-task.mjs');
          const file=resolveScene(p.rootPath,String(data.scene||'')),items=wiringItems(fs.readFileSync(file,'utf8'));
          // `only`: the task text for one object (the user clicked its "线" badge); the count stays the whole level's
          const forText=typeof data.only==='string'&&data.only?items.filter(i=>i.name===data.only):items;
          return json({ok:true,count:items.length,items,...(data.task===true?{text:wiringTaskText(forText,{scene:path.basename(file)})}:{})});
        }
        if(op==='tray-sync')return json({ok:true,...buildTray.view(p),messages:buildTray.traySetMessages(p)});
        if(op==='tray-clear'){await buildTray.clear(p,data.slot);return json({ok:true,messages:buildTray.traySetMessages(p)});}
        if(op==='tray-preview'){const r=buildTray.previewPng(p,data.slot);return json(r?{ok:true,...r}:{ok:false,code:'NO_PREVIEW',message:'这一格没有可用的大预览，使用栏里的小图。'});}
        if(op==='tray-place'){
          if(await projectActive(locations,p))return json({ok:false,code:'AI_RUNNING',message:'AI 正在执行，暂时不能放置；等它结束后再放。'});
          return json({ok:true,...await placeFromTray(p,data.slots)});
        }
        if(!['save','undo-save'].includes(op))throw Error('SCENE_EDIT_UNSUPPORTED');
        if(await projectActive(locations,p))return json({ok:false,code:'AI_RUNNING',message:'AI 正在执行，暂时不能保存。'});
        if(op==='save')return json({ok:true,...await projectWork('scene-save',{...common,scene:data.scene,baseFp:data.baseFp,ops:data.ops},{timeout:30000})});
        return json({ok:true,...await projectWork('scene-undo-save',common,{timeout:30000})});
      }catch(error){return fail(error);}
    }
    if(u.pathname==='/hub/live-preview/authorize'&&req.method==='POST'){
      if(!process.env.KOKORA_LIVE_PREVIEW_TOKEN||req.headers['x-kokora-live-token']!==process.env.KOKORA_LIVE_PREVIEW_TOKEN)throw Error('UNTRUSTED_LIVE_PREVIEW');
      const data=await body(req);if(/^[a-f0-9-]{36}$/.test(data.traceId||''))trace('live-authorization-received',{correlationId:data.traceId});const p=bindings.get(data.projectId);assertProjectIdentity(p,data);
      if(lastHubProject(bindings)?.projectId!==p.projectId)throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
      await hub.authorize('PLAY',data);
      await assertPlayTaskCompatible({executorPort:locations(p.projectId).executorPort,rootPath:p.rootPath,isolated:false});
      await worldStory.pauseAutomaticCapture(p.projectId);
      const entry=await worldStory.playEntryAsync(data,{tour:true}),engine=await hub.engine();
      const tour=await creatorTourEntry(p,entry.scene);
      const scene=projectFile(p.rootPath,tour.scene.replace(/^res:\/\//,''));
      if(!scene.endsWith('.tscn')||!fs.existsSync(scene))throw Error('HUB_SCENE_REQUIRED');
      let entryArgs=tour.mode==='PROJECT_RUNTIME'?['--script',tour.launcher?projectFile(p.rootPath,tour.launcher.slice(6)):fileURLToPath(new URL('./godot-tour/launcher.gd',import.meta.url)),'--',scene,tour.adapter]:[scene];
      if(entry.scenePlan&&!tour.adapted){
        const out=path.join(root,'work/live-preview-plans',String(Date.now()));fs.mkdirSync(out,{recursive:true});
        const plan=path.join(out,'play-target.json');fs.writeFileSync(plan,JSON.stringify({runtime:entry.scenePlan,mode:'PLAY'}));
        entryArgs=['--script',fileURLToPath(new URL('./scene-capture.gd',import.meta.url)),'--',entry.scene,out,plan];
      }
      return json({projectId:p.projectId,rootPath:p.rootPath,executable:engine.executable,entryArgs,creatorTour:tour.adapted,creatorTourMode:tour.mode,creatorTourScene:tour.scene});
    }
    if(u.pathname==='/hub/planner/generate'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const data=await body(req,262144),controller=new AbortController();
      const cancel=()=>{if(!res.writableEnded)controller.abort();};
      req.once('aborted',cancel);res.once('close',cancel);
      try{return json(await preferences.plannerGenerate(data,{signal:controller.signal}));}
      finally{req.off('aborted',cancel);res.off('close',cancel);}
    }
    // Planner conversation (R3). The one-shot /hub/planner/generate above stays until the dialog is replaced.
    if(u.pathname.startsWith('/hub/planner/')&&req.method==='POST'&&['message','cancel','state','confirm','draft/discard','task','reconcile','turns','attachment','attachment/discard','attachment/data','live'].includes(u.pathname.slice(13))){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const data=await body(req,u.pathname.slice(13)==='attachment'?12*1024*1024:262144),planner=preferences.planner;
      switch(u.pathname.slice(13)){
        // Not tied to this connection: closing the planner window must not cancel the model call. Use /hub/planner/cancel.
        case 'message':return json(await planner.send(data));
        case 'cancel':return json(planner.cancel(data));
        case 'state':return json(await planner.state(data));
        case 'confirm':return json(await planner.confirm(data));
        case 'draft/discard':return json(planner.discardDraft(data));
        case 'task':return json(await planner.updateTask(data));
        case 'reconcile':return json(await planner.reconcile(data));
        case 'turns':return json(await planner.recentTurns(data));
        case 'attachment':return json(planner.uploadAttachment(data));
        case 'attachment/discard':return json(planner.discardAttachment(data));
        case 'attachment/data':return json(planner.attachmentData(data));
        case 'live':return json(planner.setLive(data));
      }
    }
    if(u.pathname==='/hub/project/state'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const data=await body(req);if(!['archive','unarchive'].includes(data.action))throw Error('HUB_ACTION_UNSUPPORTED');
      const p=bindings.get(data.projectId);
      // Restoring an archived binding is a metadata action, not active engine access.
      for(const key of ['projectId','rootPath','canvasId','executorSessionId'])if(!data[key]||p[key]!==data[key])throw Error('HUB_PROJECT_IDENTITY_MISMATCH');
      return json(await configGate(root,async()=>{const project=await lifecycle.change(p.projectId,{action:data.action});return {project,next:lastHubProject(bindings)};}));
    }
    if(['/hub/package/uninstall-info','/hub/package/detach'].includes(u.pathname)&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);const d=await body(req);
      if(u.pathname.endsWith('/uninstall-info'))return json(await hub.packages.uninstallInfo(d.packageId,d.version));
      return json(await configGate(root,()=>hub.packages.detach(d.packageId,d.version,d.projectId)));
    }
    if(u.pathname==='/hub/package/uninstall'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const data=await body(req);return json(await configGate(root,()=>hub.packages.uninstall(data.packageId,data.version,data)));
    }
    if(u.pathname==='/hub/project/select'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const data=await body(req);
      return json(await configGate(root,()=>selectHubProject(bindings,data.projectId,{prepare:async p=>{
        // Only already opted-in Hub projects can start their existing runtime here.
        const l=locations(p.projectId);
        if(fs.existsSync(path.join(l.dir,'hub/opencode.process.json'))){
          const alive=await Promise.all([l.executorPort,l.agentPort].map(async(port,i)=>{try{const r=await fetch('http://127.0.0.1:'+port+(i?'/config':'/global/health'),{signal:AbortSignal.timeout(1500)});await r.body?.cancel();return r.ok;}catch{return false;}}));
          if(!alive.every(Boolean))await promisify(execFile)(settings.node,[programFile(root,'packages/hub/start.mjs'),'--project',p.projectId],{cwd:root,windowsHide:true,timeout:60000});
        }
      }})));
    }
    if((u.pathname==='/hub'||u.pathname==='/hub/open')&&req.method==='GET'){
      const p=lastHubProject(bindings);
      if(!p){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<title>KOKORA Hub</title><p>尚未选择当前工程。请从已登记的 KOKORA 工程入口打开。</p>');}
      if(!fs.existsSync(p.rootPath)){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end('<title>KOKORA Hub</title><p>上次工程路径已失效。原记录保留，请重新定位工程或打开其它已登记工程。</p>');}
      res.writeHead(302,{Location:'/hub/open/'+encodeURIComponent(p.projectId)});return res.end();
    }
    if(parts[0]==='hub'&&parts[1]==='media'&&['GET','HEAD'].includes(req.method)){
      const values=parts.slice(3).map(decodeURIComponent);
      const file=parts[2]==='package'?media.package(...values):parts[2]==='asset'?media.asset(...values):parts[2]==='frame'?media.frame(...values):null;
      if(!file)throw Error('HUB_MEDIA_NOT_REGISTERED');
      const types={'.png':'image/png','.wav':'audio/wav','.ogg':'audio/ogg','.mp3':'audio/mpeg','.flac':'audio/flac'};
      return sendFile(file,res,req,types[path.extname(file).toLowerCase()]||'application/octet-stream');
    }
    if(parts[0]==='hub'&&parts[1]==='design'&&req.method==='GET'){
      const file=media.design(parts[2]);res.writeHead(200,{'Content-Type':parts[2].endsWith('.woff2')?'font/woff2':'image/png','X-Content-Type-Options':'nosniff'});return res.end(fs.readFileSync(file));
    }
    if(parts[0]==='hub'&&parts[1]==='project'&&req.method==='GET')return json(bindings.get(parts[2]));
    if(u.pathname==='/hub/task-status'&&req.method==='GET'){const p=bindings.get(u.searchParams.get('projectId'));const sessionId=u.searchParams.get('sessionId');if(!sessionId||sessionId!==p.executorSessionId)throw Error('HUB_PROJECT_IDENTITY_MISMATCH');return json({projectId:p.projectId,sessionId,active:await projectActive(locations,p)});}
    if(u.pathname==='/hub/native-ready'&&req.method==='GET'){const p=bindings.get(u.searchParams.get('projectId')),l=locations(p.projectId);if(!fs.existsSync(path.join(p.rootPath,'project.godot')))return json({ready:false,status:'WAITING_FOR_PROJECT',project:p});let ready=false;try{const r=await fetch('http://127.0.0.1:'+l.agentPort+'/config',{signal:AbortSignal.timeout(700)});ready=r.ok;await r.body?.cancel();}catch{}return json({ready,status:ready?'CONNECTED':'CONNECTING',project:bindings.get(p.projectId)});}
    if(u.pathname==='/hub/engine-info'&&req.method==='GET')return json(await hub.engine());
    if(u.pathname==='/hub/material-index-status'&&req.method==='GET')return json(hub.materialIndexStatus());
    // P4a build tray: per-project 30 slots in .kokora/build-tray.json. The server judges placeability; writes are refused while an AI task runs.
    if(u.pathname==='/hub/build-tray'&&req.method==='GET'){const p=bindings.get(u.searchParams.get('projectId'));return json({...buildTray.view(p),aiActive:await projectActive(locations,p),...(u.searchParams.get('messages')==='1'?{messages:buildTray.traySetMessages(p)}:{})});}
    if(u.pathname==='/hub/build-tray'&&req.method==='POST'){const data=await body(req),p=bindings.get(data.projectId);try{if(data.op==='put')await buildTray.put(p,data.source);else if(data.op==='clear')await buildTray.clear(p,data.slot);else throw Object.assign(Error('TRAY_OP_UNSUPPORTED'),{reason:'不支持的操作。'});return json({ok:true,...buildTray.view(p),aiActive:false});}catch(error){return json({ok:false,code:error.code||'TRAY_FAILED',message:error.reason||error.message,...buildTray.view(p),aiActive:await projectActive(locations,p)});}}
    // Asset purposes: the user's purpose for one library card. Pending entry in .kokora/asset-purposes.json (Hub-written); the reply carries the task text for the composer (never sent from here).
    if(u.pathname==='/hub/purpose'&&req.method==='POST'){const data=await body(req),p=bindings.get(data.projectId);try{
      if(await projectActive(locations,p))throw Object.assign(Error('PURPOSE_AI_ACTIVE'),{reason:'AI 正在执行，等它结束后再设置用途。'});
      const source=cleanSource(data.source);if(!source)throw Object.assign(Error('PURPOSE_SOURCE_INVALID'),{reason:'这个素材没有可记录的来源。'});
      const key=traySourceKey(source),root=fs.realpathSync(p.rootPath);
      if(data.op==='delete'){const out=await projectWork('purpose-update',{root,change:{op:'delete',key}},{timeout:15000});return json({ok:true,revision:out.revision});}
      if(data.op!=='request')throw Object.assign(Error('PURPOSE_OP_UNSUPPORTED'),{reason:'不支持的操作。'});
      const r=buildTray.resolve(p,source);if(!r.available||!r.placement.placeable)throw Object.assign(Error('PURPOSE_NOT_PLACEABLE'),{reason:r.placement.reason||'这个素材不能做成自定义积木（只支持静态图片）。'});
      const dims=Array.isArray(r.asset?.size)&&r.asset.size.length===2&&r.asset.size.every(n=>Number.isInteger(n)&&n>=1&&n<=4096)?r.asset.size:undefined;
      const out=await projectWork('purpose-update',{root,change:{op:'request',key,label:String(r.label||'素材').slice(0,80),purpose:data.purpose,...(dims?{size:dims}:{})}},{timeout:15000});
      return json({ok:true,key,revision:out.revision,text:purposeTaskText({assets:[{name:r.label,key,ref:String(r.asset?.ref||source.ref||'').slice(0,160)}],purpose:data.purpose})});
    }catch(error){return json({ok:false,code:error.code||'PURPOSE_FAILED',message:error.reason||error.message});}}
    if(u.pathname==='/hub/announcements'&&req.method==='GET'){refreshAnnouncements();return json(announcements.view());}
    if(u.pathname==='/hub/announcements/read'&&req.method==='POST'){const data=await body(req);announcements.markRead(data.all===true?'all':data.ids);return json({ok:true,...announcements.view()});}
    if(parts[0]==='hub'&&parts[1]==='project-cover'&&parts.length===3&&['GET','HEAD'].includes(req.method)){const p=bindings.get(decodeURIComponent(parts[2])),file=projectCoverFile(root,locations(p.projectId).dir);return sendFile(file,res,req,path.extname(file)==='.svg'?'image/svg+xml':'image/png');}
    if(u.pathname==='/hub/modules'&&req.method==='GET')return json(await listGameModules(hub.packages,bindings.get(u.searchParams.get('projectId'))));
    if(parts[0]==='hub'&&parts[1]==='module-media'&&parts.length===6&&['GET','HEAD'].includes(req.method)){const file=gameModuleMedia(hub.packages,...parts.slice(2).map(decodeURIComponent)),ext=path.extname(file).toLowerCase(),types={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.webm':'video/webm','.mp4':'video/mp4'};return sendFile(file,res,req,types[ext]);}
    if(u.pathname==='/hub/materials'&&req.method==='GET')return json(await hub.materials(u.searchParams.get('projectId'),u.searchParams.get('packageKey'),u.searchParams.get('seriesId')));
    if(u.pathname==='/hub/inspiration'&&req.method==='GET'){const data=await hub.snapshot(u.searchParams.get('projectId'),{basic:true});return json((await import('./inspiration.mjs')).promptResources(hub.packages,[...data.packages,...data.materialPackages].filter((p,i,a)=>a.findIndex(v=>v.key===p.key)===i)));}
    if(u.pathname==='/hub/snapshot'&&req.method==='GET')return json(await hub.snapshot(u.searchParams.get('projectId'),{basic:true}));
    if(u.pathname==='/hub/world-story'&&req.method==='GET'){
      // Planner needs scene identity/path only, using the same discovery rules.
      // Skip full game-content hashing/capture evidence; no second scene index.
      if(u.searchParams.get('view')==='scenes'){
        const index=await projectWork('index',{project:bindings.get(u.searchParams.get('projectId'))});
        return json({projectId:index.projectId,scenes:index.scenes.map(({id,name,ref,role})=>({id,name,ref,role}))});
      }
      const project=bindings.get(u.searchParams.get('projectId')),snapshot=await worldStory.snapshotAsync(project.projectId);if(u.searchParams.get('view')==='story'){const packageCover=storyPackageCover(project,hub.packages);snapshot.chapters=snapshot.chapters.map(chapter=>{const cover=storyCover(project,chapter);return {...chapter,cover:cover?{kind:cover.kind,ref:cover.ref,imageUrl:'/hub/story-cover/'+encodeURIComponent(project.projectId)+'/'+chapter.id+'?v='+cover.version}:packageCover?{kind:packageCover.kind,ref:packageCover.ref,imageUrl:packageCover.imageUrl}:null};});}return json(snapshot);
    }
    // the 故障反馈 dialog's QR image: under /hub/ because the desktop app's static server only proxies /desktop-api/hub/* (not /hub-source/*)
    if(parts[0]==='hub'&&parts[1]==='feedback-qr.png'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'max-age=3600'});return res.end(fs.readFileSync(path.join(directory,'feedback-qr.png')));}
    if(parts[0]==='hub'&&parts[1]==='story-cover'&&req.method==='GET'){const project=bindings.get(decodeURIComponent(parts[2])),chapter=inspectProject(project).chapters.find(c=>c.id===parts[3]),cover=chapter&&storyCover(project,chapter);if(!cover)throw Error('HUB_STORY_COVER_UNAVAILABLE');return sendFile(cover.file,res,req,{'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp'}[path.extname(cover.file).toLowerCase()]);}
    if(u.pathname==='/hub/scene/drain'&&req.method==='POST'){if(!process.env.KOKORA_LIVE_PREVIEW_TOKEN||req.headers['x-kokora-live-token']!==process.env.KOKORA_LIVE_PREVIEW_TOKEN)throw Error('UNTRUSTED_LIVE_PREVIEW');return json(await worldStory.drainCaptures());}
    if(u.pathname==='/hub/scene/capture-status'&&req.method==='GET')return json(worldStory.captureStatus(u.searchParams.get('projectId')));
    if(u.pathname==='/hub/scene/capture'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      return json(await worldStory.capture(await body(req)));
    }
    if(u.pathname==='/hub/scene/reference'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      return json(await worldStory.reference(await body(req)));
    }
    if(u.pathname==='/hub/scene/play'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const receivedWallMs=performance.timeOrigin+performance.now(),data=await body(req),at=performance.now(),entry=await worldStory.playEntryAsync(data);
      return json(await launch({...data,...entry,action:'PLAY_SCENE'},{receivedWallMs,entryMs:performance.now()-at}));
    }
    if(parts[0]==='hub'&&parts[1]==='scene-image'&&req.method==='GET'){
      const file=worldStory.image(decodeURIComponent(parts[2]),parts[3],u.searchParams.get('view')||'viewport',u.searchParams.get('v'));
      fs.statSync(file);res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
    }
    if(parts[0]==='hub'&&parts[1]==='story-image'&&req.method==='GET'){
      const file=worldStory.storyImage(decodeURIComponent(parts[2]),parts[3]);
      fs.statSync(file);res.writeHead(200,{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return fs.createReadStream(file).on('error',()=>res.destroy()).pipe(res);
    }
    if(parts[0]==='hub'&&parts[1]==='open'&&req.method==='GET'){
      const p=bindings.get(parts[2]);if((p.status||'ACTIVE')!=='ACTIVE')throw Error('HUB_PROJECT_INACTIVE');
      // Viewing never starts all trusted projects or rewrites any native config.
      const c=connection(p.projectId);
      res.writeHead(302,{Location:origin+'/hub/'+encodeURIComponent(p.projectId)+'#'+new URLSearchParams({agentUrl:c.url,agentToken:c.token})});return res.end();
    }
    if(u.pathname==='/hub/engine/authorize'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const data=await body(req);return json(await hub.authorize(data.action,data));
    }
    if(u.pathname==='/hub/engine/launch'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const data=await body(req);if(data.action==='PLAY_SCENE')throw Error('HUB_ACTION_UNSUPPORTED');
      return json(await launch(data));
    }
    if(u.pathname==='/hub/engine/status'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      return json(await launch.status(await body(req)));
    }
    if(parts[0]==='hub'&&parts[1]==='import'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const action=parts[2];if(!['preflight','install','cancel','status','local','local-status','local-undo'].includes(action))throw Error('HUB_ACTION_UNSUPPORTED');
      if(action==='preflight'&&req.headers['content-type']==='application/zip')return json(await imports.preflight({kind:u.searchParams.get('kind'),operationId:u.searchParams.get('operationId')||undefined,archive:req}));
      return json(await imports[action](await body(req,['preflight','local'].includes(action)?96*1024*1024:16384)));
    }
    if(parts[0]==='hub'&&parts[1]==='export'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const action=parts[2];if(!['preflight','start','status','open'].includes(action))throw Error('HUB_ACTION_UNSUPPORTED');
      return json(await delivery[action](await body(req)));
    }
    if(u.pathname==='/hub/package-document'&&req.method==='GET')return json(await packageDocument(hub.packages,{packageKey:u.searchParams.get('packageKey'),document:u.searchParams.get('document')}));
    if(u.pathname==='/hub/project-operation/status'&&req.method==='GET')return json(entries.progress(u.searchParams.get('operationId')));
    if(parts[0]==='hub'&&parts[1]==='project-operation'&&req.method==='POST'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      const data=await body(req);if(!['stage','finish','cancel','resolveImport','importProject'].includes(parts[2]))throw Error('HUB_ACTION_UNSUPPORTED');
      if(parts[2]==='cancel')return json(await entries.cancel(data));
      return json(await configGate(root,()=>entries[parts[2]](data)));
    }
    if(parts[0]==='hub'&&parts[1]==='runtime-authorization'&&req.method==='GET'){
      const p=bindings.get(parts[2]);return json({...await hub.authorize('MODIFY_PROJECT',p),projectId:p.projectId,rootPath:p.rootPath,canvasId:p.canvasId,executorSessionId:p.executorSessionId});
    }
    if(parts[0]==='settings'){
      if(req.headers.origin!==origin)return json({error:'UNTRUSTED_ORIGIN'},403);
      if(req.method==='GET')return json(await preferences.snapshot(u.searchParams.get('projectId')));
      if(req.method==='POST')return json(await preferences.action(parts[1],await body(req)));
    }
    if(parts[0]==='hub-source'&&req.method==='GET'){
      const allowed={'main.jsx':'text/javascript','style.css':'text/css'};
      if(!allowed[parts[1]])return json({error:'NOT_FOUND'},404);
      res.writeHead(200,{'Content-Type':allowed[parts[1]]});return res.end(fs.readFileSync(path.join(directory,parts[1])));
    }
    return json({error:'NOT_FOUND'},404);
  }catch(e){requests.failure(e,req.url);return json(publicFailure(e,req.url,requestDiagnostic()),400);}
})).catch(error=>{architecture.event('http-handler-failed',{code:error.code||'HUB_REQUEST_FAILED'});if(!res.destroyed&&!res.writableEnded){res.statusCode=500;res.end(JSON.stringify(publicFailure(error,req.url)));}}));
server.listen(port,'127.0.0.1',()=>{console.log('KOKORA Hub service: loopback '+port+'; no legacy Creator routes');setTimeout(refreshAnnouncements,1500);});
