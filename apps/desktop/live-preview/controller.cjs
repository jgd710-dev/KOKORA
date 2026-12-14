'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const {note:performanceNote,count:performanceCount}=require('../performance.cjs');
const architecture=require('../../../packages/diagnostics/trace.cjs');
const {validateTarget}=require('./game-target.cjs');
const {validateRoster,validateInvocation}=require('./game-actions.cjs');
const {previewInfo}=require('./preview-info.cjs');
const {monitorEventLoopDelay}=require('node:perf_hooks');
function install({electron,owner,allow,authorize,userPrefs,sceneApi=async()=>({ok:false,code:'SCENE_API_UNAVAILABLE'}),onState=()=>{},workspace=()=>process.env.KOKORA_PREVIEW_R3_WORKSPACE}){
 const sceneEdit=(()=>{let p;return()=>p||(p=import('../../../packages/hub/scene-edit.mjs'));})();
 let target=null,targetLocked=false;const targetNotify=v=>{const w=owner();if(w&&!w.isDestroyed())w.webContents.send('hub:game-target',v);};const clearTarget=()=>{target=null;targetLocked=false;targetNotify({phase:'cleared'});};
 let controlBusy=false,authorizationAbort=null,pendingAttempt=null;
 let lastTourScene=null;
 let session=null,pending=false,generation=0,context=null,latestGeometry=null,desiredVisible=false,auxWindows=[];
 // Whether a tour is connected (game window up, control bridge ready), reported only on change; the planner window shows its screenshot button from it.
 let lastTour='';const reportTour=value=>{const connected=value?.phase==='window'&&value.controlAvailable===true&&!!session&&!session.stopping,next={connected,projectId:connected?session.project.projectId:null},key=JSON.stringify(next);if(key===lastTour)return;lastTour=key;try{onState(next);}catch{}};
 const notify=value=>{reportTour(value);const w=owner();if(w&&!w.isDestroyed())w.webContents.send('hub:live-preview-state',value);};
 const identity=p=>JSON.stringify([p.projectId,p.rootPath,p.canvasId,p.executorSessionId]);
 const send=(s,c)=>{
  if(!s?.bridge.stdin.writable)return;
  performanceCount(c.action==='view'?'viewRequests':'controlRequests');
  if(c.action!=='view'){s.bridge.stdin.write(JSON.stringify(c)+'\n');return;}
  s.latestLayout=c;if(s.layoutWriting){performanceCount('viewCoalesced');return;}
  const flush=()=>{if(!s.latestLayout||!s.bridge.stdin.writable){s.layoutWriting=false;return;}
   performanceCount('viewWrites');const value=s.latestLayout;s.latestLayout=null;s.layoutWriting=true;
   s.bridge.stdin.write(JSON.stringify(value)+'\n',()=>{s.layoutWriting=false;if(s.latestLayout)setImmediate(flush);});};flush();
 };
 // View mode state travels with the preview state so the toolbar can show it; it is only notified when it changes.
 const setViewState=(s,patch)=>{if(session!==s||s.stopping)return;if(Object.keys(patch).every(k=>s.state[k]===patch[k]))return;s.state={...s.state,...patch};notify(s.state);};
 // A screenshot reported by the owned game process. Only the fixed file name pattern, a real PNG and a bounded size are accepted; the file is
 // copied into a rolling set of ten slots under the Hub workspace (outside the project and outside Git) and returned as a data URL.
 let shotSlot=0;
 const finishShot=(s,result)=>{
  if(!result?.ok)return{ok:false,message:typeof result?.message==='string'?result.message.slice(0,200):'游戏没有返回截图。'};
  try{
   const source=String(result.path||''),name=path.basename(source);
   if(!/^kokora-view-[0-9a-f]{8}\.png$/.test(name))throw Error('SHOT_NAME_INVALID');
   const stat=fs.statSync(source);if(!stat.isFile()||stat.size<64||stat.size>12*1024*1024)throw Error('SHOT_SIZE_INVALID');
   const bytes=fs.readFileSync(source);if(bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')throw Error('SHOT_NOT_PNG');
   const dir=path.join(workspace(),'work','tour-shots');fs.mkdirSync(dir,{recursive:true});
   const file=path.join(dir,'view-'+(shotSlot++%10)+'.png');fs.writeFileSync(file,bytes);
   return{ok:true,file,bytes:bytes.length,width:Number(result.width)||0,height:Number(result.height)||0,overlay:result.overlay===true,dataUrl:'data:image/png;base64,'+bytes.toString('base64')};
  }catch(error){return{ok:false,message:'截图文件未通过检查：'+error.message};}
 };

 // ---------- R6: editing the scene from the view mode ----------
 // One request/answer round trip to the game over the control channel (same path and token as the toolbar commands).
 const controlRequest=(s,action,extra={},timeout=4000)=>new Promise((resolve,reject)=>{
  if(!s||s.stopping||!s.state.controlAvailable)return reject(Error('预览没有连接。'));
  const id=crypto.randomUUID(),timer=setTimeout(()=>{s.requests.delete(id);reject(Error('游戏没有及时响应。'));},timeout);
  s.requests.set(id,{resolve,reject,timer,action,startedAt:performance.now()});send(s,{action,id,...extra});
 });
 // The Hub decides from the scene FILE whether the selected object may be edited directly; the game only obeys the answer.
 async function editInfo(s,t){
  if(!t||t.type==='position'||t.type==='item')return{kind:'none',ok:false,reason:''};
  if(s.placed?.has(t.nodePath)){const block=s.placedBlock?.has(t.nodePath)===true;return{kind:block?'instance':'sprite',ok:true,canFlip:!block,...(block?{canOrder:true}:{}),canDelete:true};}   // placed from the build tray, not saved yet (a block is an instance: move/scale/delete and draw order, no flip)
  const cls=t.sourceClass;
  if(cls==='A-nested'){
   // Written in the scene file as an instance (the whole prefab can be edited) or created from a prefab by game code at run time (not in the file at all)?
   try{const {instanceRoots,resolveScene}=await sceneEdit(),text=fs.readFileSync(resolveScene(s.project.rootPath,s.scenePath?s.scenePath:t.scenePath),'utf8');
    if(instanceRoots(text).some(r=>t.nodePath.startsWith(r+'/')))return{kind:'nested',ok:false,reason:'这个物体属于预制体实例内部，不能单独修改；可以选中整个预制体实例后再编辑。'};}catch{}
   // Since tour runtime 1.1-r54 objects created by code are classified B/C (by object); an A-nested here is inside the scene file's prefab content.
   return{kind:'nested-deep',ok:false,reason:'这个物体属于预制体内部，不能单独修改；可以交给 AI。'};
  }
  if(cls!=='A'){const {aiOnlyReason}=await import('../../../packages/hub/tour-reference.mjs');return{kind:'ai',ok:false,reason:aiOnlyReason(cls)};}
  try{
   const {checkEditable,resolveScene,fingerprint,scriptOverride}=await sceneEdit(),file=resolveScene(s.project.rootPath,s.scenePath?s.scenePath:t.scenePath),bytes=fs.readFileSync(file),fp=fingerprint(bytes);
   if(s.state.edit?.sceneFp&&fp!==s.state.edit.sceneFp)return{kind:'stale',ok:false,reason:'场景文件在进入巡览之后被 AI 或其他程序改动过；请重启预览后再修改，以免覆盖它们的改动。'};
   const text=bytes.toString('utf8'),c=checkEditable(text,t.nodePath),d=checkEditable(text,t.nodePath,{forDelete:true});
   if(!c.editable)return{kind:'no',ok:false,code:c.code,reason:c.reason};
   const info={kind:c.kind,ok:true,canFlip:c.canFlip,...(c.canOrder?{canOrder:true}:{}),canDelete:d.editable,deleteReason:d.editable?'':d.reason};
   // R6a: an object this tool has saved before, whose running value no longer equals the file's, is positioned by game code. Never blocks editing or saving.
   if(!(s.state.edit?.dirty>0))try{
    const scene=s.scenePath?s.scenePath:t.scenePath;
    if(!s.savedMap)s.savedMap=(await sceneApi('status',{...s.project})).saved||{};
    if((s.savedMap[scene]||[]).includes(t.nodePath)){
     const live=(await controlRequest(s,'edit-inspect',{path:t.nodePath},3000)).values,keys=scriptOverride(c.values,live);
     if(keys.length){const {scriptNote}=await import('../../../packages/hub/tour-reference.mjs');info.script={keys,file:c.values,live};info.scriptNote=scriptNote(keys);}
    }
   }catch{}
   return info;
  }catch(error){return{kind:'no',ok:false,code:error.code||'EDIT_CHECK_FAILED',reason:'读取场景文件失败：'+(error.code||error.message)};}
 }
 async function applyEditInfo(s,t){
  const info={...await editInfo(s,t),targetId:t.id,sourceClass:t.sourceClass};if(session!==s||s.stopping||target?.id!==t.id)return;
  s.targetEdit=info;
  try{await controlRequest(s,'edit-allow',{path:t.nodePath,ok:info.ok===true,canDelete:info.canDelete===true,canFlip:info.canFlip===true,reason:info.reason||info.deleteReason||''});}catch{}
  targetNotify({phase:'selected',target:t,edit:info});
 }
 const FRIENDLY={FILE_CHANGED:'场景文件在进入巡览之后被 AI 或其他程序改动过，没有保存。你的修改还在画面里，可以选择“放弃修改”或“交给 AI”。',AI_RUNNING:'AI 正在执行，暂时不能保存；等它结束后再保存。',VALUE_CHANGED:'场景文件里这个物体的数值已经和进入时不同，没有保存。',NOT_EDITABLE:'有物体不能直接保存修改。',FILE_CHANGED_DURING_SAVE:'保存过程中场景文件被别的程序改动，没有覆盖它。',UNDO_CONFLICT:'场景文件在保存之后被 AI 或其他程序改过，为避免覆盖，不能撤销上次保存。',NOTHING_TO_UNDO:'没有可撤销的保存。'};
 const friendly=r=>FRIENDLY[r.code]||(r.message?'保存没有完成：'+r.message:'保存没有完成。')+(r.rolledBack===false?'（回滚也没有成功，请检查场景文件）':'');
 // ---------- P4a build tray: see tray-link.cjs ----------
 const trayLink=require('./tray-link.cjs').createTrayLink({sceneApi,controlRequest,prefs:userPrefs,onWiringBadge:(s,name)=>{if(session!==s||s.stopping)return;s.state={...s.state,wiringRequest:{name,at:Date.now()}};notify(s.state);}});
 async function saveEdits(){
  if(controlBusy)throw Error('预览控制操作正在进行。');if(!session)throw Error('预览未运行。');
  controlBusy=true;
  try{
   const s=session,col=await controlRequest(s,'edit-collect',{},8000);
   if(col.ok&&col.pendingImports>0)return{ok:false,code:'IMPORTING',message:'有 '+col.pendingImports+' 个素材还在导入中，等“导入中”消失后再保存。'};
   if(!col.ok||!Array.isArray(col.ops)||!col.ops.length)return{ok:false,code:'NOTHING_TO_SAVE',message:'没有未保存的修改。'};
   const r=await sceneApi('save',{...s.project,scene:col.scene,baseFp:col.sceneFp,ops:col.ops});
   if(!r.ok)return{ok:false,code:r.code,message:friendly(r),detail:r.detail,rolledBack:r.rolledBack,aiRunning:r.code==='AI_RUNNING'};
   s.savedMap=null;s.placed?.clear();try{await controlRequest(s,'edit-commit',{fp:r.afterFp},8000);}catch{}
   return{ok:true,saved:col.ops.length,message:'已保存 '+col.ops.length+' 处修改（已备份原文件，可以撤销上次保存）。'};
  }finally{controlBusy=false;}
 }
 const dirtyCount=()=>session&&!session.stopping?session.state.edit?.dirty||0:0;
 const alive=pid=>{try{process.kill(pid,0);return true;}catch(e){return e.code==='EPERM';}};
 const waitFor=async(test,ms)=>{const end=performance.now()+ms;while(performance.now()<end){if(test())return true;await new Promise(r=>setTimeout(r,100));}return test();};
 // A stop the bridge did not complete within the grace period. Only processes this controller started are touched: the bridge through its own
 // ChildProcess handle, and the game bound to it by bridge.py's kill-on-close job. A game that still survives is ended only if its command line
 // carries this session's private run folder; anything that cannot be proven ours is left alone and reported.
 async function escalate(s){
  performanceNote('p1-stop-escalation',{correlationId:s.traceId,bridgePid:s.bridge.pid,gamePid:s.gamePid});
  s.escalated=true;s.state={phase:'stopping',message:'预览没有在期限内正常退出，正在结束本次巡览启动的承载进程…'};notify(s.state);
  if(s.bridge.exitCode===null&&s.bridge.signalCode===null){try{s.bridge.kill();}catch{}}
  if(!await Promise.race([s.done.then(()=>true),new Promise(r=>setTimeout(()=>r(false),4000))]))return{ok:false,message:`预览承载进程（PID ${s.bridge.pid}）无法结束，未影响其他程序。请在任务管理器结束该进程后重试停止。`};
  if(s.gamePid&&alive(s.gamePid)&&!await waitFor(()=>!alive(s.gamePid),2000)){
   let cmd='';try{cmd=await new Promise((res,rej)=>require('node:child_process').execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',`(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(s.gamePid)}").CommandLine`],{windowsHide:true,timeout:8000},(e,out)=>e?rej(e):res(String(out))));}catch{}
   if(cmd.toLowerCase().includes(s.out.toLowerCase())&&/godot/i.test(cmd)){try{process.kill(s.gamePid);}catch{}await waitFor(()=>!alive(s.gamePid),2000);}
   if(alive(s.gamePid))return{ok:false,message:`本次巡览的游戏进程（PID ${s.gamePid}）仍在运行，${cmd?'':'无法确认其归属，'}未强制结束；请确认没有未保存内容后在任务管理器结束该进程，再重试停止。`};
  }
  return{ok:true};
 }
 async function stop({cancelPending=true}={}){if(cancelPending){if(pendingAttempt)pendingAttempt.cancelled=true;authorizationAbort?.abort();}performanceNote('p1-stop-received',{monoMs:performance.now(),correlationId:session?.traceId,previewSession:session?.previewSession});clearTarget();generation++;const s=session;if(!s){notify({phase:'stopped'});return;}
  if(s.stopTask)return s.stopTask; // repeated stop requests share the one stop in progress
  clearTimeout(s.readyTimer);s.stopping=true;s.state={phase:'stopping',message:'正在正常停止预览…'};notify(s.state);send(s,{action:'stop'});
  const task=(async()=>{
   let timer;try{await Promise.race([s.done,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),9000);})]);}
   catch{const r=await escalate(s);if(!r.ok){s.stopTask=null;s.state={phase:'failed',message:r.message};notify(s.state);throw Error(r.message);}}
   finally{clearTimeout(timer);}
   if(session===s)session=null;if(s.stopError)throw Object.assign(Error(s.failureMessage),{code:s.stopError});notify({phase:'stopped',exitCode:s.exitCode,...(s.escalated?{message:'预览没有正常退出，已结束本次巡览的承载进程。'}:{})});
  })();
  s.stopTask=task;return task;
 }
 async function start(value){
  const traceStart=performance.now(),traceId=/^[a-f0-9-]{36}$/.test(value.traceId||'')?value.traceId:crypto.randomUUID();performanceNote('p1-start-received',{correlationId:traceId,monoMs:traceStart});
  if(context!==identity(value.project))throw Error('当前工程已切换，请重新进入大图。');
  const key=identity(value.project)+'|'+value.sceneId;
  if(pending){const previous=pendingAttempt;if(previous?.key===key&&!previous.cancelled)return{phase:'preparing',message:'正在准备同一预览，可继续操作工作区或点击停止。',pending:true};await stop();if(previous)await previous.done;return start(value);}
  if(session&&!session.stopping&&session.key!==key&&(session.state.edit?.dirty||0)>0&&value.discardEdits!==true)return{...session.state,editsUnsaved:true,dirty:session.state.edit.dirty,pendingSceneId:value.sceneId};
  if(session?.key===key&&!session.stopping){send(session,{action:'view',layout:latestGeometry,visible:desiredVisible});return{...session.state,reused:true,picking:session.picking};}
  pending=true;const attempt={cancelled:false,key};attempt.done=new Promise(resolve=>{attempt.finish=resolve});pendingAttempt=attempt;
  try{
   if(session)await stop({cancelPending:false});if(attempt.cancelled)throw new DOMException('预览准备已取消。','AbortError');const ticket=++generation;notify({phase:'preparing',message:'正在核对当前工程和场景…'});
   authorizationAbort=new AbortController();const approved=await authorize({...value.project,sceneId:value.sceneId,traceId},{signal:AbortSignal.any([authorizationAbort.signal,AbortSignal.timeout(30000)])});performanceNote('p1-authorized',{correlationId:traceId,monoMs:performance.now(),elapsedMs:performance.now()-traceStart});
   if(ticket!==generation||context!==identity(value.project))throw Error('工程或预览视图已切换，本次未启动。');
   if(approved.creatorTour!==true)throw Error('KOKORA巡览基础设施未通过产品契约核对，未启动普通试玩。');
   const info=await previewInfo(approved.rootPath,approved.entryArgs);
   if(attempt.cancelled||ticket!==generation||context!==identity(value.project))throw new DOMException('预览准备已取消。','AbortError');
   const w=owner();if(!w||w.isDestroyed())throw Error('工作区窗口已关闭。');
   const out=path.join(workspace(),'work/live-preview',crypto.randomUUID());fs.mkdirSync(out,{recursive:true});
   fs.writeFileSync(path.join(out,'config.json'),JSON.stringify({godot:approved.executable,project:approved.rootPath,entryArgs:approved.entryArgs,requireRenderSignal:approved.creatorTourMode==='PROJECT_RUNTIME',requireTourReady:approved.creatorTour===true,expectedTourScene:approved.creatorTourScene,previewMaxFps:[30,60].includes(Number(process.env.KOKORA_PREVIEW_MAX_FPS))?Number(process.env.KOKORA_PREVIEW_MAX_FPS):30,controlToken:crypto.randomBytes(24).toString('hex'),previewSession:path.basename(out),traceId}));
   const bridge=spawn(path.resolve(__dirname,'../../../runtime/python/python.exe'),['-I',path.join(__dirname,'bridge.py'),out],{windowsHide:true,stdio:['pipe','pipe','pipe']});
   const entry=approved.entryArgs.find(a=>typeof a==='string'&&a.endsWith('.tscn'));
   performanceNote('p1-bridge-spawn',{correlationId:traceId,monoMs:performance.now(),childPid:bridge.pid});
   lastTourScene={project:{...value.project},scene:entry?'res://'+path.relative(approved.rootPath,entry).replaceAll('\\','/'):null};
   const s={traceId,traceStart,sceneId:value.sceneId,project:{...value.project},previewSession:path.basename(out),scenePath:entry?'res://'+path.relative(approved.rootPath,entry).replaceAll('\\','/'):null,picking:false,requests:new Map(),key,bridge,out,state:{phase:'preparing',message:'正在启动真实Godot窗口…',gameActions:[],actionsRevision:0,controlAvailable:false,creatorTour:approved.creatorTour===true,...info},gamePid:null,startedAt:performance.now()};
   s.done=new Promise(resolve=>{s.finish=resolve;});session=s;if(process.env.KOKORA_R5_DIAG==='1'){const h=monitorEventLoopDelay({resolution:10});h.enable();s.diagTimer=setInterval(()=>{try{fs.appendFileSync(path.join(out,'main-diag.jsonl'),JSON.stringify({kind:'loop',wall:Date.now()/1000,p50:h.percentile(50)/1e6,p99:h.percentile(99)/1e6,max:h.max/1e6})+'\n');}catch{}h.reset();},1000);}s.readyTimer=setTimeout(()=>{if(session===s&&!s.stopping&&s.state.phase!=='window'){s.failureMessage='创作巡览就绪未在期限内确认，已停止等待；不会自动进入普通试玩。请查看本次运行日志或重试。';s.state={phase:'failed',message:s.failureMessage};notify(s.state);send(s,{action:'stop'});}},30000);let text='';
   const stream=process.env.KOKORA_DIAGNOSTICS==='0'?null:fs.createWriteStream(path.join(out,'bridge-events.jsonl'),{flags:'a'});let loggedBytes=0;
   // Drop diagnostic rows under backpressure, never queue game-control messages here.
   stream?.on('error',()=>{});const log={write(line){const size=Buffer.byteLength(line);if(!stream||stream.destroyed||loggedBytes+size>4*1024*1024||stream.writableLength>65536)return;loggedBytes+=size;stream.write(line);},end(){stream?.end();}};
   bridge.stdout.on('data',data=>{text+=data;let n;while((n=text.indexOf('\n'))>=0){const line=text.slice(0,n);text=text.slice(n+1);let e;try{e=JSON.parse(line);}catch{continue;}if(['spawn','window','control-ready','p1-stage','stopped'].includes(e.kind))performanceNote('p1-bridge-event',{correlationId:traceId,monoMs:performance.now(),elapsedMs:performance.now()-traceStart,event:e});log.write(JSON.stringify({...e,correlationId:traceId,hostMs:performance.now()-s.startedAt})+'\n');
    if(e.kind==='tour-failed'&&session===s&&!s.stopping){s.failureMessage='创作巡览未能启动：'+({CREATOR_TOUR_PROJECT_PROVIDER_MISSING_OR_AMBIGUOUS:'KOKORA巡览基础设施缺失或冲突，是产品兼容故障（未找到唯一工程级提供者），未运行游戏主菜单。',CREATOR_TOUR_2D_ADAPTER_REQUIRED:'当前核心支持2D场景，此工程需要对应的3D巡览适配。',CREATOR_TOUR_PLAYER_UNAVAILABLE:'工程适配没有返回真实主角，未伪造角色。'}[e.code]||e.code)+'；未自动退回试玩。';s.state={...s.state,phase:'failed',message:s.failureMessage};notify(s.state);}
    if(e.kind==='game-actions'&&session===s&&!s.stopping&&context===identity(s.project)){
     if(e.value?.schemaVersion===1&&e.value.previewSession===s.previewSession&&typeof e.value.scenePath==='string'&&e.value.scenePath!==s.scenePath){s.state={...s.state,gameActions:[],message:'游戏场景已切换，旧操作已清除；请重新进入对应场景预览。'};notify(s.state);}
     else try{s.state={...s.state,...validateRoster(e.value,s)};notify(s.state);}catch(error){performanceNote('game-actions-rejected',{reason:error.message});}
    }
    if(e.kind==='target-cleared' &&session===s&&!s.stopping)clearTarget();
    if(e.kind==='target'&&!targetLocked&&session===s&&!s.stopping&&context===identity(s.project)){try{const validationAt=performance.now();target=validateTarget(e.value,{project:s.project,previewSession:s.previewSession,scenePath:s.scenePath});performanceNote('target-validation',{ms:performance.now()-validationAt});if(process.env.KOKORA_R5_DIAG==='1')try{fs.appendFileSync(path.join(s.out,'main-diag.jsonl'),JSON.stringify({kind:'target',wall:Date.now()/1000,validateMs:performance.now()-validationAt})+'\n');}catch{}s.targetEdit=null;targetNotify({phase:'selected',target});void applyEditInfo(s,target);}catch(error){targetNotify({phase:'rejected',code:error.message});}}
    if(e.kind==='target-error'&&session===s)targetNotify({phase:'rejected',message:e.message});
    if(e.kind==='control-result'){const request=s.requests.get(e.id);if(request){s.requests.delete(e.id);clearTimeout(request.timer);if(request.action==='locate-mode'&&e.result.ok)s.picking=e.result.enabled;if(request.action==='target-lock'&&e.result.ok)targetLocked=e.result.enabled;performanceNote('control-result',{action:request.action,ms:performance.now()-request.startedAt});if(request.action==='view-mode'&&e.result.ok)setViewState(s,{viewMode:e.result.mode==='view'});request.resolve(request.action==='view-shot'?finishShot(s,e.result):e.result);}}
    if(e.kind==='heartbeat'&&session===s&&!s.stopping&&e.value&&typeof e.value.viewMode==='boolean')setViewState(s,{viewMode:e.value.viewMode,hasPlayer:e.value.hasPlayer!==false});
    if(e.kind==='edit-state'&&session===s&&!s.stopping&&e.value&&typeof e.value==='object')setViewState(s,{edit:e.value});
    if(e.kind==='control-ready'&&session===s&&!s.stopping){s.state={...s.state,controlAvailable:e.supported===true};notify(s.state);if(e.supported===true)void trayLink.sync(s);}
    if(e.kind==='tray-event'&&session===s&&!s.stopping)void trayLink.onEvent(s,e.value);
    if(e.kind==='spawn')s.gamePid=e.pid;
    if(e.kind==='window'&&session===s&&!s.stopping){clearTimeout(s.readyTimer);s.state={...s.state,phase:'window',message:s.state.creatorTour?'创作巡览已连接；请点击画面使用当前游戏按键。':'KOKORA巡览基础设施异常，未授权普通试玩。',pid:s.gamePid,windowDetectedMs:performance.now()-s.startedAt,inputVerified:false};notify(s.state);}
    if(e.kind==='stop-failed'){s.failureMessage='预览进程未能在期限内退出，请保留诊断记录；未终止其他Godot工程。';s.stopError=e.code;}
    if(e.kind==='stopped')s.exitCode=e.exitCode;
    if(e.kind==='audio-error')notify({...s.state,message:'预览静音未完成，可点击停止预览；未修改系统音量。'});
    if(e.kind==='game-exit'){s.state={phase:'stopped',gameActions:[],actionsRevision:0,exitCode:e.code};notify(s.state);}
   }});
   bridge.stderr.on('data',data=>{log.write(JSON.stringify({kind:'bridge-error',message:String(data)})+'\n');notify({phase:'failed',message:'原生预览异常；可停止后使用独立试玩。'});});
   bridge.on('error',e=>{notify({phase:'failed',message:'原生承载未能启动：'+e.message});});
   bridge.once('close',code=>{clearTimeout(s.readyTimer);clearInterval(s.diagTimer);for(const r of s.requests.values()){clearTimeout(r.timer);r.reject(Error("预览已停止，复位未完成。"));}s.requests.clear();s.finish();log.end();if(session===s){clearTarget();session=null;if(!s.escalated)notify({phase:s.failureMessage?'failed':code===0?'stopped':'failed',exitCode:s.exitCode,message:s.failureMessage||(code===0?'预览已停止。':'预览退出异常，可使用独立试玩。')});}});
   send(s,{action:'start',mode:'workspace-R3',parent:w.getNativeWindowHandle().readBigUInt64LE().toString(),rect:[0,0,640,360],layout:latestGeometry||{insetsCss:[40,150,40,200],zoom:w.webContents.getZoomFactor()}});
   send(s,{action:'view',layout:latestGeometry,visible:desiredVisible});if(auxWindows.length)send(s,{action:'aux-windows',hwnds:auxWindows});return s.state;
  }catch(error){notify({phase:error.name==='AbortError'?'stopped':'failed',message:error.name==='AbortError'?'预览准备已取消。':error.name==='TimeoutError'?'工程准备超时，未启动游戏；可重试。':error.message});if(error.name==='AbortError')return{phase:'stopped',message:'预览准备已取消。'};throw error;}finally{authorizationAbort=null;if(pendingAttempt===attempt)pendingAttempt=null;pending=false;attempt.finish();}
 }
 electron.ipcMain.handle('hub:live-preview',(e,value)=>architecture.context(value?.traceId,()=>architecture.span('ipc.live.'+(value?.action||'invalid'),async()=>{
  if(!allow(e)||!value||typeof value.action!=='string')throw Error('无效实时预览来源');
  if(value.action==='clear-target')value={...value,action:'target-clear'};
  switch(value.action){
   case 'trace':{if(!/^[a-f0-9-]{36}$/.test(value.traceId||'')||!['live-click','world-open','image-loaded','ui-click','ui-feedback','render-error'].includes(value.stage)||(!Number.isFinite(value.rendererMonoMs)||!Number.isFinite(value.rendererTimeOrigin)))throw Error('无效诊断事件');architecture.event(value.stage,{traceId:value.traceId,durationMs:Number.isFinite(value.durationMs)&&value.durationMs>=0?Math.min(value.durationMs,60000):0,visible:value.visible===true});performanceNote('p1-renderer-stage',{correlationId:value.traceId,stage:value.stage,...(value.stage==='render-error'?{error:String(value.error||'').slice(0,200)}:{}),rendererMonoMs:value.rendererMonoMs,rendererTimeOrigin:value.rendererTimeOrigin,monoMs:performance.now()});return{};}
   case 'bind':{const next=identity(value.project||{});if(context!==next){context=next;await stop();}return{phase:'bound'};}
   case 'start':return start(value);
   case 'game-action':
   case 'target-lock':
   case 'view-mode':
   case 'locate-mode':if(['locate-mode','target-lock','view-mode'].includes(value.action)&&typeof value.enabled!=='boolean')throw Error('对象定位模式值无效。');
   case 'edit-op':
   case 'edit-select-instance':
   case 'view-camera-reset':
   case 'view-shot':
   case 'target-clear':
   case 'mark-position':
   case 'reset':{if(controlBusy)throw Error('预览控制操作正在进行。');if(!session)throw Error('预览未运行。');if(!session.state.controlAvailable)return{ok:false,message:'KOKORA巡览控制桥未就绪，是当前工程的产品兼容故障；请停止并保留诊断记录。'};const invocation=value.action==='game-action'?validateInvocation(value,session,context,identity):{};controlBusy=true;try{const s=session,id=crypto.randomUUID();return await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{s.requests.delete(id);reject(Error(value.action==='game-action'?'游戏操作未及时确认，结果未知；请查看游戏状态，勿自动重试。':'游戏未响应控制操作，请使用重启预览。'));},value.action==='view-shot'?12000:3000);s.requests.set(id,{resolve,reject,timer,action:value.action,startedAt:performance.now()});send(s,{action:value.action,id,...invocation,...(['locate-mode','target-lock','view-mode'].includes(value.action)?{enabled:value.enabled}:{}),...(value.action==='view-shot'?{overlay:value.overlay===true}:{}),...(value.action==='edit-op'?{op:String(value.op||'')}:{}),...(value.action==='edit-lock'?{enabled:value.enabled===true}:{})});});}finally{controlBusy=false;}}
   case 'restart':{if(controlBusy||pending)throw Error('预览控制操作正在进行。');controlBusy=true;try{const stopping=stop(),ticket=generation;await stopping;if(ticket!==generation)return{phase:'stopped',message:'重启已取消。'};return await start(value);}finally{controlBusy=false;}}
   case 'stop':return stop();
   case 'visibility':desiredVisible=!!value.visible;send(session,{action:'view',layout:latestGeometry,visible:desiredVisible});return{};
   case 'view':
   case 'geometry':{
    const a=value.insetsCss;if(!Array.isArray(a)||a.length!==4||!a.every(n=>Number.isFinite(n)&&n>=0&&n<20000))throw Error('预览区域无效');
    if(value.action==='view'){if(typeof value.visible!=='boolean')throw Error('预览显示状态无效');desiredVisible=value.visible;}
    // R6b fix: the measured picture rect (CSS px, after layout), the page's real devicePixelRatio and the toolbar's bottom edge. The bridge places the
    // container from these and the web contents' own screen position; the insets stay only as a fallback for an older page.
    const fin=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<hi,rc=value.rectCss;
    const next={insetsCss:a,zoom:owner().webContents.getZoomFactor()};
    if(Array.isArray(rc)&&rc.length===4&&rc.every(n=>fin(n,0,40000)))next.rectCss=rc;
    if(Array.isArray(value.baseRectCss)&&value.baseRectCss.length===2&&value.baseRectCss.every(n=>fin(n,1,40000)))next.baseRectCss=value.baseRectCss;
    if(fin(value.dpr,0.25,8))next.dpr=value.dpr;
    if(fin(value.guardCss,0,40000))next.guardCss=value.guardCss;
    const changed=JSON.stringify(next)!==JSON.stringify(latestGeometry);latestGeometry=next;
    if(changed||value.action==='view')send(session,{action:'view',layout:latestGeometry,visible:desiredVisible});return{};
   }
   case 'target-status':return target&&session?{phase:'selected',target,locked:targetLocked,edit:session.targetEdit?.targetId===target.id?session.targetEdit:null}:{phase:'cleared'};
   // The AI-activity lock is pushed automatically; it must never make the user's own click fail with "operation in progress", so it does not take controlBusy.
   case 'edit-lock':{if(!session||session.stopping||!session.state.controlAvailable)return{ok:false};try{return await controlRequest(session,'edit-lock',{enabled:value.enabled===true},4000);}catch{return{ok:false};}}
   // "本关有 N 个物件待接线": counted from the scene FILE, so it also works after the tour was closed. The text is only ever put into the composer, never sent.
   case 'wiring-status':
   case 'wiring-task':{const t=session&&!session.stopping?{project:session.project,scene:session.scenePath}:lastTourScene;if(!t?.scene)return{ok:false,count:0};try{const r=await sceneApi('wiring',{...t.project,scene:t.scene,task:value.action==='wiring-task',...(value.action==='wiring-task'&&typeof value.only==='string'&&value.only?{only:value.only}:{})});return r.ok?{ok:true,count:r.count,...(r.text?{text:r.text}:{})}:{ok:false,count:0,message:r.message};}catch(e){return{ok:false,count:0,message:String(e.message||e).slice(0,120)};}}
   case 'tray-refresh':return session?trayLink.sync(session):{ok:false};
   case 'edit-save-precheck':{const {godotEditorOpen}=await sceneEdit();return{ok:true,dirty:dirtyCount(),editorOpen:session?await godotEditorOpen(session.project.rootPath):false};}
   case 'edit-save':return saveEdits();
   case 'edit-inspect':{if(!session)return{ok:false};return controlRequest(session,'edit-inspect',{path:String(value.path||'')},4000);}
   case 'edit-ops':{if(!session)return{ok:false};const col=await controlRequest(session,'edit-collect',{},8000);return col;}
   case 'edit-save-status':{if(!session)return{ok:false,code:'NO_PREVIEW'};const r=await sceneApi('status',{...session.project});return{...r,dirty:dirtyCount()};}
   case 'edit-undo-save':{if(!session)throw Error('预览未运行。');const r=await sceneApi('undo-save',{...session.project});if(!r.ok)return{ok:false,code:r.code,message:friendly(r)};return{ok:true,needsRestart:true,message:'已撤销上次保存，正在重新载入画面。'};}
   
   case 'status':return session?{...session.state,pid:session.gamePid,pending,picking:session.picking,viewMode:session.state.viewMode===true}:{phase:pending?'preparing':'stopped'};
   default:throw Error('不支持的预览操作');
  }
 })));
 // Other top-level windows of this app (the planner window) that count as "the app is in front" for preview visibility. Handles only; the
 // bridge re-checks that each belongs to the owner's process.
 const setAuxWindows=handles=>{auxWindows=handles.filter(h=>/^[0-9]{1,20}$/.test(String(h))).map(String).slice(0,8);if(session&&!session.stopping)send(session,{action:'aux-windows',hwnds:auxWindows});};
 // For the planner window: one screenshot of the connected tour (overlay hidden), same checks as the toolbar path.
 const capture=async()=>{
  const s=session;if(!s||s.stopping||s.state.phase!=='window'||!s.state.controlAvailable)return{ok:false,code:'TOUR_NOT_CONNECTED',message:'巡览画面没有连接。'};
  if(controlBusy)return{ok:false,code:'BUSY',message:'预览控制操作正在进行。'};
  controlBusy=true;
  try{const id=crypto.randomUUID();const result=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{s.requests.delete(id);reject(Error('游戏没有及时返回截图。'));},12000);s.requests.set(id,{resolve,reject,timer,action:'view-shot',startedAt:performance.now()});send(s,{action:'view-shot',id,overlay:false});});return result;}
  catch(error){return{ok:false,code:'SCREENSHOT_FAILED',message:error.message};}
  finally{controlBusy=false;}
 };
 return{stop,setAuxWindows,capture,dirtyCount};
}
module.exports={install};
