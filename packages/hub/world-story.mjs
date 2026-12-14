import {isInitialBlankMain} from './project/blank-godot.mjs';
import architecture from '../diagnostics/trace.cjs';
import {requestSignal} from './request-scope.mjs';
import {copyImportCache,importCacheState,validImportCacheState} from './import-cache.mjs';
import {importResources} from './import-resources.mjs';
import {projectWork} from './project-work.mjs';
import {appendFile} from 'node:fs/promises';
import fs from 'node:fs';import path from 'node:path';import crypto from 'node:crypto';import {fileURLToPath} from 'node:url';import {execFile} from 'node:child_process';import {promisify} from 'node:util';
import {inspectProject,sourceVersion,sceneIdentity,gameFiles} from './scene-index.mjs';import {copyPreview} from './launch.mjs';import {assertProjectIdentity} from './access.mjs';import {atomicJson} from '../settings/ownership.mjs';
const runDefault=promisify(execFile);
export function imagePosition(capture,u,v){
 const m=capture.worldToImage,[w,h]=capture.imageSize;
 const determinant=m[0]*m[3]-m[1]*m[2];if(!Number.isFinite(determinant)||Math.abs(determinant)<1e-8)return null;
 const x=u*w-m[4],y=v*h-m[5];return [(m[3]*x-m[2]*y)/determinant,(-m[1]*x+m[0]*y)/determinant];
}
export function createWorldStory({root,bindings,hub,run=runDefault,activeJobs=[]}){
 const cache=path.join(root,'work','hub-scene-previews'),inFlight=new Map(activeJobs),captureJobs=new Map(),readJobs=new Map();
 const directory=p=>path.join(cache,p.projectId);
 const read=p=>{const f=path.join(directory(p),'captures.json');if(!fs.existsSync(f))return{captures:{}};try{
  const value=JSON.parse(fs.readFileSync(f,'utf8'));if(!value||typeof value.captures!=='object'||!value.captures||Array.isArray(value.captures)||value.revision!==undefined&&(!Number.isSafeInteger(value.revision)||value.revision<0))throw Error('HUB_SCENE_CACHE_CORRUPT');return value;
 }catch(error){
  // Disposable cache metadata only. Preserve one bounded-count raw recovery
  // copy, never touch the project. A fresh high revision supersedes old UI data.
  try{fs.copyFileSync(f,f+'.invalid',fs.constants.COPYFILE_EXCL);}catch{}
  architecture.event('capture-cache-invalid',{projectId:p.projectId,code:'HUB_SCENE_CACHE_CORRUPT'});
  return{captures:{},revision:Date.now(),cacheWarning:'HUB_SCENE_CACHE_CORRUPT'};
 }};
 const png=f=>{try{const h=Buffer.alloc(24),fd=fs.openSync(f,'r');try{if(fs.readSync(fd,h,0,24,0)!==24)return false;}finally{fs.closeSync(fd);}return h.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))&&h.readUInt32BE(16)>0&&h.readUInt32BE(20)>0;}catch{return false;}};
 const imageProof=f=>{const fd=fs.openSync(f,'r'),h=crypto.createHash('sha256'),b=Buffer.allocUnsafe(1024*1024);let bytes=0;try{for(let n;(n=fs.readSync(fd,b,0,b.length,null))>0;){h.update(b.subarray(0,n));bytes+=n;}}finally{fs.closeSync(fd);}return {bytes,sha256:h.digest('hex')};};
 const proofValid=(f,expected)=>{try{if(!expected||fs.statSync(f).size!==expected.bytes)return false;return imageProof(f).sha256===expected.sha256;}catch{return false;}};
 const state=(p,id,cached)=>{const saved=cached.states?.[id];return saved?.status==='GENERATING'&&inFlight.get(p.projectId)!==saved.jobId?{...saved,status:'FAILED',code:'HUB_SCENE_CAPTURE_INTERRUPTED'}:saved;};
 function updateState(p,id,value){fs.mkdirSync(directory(p),{recursive:true});const saved=read(p);saved.states={...saved.states,[id]:value};saved.revision=(saved.revision||0)+1;atomicJson(path.join(directory(p),'captures.json'),saved);}
 function captureStatus(projectId){const p=bound(projectId),saved=read(p);return {projectId,revision:saved.revision||0,states:Object.fromEntries(Object.keys(saved.states||{}).map(id=>[id,state(p,id,saved)])),active:captureJobs.has(projectId)?{sceneId:captureJobs.get(projectId).sceneId,subscribers:captureJobs.get(projectId).users,traceId:captureJobs.get(projectId).traceId}:null};}
 const bound=id=>{const p=bindings.get(id);if(!fs.existsSync(path.join(p.rootPath,'project.godot')))throw Error('HUB_GODOT_PROJECT_REQUIRED');return p;};
 function playEvidence(p,scene,version){
  const f=path.join(directory(p),'observations.json');if(!fs.existsSync(f))return null;
  const observation=JSON.parse(fs.readFileSync(f,'utf8')).scenes?.[scene.id];
  if(!observation||observation.sourceVersion!==version||observation.sceneRef!==scene.ref||observation.interactive!==true||observation.method!=='actual_input')return null;
  const evidence=path.resolve(directory(p),observation.evidence||'');const rel=path.relative(directory(p),evidence);
  if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||!fs.existsSync(evidence))return null;
  const trace=JSON.parse(fs.readFileSync(evidence,'utf8'));return trace.completed===true&&trace.scene===scene.ref?{entry:scene.ref,method:'actual_input',at:observation.at,image:observation.image||null,lines:(trace.events||[]).map(e=>e.line).filter(Boolean)}:null;
 }
 function snapshot(projectId){const p=bound(projectId),files=gameFiles(p.rootPath),index=inspectProject(p,files),version=sourceVersion(p.rootPath,files),cached=read(p);
  return {...index,revision:cached.revision||0,cacheWarning:cached.cacheWarning||null,sourceVersion:version,scenes:index.scenes.map(s=>{const c=cached.captures[s.id],playable=playEvidence(p,s,version),valid=c&&/^runs\/[a-f0-9-]{36}$/.test(c.folder)&&png(path.join(directory(p),c.folder,'scene.png'))&&(!c.images||proofValid(path.join(directory(p),c.folder,'scene.png'),c.images.viewport));const validFull=!c?.full?.available||/^runs\/[a-f0-9-]{36}$/.test(c.folder)&&png(path.join(directory(p),c.folder,'full.png'))&&(!c.images||proofValid(path.join(directory(p),c.folder,'full.png'),c.images.full));let status=state(p,s.id,cached);
   if(c&&!valid&&status?.status!=='GENERATING'&&!(status?.status==='PENDING'&&status.code==='HUB_SCENE_CAPTURE_DEFERRED'))status={status:'FAILED',code:'HUB_SCENE_IMAGE_UNAVAILABLE'};
   if(isInitialBlankMain(p.rootPath,s.ref))return {...s,playable:false,canTryPlay:true,captureState:{status:'EMPTY',code:'INITIAL_BLANK_SCENE'},capture:null};
   return {...s,playable,canTryPlay:s.role!=='UNCONFIRMED'||!!s.capturePlan,captureState:status||{status:valid?'READY':'PENDING'},capture:valid?{...c,full:c.full?.available&&!validFull?{available:false}:c.full,stale:c.sourceVersion!==version||c.qualityVerified!==true||!c.images||!validFull,imageUrl:'/hub/scene-image/'+encodeURIComponent(p.projectId)+'/'+s.id+'?v='+c.imageVersion}:null};}),chapters:index.chapters.map(c=>{
   const scene=index.scenes.find(s=>s.id===c.sceneId),observed=scene?playEvidence(p,scene,version):null,e=observed&&c.lines.length&&c.lines.every(line=>observed.lines.some(text=>text.startsWith(line)))?observed:null;
   const image=e?.image&&/^observations\/[\w-]+\.png$/.test(e.image)?path.join(directory(p),e.image):null,bytes=image&&fs.existsSync(image)?fs.readFileSync(image):null;
   return e?{...c,state:'PLAY_VERIFIED',runtimeCapture:bytes?{imageUrl:'/hub/story-image/'+encodeURIComponent(p.projectId)+'/'+c.id+'?v='+version,imageVersion:version,imageSize:[bytes.readUInt32BE(16),bytes.readUInt32BE(20)],stale:false}:null}:c;
  }),sources:'project.godot + actual scenes/scripts/lore; disposable engine capture cache'};
 }
 function subscribe(job,signal){
  if(signal?.aborted)return Promise.reject(signal.reason);job.users++;
  return new Promise((resolve,reject)=>{let done=false;
   const finish=(error,value)=>{if(done)return;done=true;signal?.removeEventListener('abort',abort);job.users--;if(!job.users&&!job.settled)job.controller.abort(Error('HUB_SCENE_CAPTURE_CANCELLED'));error?reject(error):resolve(value);};
   const abort=()=>finish(signal.reason||Error('HUB_REQUEST_CANCELLED'));
   signal?.addEventListener('abort',abort,{once:true});job.promise.then(v=>finish(null,v),e=>finish(e));if(signal?.aborted)abort();
  });
 }
 async function capture(body){
  const project=bound(body.projectId);assertProjectIdentity(project,body);if(!/^[a-f0-9]{24}$/.test(body.sceneId||''))throw Error('HUB_SCENE_REQUIRED');
  const initial=await snapshotAsync(project.projectId);const selected=initial.scenes.find(s=>s.id===body.sceneId);if(!selected)throw Error('HUB_SCENE_REQUIRED');if(selected.captureState?.status==='EMPTY')return initial;
  const signal=requestSignal(),current=captureJobs.get(body.projectId);
  if(current){
   if(current.sceneId!==body.sceneId||current.controller.signal.aborted)throw Error('HUB_SCENE_CAPTURE_BUSY');
   const claim=new AbortController(),subscription=subscribe(current,signal?AbortSignal.any([signal,claim.signal]):claim.signal);subscription.catch(()=>{});
   try{const checked=await snapshotAsync(project.projectId,{signal});signal?.throwIfAborted();if(body.automatic!==true)current.automatic=false;const value=await subscription;
    if(value.scenes.find(s=>s.id===body.sceneId)?.capture?.sourceVersion!==checked.sourceVersion)throw Error('HUB_SCENE_SOURCE_CHANGED');return value;
   }catch(error){claim.abort(error);throw error;}
  }
  const job={sceneId:body.sceneId,sourceVersion:null,indexed:null,automatic:body.automatic===true,controller:new AbortController(),users:0,settled:false,traceId:crypto.randomUUID()};
  // Reserve immediately, before disk checks. Native entry must see an already
  // requested capture rather than racing past an asynchronous identity read.
  captureJobs.set(body.projectId,job);
  job.promise=(async()=>{job.indexed=await snapshotAsync(project.projectId,{signal:job.controller.signal});job.controller.signal.throwIfAborted();job.sourceVersion=job.indexed.sourceVersion;return captureWork(body,job);})().catch(error=>{if(job.controller.signal.aborted&&job.controller.signal.reason?.message==='HUB_SCENE_CAPTURE_DEFERRED'&&(error.name==='AbortError'||error.message==='HUB_SCENE_CAPTURE_DEFERRED')){const previous=read(project).states?.[body.sceneId]||{};updateState(project,body.sceneId,{...previous,status:'PENDING',code:'HUB_SCENE_CAPTURE_DEFERRED',at:new Date().toISOString()});}throw error;}).finally(()=>{job.settled=true;if(captureJobs.get(body.projectId)===job)captureJobs.delete(body.projectId)});
  return subscribe(job,signal);
 }
 async function captureWork(body,control){
  let runCapture;
  const fileWork=(operation,args)=>projectWork(operation,args,{signal:control.controller.signal});
  const check=()=>control.controller.signal.throwIfAborted();check();
  const p=bound(body.projectId);assertProjectIdentity(p,body);await hub.authorize('VALIDATE_PROJECT',body);
  const indexed=control.indexed,scene=indexed.scenes.find(s=>s.id===body.sceneId);if(!scene)throw Error('HUB_SCENE_REQUIRED');if(indexed.sourceVersion!==control.sourceVersion)throw Error('HUB_SCENE_SOURCE_CHANGED');check();
  if(inFlight.has(p.projectId))throw Error('HUB_SCENE_CAPTURE_BUSY');
  const job=crypto.randomUUID(),folder=path.join(directory(p),'runs',job);let preview=path.join(folder,'preview');inFlight.set(p.projectId,job);
  const started=performance.now(),stages=[];const mark=(stage,extra={})=>{const row={stage,monoMs:performance.now(),elapsedMs:performance.now()-started,...extra};if(stages.length<256)stages.push(row);};mark('capture-begin',{traceId:control.traceId,parentTraceId:architecture.current()});
   runCapture=(exe,args,options)=>{
    const operation=args.includes('--import')?'import':'render',task=run(exe,args,{...options,signal:control.controller.signal});let tail='';const once=new Set();
    if(task.child){mark('process-created',{operation,pid:task.child.pid});architecture.event('godot-process-created',{traceId:control.traceId,operation,childPid:task.child.pid});task.child.stdout?.on('data',b=>{tail+=String(b);let end;while((end=tail.indexOf('\n'))>=0){const line=tail.slice(0,end);tail=tail.slice(end+1);if(line.startsWith('KOKORA_CAPTURE_STAGE ')){try{const v=JSON.parse(line.slice(21));if(/^[a-z-]{1,40}$/.test(v.stage)&&Number.isFinite(v.monoUs))mark(v.stage,{operation,pid:v.pid,godotMonoUs:v.monoUs});}catch{}}else for(const stage of ['first_scan_filesystem','reimport','update_scripts_classes'])if(line.includes(stage)&&!once.has(stage)){once.add(stage);mark(stage,{operation,pid:task.child.pid});}}if(tail.length>8192)tail=tail.slice(-8192);});}
    return task.then(value=>{mark('process-exited',{operation,pid:task.child?.pid,code:0});return value},error=>{mark('process-exited',{operation,pid:task.child?.pid,code:error.code??null,killed:!!error.killed});throw error});
   };
  try{
   const before=indexed.sourceVersion;mark('source-version');fs.mkdirSync(folder,{recursive:true});
   const progress=phase=>updateState(p,scene.id,{status:'GENERATING',phase,jobId:job,sourceVersion:before,at:new Date().toISOString()});progress('PREPARING');
   const previous=read(p).preview,engine=await hub.engine();let reuse=false;
   if(previous?.sourceVersion===before&&previous.engine===(engine.version||'4.7.2')&&/^runs\/[a-f0-9-]{36}\/preview$/.test(previous.folder)){
    const candidate=path.join(directory(p),previous.folder);
    if(fs.existsSync(candidate)&&await fileWork('version',{root:candidate})===previous.previewVersion&&(!previous.cacheState||await fileWork('cache-valid',{root:candidate,state:previous.cacheState}))){preview=candidate;reuse=true;}
   }
   mark('reuse-check');if(!reuse)await fileWork('copy',{source:p.rootPath,target:preview});mark('copy-complete');check();
   if(await fileWork('version',{root:p.rootPath})!==before)throw Error('HUB_SCENE_SOURCE_CHANGED');
   const opts={cwd:preview,windowsHide:true,timeout:60000,maxBuffer:2*1024*1024};
   let seeded=false;if(!reuse){progress('PREPARING');const seed=await fileWork('seed',{source:p.rootPath,target:preview,engine,version:before,purpose:'capture'});seeded=seed.status==='COPIED'&&seed.skipEditorImportSafe===true;fs.writeFileSync(path.join(folder,'preimport-cache.json'),JSON.stringify(seed));mark('seed-complete');if(!seeded){progress('IMPORTING');await importResources({executable:engine.executable,project:preview,run:runCapture,log:path.join(folder,'import.log'),signal:control.controller.signal});}else fs.writeFileSync(path.join(folder,'import-reuse.json'),JSON.stringify({verifiedCompleteSeed:true,engineShaVerified:true,stillRequiresActualRender:true}));mark('import-complete',{reusedVerifiedMedia:seeded});
   const ready=read(p);ready.preview={sourceVersion:before,previewVersion:await fileWork('version',{root:preview}),folder:path.relative(directory(p),preview).replaceAll('\\','/'),engine:engine.version||'4.7.2',cacheState:await fileWork('cache-state',{root:preview})};atomicJson(path.join(directory(p),'captures.json'),ready);}
   fs.writeFileSync(path.join(folder,'preview-reuse.json'),JSON.stringify({reused:reuse,sourceVersion:before,preview:path.relative(directory(p),preview).replaceAll('\\','/')}));
   fs.writeFileSync(path.join(folder,'target.json'),JSON.stringify({scene:scene.ref,runtime:scene.capturePlan||null,startup:scene.captureStartup||null}));
   mark('render-request');check();progress('RENDERING');const renderStartedWallMs=performance.timeOrigin+performance.now();let rendered;const render=()=>runCapture(engine.executable,['--path',preview,'--resolution','1280x720','--script',fileURLToPath(new URL('./scene-capture.gd',import.meta.url)),'--',scene.ref,folder,path.join(folder,'target.json')],opts);
   try{rendered=await render();if(seeded&&/SCRIPT ERROR|Parse Error|Failed loading resource|ERR_FILE_CANT_OPEN/.test(rendered.stdout+'\n'+rendered.stderr))throw Object.assign(Error('HUB_CAPTURE_SEED_RUNTIME_FAILED'),{stdout:rendered.stdout,stderr:rendered.stderr});}
   catch(error){if(!seeded||control.controller.signal.aborted)throw error;fs.writeFileSync(path.join(folder,'seed-render-failure.log'),String(error.stdout||'')+'\n'+String(error.stderr||error.message));mark('verified-seed-runtime-fallback');progress('IMPORTING');await importResources({executable:engine.executable,project:preview,run:runCapture,log:path.join(folder,'fallback-import.log'),signal:control.controller.signal});progress('RENDERING');rendered=await render();}
   mark('render-process-complete');fs.writeFileSync(path.join(folder,'render.log'),rendered.stdout+'\n'+rendered.stderr);
   fs.writeFileSync(path.join(folder,'render-performance.json'),JSON.stringify({renderStartedWallMs,renderFinishedWallMs:performance.timeOrigin+performance.now()}));
   const renderOutput=rendered.stdout+'\n'+rendered.stderr;
   // A successful capture can emit this exact engine cleanup notice on exit.
   // Never mask script/import/render errors or an unsuccessful process exit.
   const completed=rendered.stdout.split(/\r?\n/).includes('KOKORA_CAPTURE_COMPLETE '+scene.ref),captureFile=path.join(folder,'capture.json');
   const verifiedTarget=completed&&fs.existsSync(captureFile)&&JSON.parse(fs.readFileSync(captureFile,'utf8')).actualScene===scene.ref;
   const checkedOutput=verifiedTarget?renderOutput.replace(/^ERROR: \d+ resources still in use at exit \(run with --verbose for details\)\.\r?\n[ \t]+at: clear \(core\/io\/resource\.cpp:\d+\)\r?$/gm,''):renderOutput;
   if(checkedOutput!==renderOutput)fs.writeFileSync(path.join(folder,'render-diagnostics.json'),JSON.stringify({normalProcessExit:true,captureCompleted:true,ignoredExactShutdownResourceNotice:true,rawLog:'render.log'}));
   if(/SCRIPT ERROR|Parse Error|ERROR:/.test(checkedOutput)||!fs.existsSync(captureFile))throw Error('HUB_SCENE_CAPTURE_FAILED');
   if(await fileWork('version',{root:p.rootPath})!==before)throw Error('HUB_SCENE_SOURCE_CHANGED');
   const observed=JSON.parse(fs.readFileSync(path.join(folder,'capture.json'),'utf8'));if(observed.scene!==scene.ref||observed.actualScene&&observed.actualScene!==scene.ref)throw Error('HUB_SCENE_TARGET_MISMATCH');
   const images={viewport:imageProof(path.join(folder,'scene.png')),...(observed.full?.available?{full:imageProof(path.join(folder,'full.png'))}:{})};mark('png-content-verified');const c={...observed,images,qualityVerified:true,sourceVersion:before,imageVersion:job,at:new Date().toISOString(),sceneId:scene.id,sceneSha256:scene.sceneSha256,folder:path.relative(directory(p),folder).replaceAll('\\','/')};
   const record=read(p);delete record.cacheWarning;record.captures[scene.id]=c;record.states={...record.states,[scene.id]:{status:'READY',jobId:job,imageVersion:job,at:c.at}};record.revision=(record.revision||0)+1;atomicJson(path.join(directory(p),'captures.json'),record);
   return projectWork('snapshot',{root,project:p,activeJobs:[...inFlight]},{signal:control.controller.signal});
  }catch(e){if(control.controller.signal.aborted){const reason=control.controller.signal.reason;e=Error(reason?.message==='HUB_SCENE_CAPTURE_DEFERRED'?'HUB_SCENE_CAPTURE_DEFERRED':'HUB_SCENE_CAPTURE_CANCELLED');
    const ownPreview=path.resolve(folder,'preview'),runsRoot=path.resolve(directory(p),'runs');
    if(path.dirname(path.resolve(folder))===runsRoot&&/^[a-f0-9-]{36}$/.test(path.basename(folder))&&preview===ownPreview&&read(p).preview?.folder!==path.relative(directory(p),ownPreview).replaceAll('\\','/'))await fs.promises.rm(ownPreview,{recursive:true,force:true}).catch(()=>{});
   }updateState(p,scene.id,{status:e.message==='HUB_SCENE_CAPTURE_DEFERRED'?'PENDING':'FAILED',jobId:job,code:/^HUB_[A-Z_]+$/.test(e.message)?e.message:e.killed?'HUB_SCENE_CAPTURE_TIMEOUT':'HUB_SCENE_CAPTURE_FAILED',at:new Date().toISOString()});fs.mkdirSync(folder,{recursive:true});fs.writeFileSync(path.join(folder,'failure.json'),JSON.stringify({code:e.message,exitCode:e.code??null,signal:e.signal??null,killed:e.killed===true,stdout:e.stdout||'',stderr:e.stderr||'',at:new Date().toISOString()}));if(!/^HUB_[A-Z_]+$/.test(e.message)&&(!e.code||typeof e.code==='number'||e.killed))throw Object.assign(Error(e.killed?'HUB_SCENE_CAPTURE_TIMEOUT':'HUB_SCENE_CAPTURE_FAILED'),{phase:'GODOT_CAPTURE',cause:e});e.phase??='SCENE_CAPTURE';throw e;}finally{mark('capture-end');await appendFile(path.join(folder,'p1-stages.jsonl'),stages.map(s=>JSON.stringify({...s,correlationId:job,projectId:p.projectId})+'\n').join('')).catch(()=>{});inFlight.delete(p.projectId);}
 }
 function image(projectId,sceneId,view='viewport',version){const p=bound(projectId);if(!/^[a-f0-9]{24}$/.test(sceneId))throw Error('HUB_SCENE_REQUIRED');let c=read(p).captures[sceneId];if(version&&version!==c?.imageVersion){if(!/^[a-f0-9-]{36}$/.test(version))throw Error('HUB_SCENE_IMAGE_UNAVAILABLE');const file=path.join(directory(p),'runs',version,'capture.json');if(!fs.existsSync(file))throw Error('HUB_SCENE_IMAGE_UNAVAILABLE');const observed=JSON.parse(fs.readFileSync(file,'utf8'));if(sceneIdentity(observed.actualScene||observed.scene)!==sceneId)throw Error('HUB_SCENE_IMAGE_UNAVAILABLE');c={...observed,folder:'runs/'+version};}if(!c||!/^runs\/[a-f0-9-]{36}$/.test(c.folder)||!['viewport','full'].includes(view)||view==='full'&&!c.full?.available)throw Error('HUB_SCENE_IMAGE_UNAVAILABLE');return path.join(directory(p),c.folder,view==='full'?'full.png':'scene.png');}
 async function reference(body){const p=bound(body.projectId);assertProjectIdentity(p,body);const index=await projectWork('index',{project:p}),s=index.scenes.find(s=>s.id===body.sceneId),c=read(p).captures[body.sceneId];
  if(!s||!c||body.imageVersion!==c.imageVersion)throw Error('HUB_SCENE_IMAGE_UNAVAILABLE');
  if(body.view==='full'&&!c.full?.available)throw Error('HUB_SCENE_IMAGE_UNAVAILABLE');
  if(![body.u,body.v].every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('HUB_SCENE_POSITION_INVALID');
  const selected=body.view==='full'&&c.full?.available?c.full:c;
  const stale=c.sourceVersion!==await projectWork('version',{root:p.rootPath}),point=imagePosition(selected,body.u,body.v),reliable=!stale&&point&&c.rootTransform&&selected.complexLayers.length===0;
  return {projectId:p.projectId,sceneId:s.id,sceneRef:s.ref,sceneName:s.name,imageVersion:c.imageVersion,sourceVersion:c.sourceVersion,view:body.view==='full'?'full':'viewport',normalized:[body.u,body.v],mode:reliable?'WORLD_2D':'VISUAL_REFERENCE',worldPosition:reliable?point:null,stale,reason:stale?'画面已过期，仅作为视觉参考':reliable?'实际引擎视口与相机变换':'画面包含复杂图层，仅作为视觉参考',instruction:'This is optional user location context, not a completed edit. Inspect the actual scene and choose the relevant node/layer before modifying. Do not treat UI, parallax or stale image pixels as precise scene coordinates.'};
 }
 function playEntry(body){const p=bound(body.projectId);assertProjectIdentity(p,body);const s=inspectProject(p).scenes.find(s=>s.id===body.sceneId);if(!s||(s.role==='UNCONFIRMED'&&!s.capturePlan))throw Error('HUB_SCENE_PREVIEW_ONLY');return {scene:s.ref,scenePlan:s.capturePlan||null,sourceVersion:sourceVersion(p.rootPath)};}
 function storyImage(projectId,chapterId){const p=bound(projectId),index=inspectProject(p),c=index.chapters.find(c=>c.id===chapterId),scene=index.scenes.find(s=>s.id===c?.sceneId),proof=scene?playEvidence(p,scene,sourceVersion(p.rootPath)):null;if(!proof?.image||!/^observations\/[\w-]+\.png$/.test(proof.image))throw Error('HUB_STORY_IMAGE_UNAVAILABLE');return path.join(directory(p),proof.image);}
 function snapshotAsync(projectId,{signal=requestSignal()}={}){
  const p=bound(projectId);if(signal?.aborted)return Promise.reject(signal.reason);
  let job=readJobs.get(projectId);
  if(!job||job.controller.signal.aborted){
   job={controller:new AbortController(),users:0,settled:false};
   job.promise=projectWork('snapshot',{root,project:p,activeJobs:[...inFlight]},{signal:job.controller.signal}).finally(()=>{job.settled=true;if(readJobs.get(projectId)===job)readJobs.delete(projectId)});
   readJobs.set(projectId,job);
  }
  // Each HTTP reader owns only its subscription. Cancel disk work after the last
  // reader leaves, never because a different view/request stopped waiting.
  job.users++;
  return new Promise((resolve,reject)=>{
   let finished=false;
   const finish=(error,value)=>{if(finished)return;finished=true;signal?.removeEventListener('abort',abort);job.users--;if(!job.users&&!job.settled){job.controller.abort(Error('HUB_REQUEST_CANCELLED'));if(readJobs.get(projectId)===job)readJobs.delete(projectId)}error?reject(error):resolve(value);};
   const abort=()=>finish(signal.reason||Error('HUB_REQUEST_CANCELLED'));
   signal?.addEventListener('abort',abort,{once:true});job.promise.then(value=>finish(null,value),error=>finish(error));if(signal?.aborted)abort();
  });
 }
 async function playEntryAsync(body,{tour=false}={}){const p=bound(body.projectId);assertProjectIdentity(p,body);const index=await projectWork('index',{project:p}),s=index.scenes.find(s=>s.id===body.sceneId);if(!s||(!tour&&s.role==='UNCONFIRMED'&&!s.capturePlan))throw Error('HUB_SCENE_PREVIEW_ONLY');return{scene:s.ref,scenePlan:s.capturePlan||null,sourceVersion:await projectWork('version',{root:p.rootPath})};}
 async function pauseAutomaticCapture(projectId){const job=captureJobs.get(projectId);if(!job)return;if(!job.automatic)throw Error('HUB_SCENE_CAPTURE_BUSY');job.controller.abort(Error('HUB_SCENE_CAPTURE_DEFERRED'));await Promise.race([job.promise.catch(()=>{}),new Promise(resolve=>{const timer=setTimeout(resolve,4000);timer.unref?.()})]);if(captureJobs.has(projectId))throw Error('HUB_SCENE_CAPTURE_BUSY');}
 async function drainCaptures(){const jobs=[...captureJobs.values()];for(const job of jobs)job.controller.abort(Error('HUB_SCENE_CAPTURE_CANCELLED'));await Promise.allSettled(jobs.map(job=>job.promise));return{cancelled:jobs.length};}
 return {pauseAutomaticCapture,drainCaptures,snapshot,snapshotAsync,capture,captureStatus,image,reference,playEntry,playEntryAsync,storyImage};
}



