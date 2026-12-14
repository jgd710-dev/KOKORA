// IPC entrypoints are bound to the existing local main frame by the host.
'use strict';

const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process');
const createStore=({notify})=>({open:async()=>{notify?.({phase:'disabled',message:'Store disabled in open-source build'});return{opened:false,disabled:true};},close(){},bounds(){},zoom(){return 1;},fallback:async()=>({opened:false,disabled:true})});const core=require('./update-core.cjs'),policy=require('./update-policy.json'),build=require('./build-info.json');
function updateDownloadError(e,stage,cancelled){
 if(cancelled)return {phase:'cancelled',code:'UPDATE_DOWNLOAD_CANCELLED',message:'已取消下载；可以重新下载'};
 if(e?.name==='TimeoutError')return {phase:'failed',code:'UPDATE_DOWNLOAD_TIMEOUT',message:stage+'超时；请检查网络后重试，也可通过官网下载。'};
 if(e?.name==='AbortError')return {phase:'failed',code:'UPDATE_DOWNLOAD_INTERRUPTED',message:stage+'中断；请检查网络后重试，也可通过官网下载。'};
 const detail=String(e?.message||'');
 return {phase:'failed',code:'UPDATE_DOWNLOAD_FAILED',message:/[\u3400-\u9fff]/u.test(detail)?detail:stage+'失败；请检查网络后重试，也可通过官网下载。'};
}function installFeatures({electron,owner,allow,exit,home}){
 const sourceTrace=path.join(__dirname,'../diagnostics/trace.cjs');const architecture=require(fs.existsSync(sourceTrace)?sourceTrace:path.join(home(),'packages/diagnostics/trace.cjs')); 
 const perfSource=path.join(__dirname,'performance.cjs'),diagnostics=require(fs.existsSync(perfSource)?perfSource:path.join(home(),'apps/desktop/performance.cjs'));
 const {app,ipcMain,dialog,shell}=electron;let update={phase:'idle'},job,pendingInstall,confirming=false;
 const version=()=>({version:app.getVersion(),channel:app.isPackaged?build.channel:'development',buildId:build.buildId,packaged:app.isPackaged});
 const notify=(channel,value)=>{const w=owner();if(w&&!w.isDestroyed())w.webContents.send(channel,value);};
 const store=createStore({electron,owner,notify:s=>notify('hub:store-state',s)});
 const updateDir=app.isPackaged?path.join(app.getPath('userData'),'updates'):null,stateFile=updateDir&&path.join(updateDir,'update-state.json');
 let pendingState=null,saving=null,savedFingerprint='',savedCandidate=null;
 const ownedFile=f=>typeof f==='string'&&path.dirname(path.resolve(f))===path.resolve(updateDir||'.')&&/^KOKORA-[a-f0-9-]{36}\.exe$/.test(path.basename(f));
 const flush=()=>{if(!stateFile||saving)return saving||Promise.resolve();saving=(async()=>{while(pendingState){const value=pendingState;pendingState=null;const temp=stateFile+'.'+crypto.randomUUID()+'.tmp';try{await fs.promises.mkdir(updateDir,{recursive:true});await fs.promises.writeFile(temp,JSON.stringify(value),{flag:'wx'});await fs.promises.rename(temp,stateFile);}catch{await fs.promises.unlink(temp).catch(()=>{});}}})().finally(()=>{saving=null;if(pendingState)void flush();});return saving;};
 const remember=s=>{if(!stateFile||!s.manifest)return;const value={schemaVersion:1,phase:s.phase,manifest:s.manifest,...(ownedFile(s.file)?{file:s.file}:{})};const fingerprint=JSON.stringify(value);if(fingerprint===savedFingerprint)return;savedFingerprint=fingerprint;pendingState=value;void flush();};
 const set=s=>{
  if(s.phase==='failed'){
   const diagnosticId=architecture.current()||crypto.randomUUID(),stage=update.phase||'idle',code=s.code||'UPDATE_OPERATION_FAILED';
   const message=/[㐀-鿿]/u.test(String(s.message||''))?s.message:'更新操作失败，请检查网络后重试，也可通过官网下载。';
   s={...s,code,failedStage:stage,diagnosticId,message:message+'（诊断编号：'+diagnosticId+'）'};
   diagnostics.note('update-failed',{diagnosticId,code,stage});
  }
  update={...s,current:version()};remember(s);notify('hub:update-state',update);return update;
 };
 const restored=(async()=>{if(!stateFile)return;try{const stat=await fs.promises.lstat(stateFile);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>65536)return;const saved=JSON.parse(await fs.promises.readFile(stateFile,'utf8'));if(saved.schemaVersion!==1)return;core.validateManifest(saved.manifest);if(core.compare(saved.manifest.version,app.getVersion())<=0)return;
   if(saved.file&&ownedFile(saved.file))savedCandidate={manifest:saved.manifest,file:saved.file};
   // No network or installation on startup. API-only attestations must be rechecked explicitly.
   if(saved.phase==='ready'&&savedCandidate&&saved.manifest.authentication!=='github-release-api'){core.verifyManifest(saved.manifest);await core.verifyInstaller(saved.file,saved.manifest);set({phase:'ready',manifest:saved.manifest,file:saved.file,message:'已恢复上次完整校验的安装包；安装前仍会核对官方来源。'});}
   else set({phase:'failed',manifest:saved.manifest,retryable:true,recovered:true,code:'UPDATE_INTERRUPTED',message:'已恢复上次任务。继续时重新核对官方来源；完整文件可复用，中断文件将重新下载，不会自动安装。'});
 }catch{/* Bad or stale recovery data cannot authorize a download or installation. */}})();
 const handler=(name,fn)=>ipcMain.handle(name,(e,value)=>{if(!allow(e))throw Error('无效桌面功能来源');return architecture.context(value?.traceId,()=>architecture.observe('ipc.'+name+'.'+(typeof value?.action==='string'?value.action:'state'),()=>fn(value)));});
 // An announcement link: opened in the system browser only when it is HTTPS, has no credentials or port, and its host is in the link allow-list of announcements.config.json (the page is not trusted to decide that).
 handler('hub:announcement-link',async url=>{
  let u;try{u=new URL(String(url));}catch{throw Error('无效公告链接');}
  let hosts=[];try{hosts=JSON.parse(fs.readFileSync(process.env.KOKORA_ANNOUNCEMENTS_CONFIG||path.join(home(),'packages/hub/announcements.config.json'),'utf8')).linkHosts||[];}catch{}
  const host=u.hostname.toLowerCase();
  if(u.protocol!=='https:'||u.username||u.password||u.port||!hosts.some(h=>host===String(h).toLowerCase()||host.endsWith('.'+String(h).toLowerCase())))throw Error('公告链接不在允许范围内');
  await shell.openExternal(u.href);return {opened:true};
 });
 handler('hub:runtime-version',version);
 handler('hub:store',async v=>{if(v?.action==='open')return store.open(v.bounds);if(v?.action==='close'){store.close();return {closed:true};}if(v?.action==='bounds'){store.bounds(v.bounds);return {ok:true};}if(v?.action==='zoom')return {zoom:store.zoom(v.value)};if(v?.action==='external'){await store.fallback();return {opened:true};}throw Error('商城操作无效');});
 handler('hub:update',async v=>{
  await restored;try{
  if(v?.action==='status')return {...update,current:version()};
  if(v?.action==='manual'){await shell.openExternal(policy.manualUrl);return {opened:true};}
  if(v?.action==='cancel'){job?.abort();return update;}
  if(v?.action==='check'){
   if(job||confirming)return update;const c=new AbortController();job=c;set({phase:'checking'});
   try{const r=await core.check(app.getVersion(),{signal:AbortSignal.any([c.signal,AbortSignal.timeout(20000)])});return set({phase:r.available?'available':'current',manifest:r.manifest,source:r.source});}
   catch(e){return set({phase:c.signal.aborted?'cancelled':'failed',message:c.signal.aborted?'已取消检查':e.message});}finally{if(job===c)job=null;}
  }
  if(v?.action==='download'){
   if(job||confirming||!(update.phase==='available'||update.retryable===true&&['failed','cancelled'].includes(update.phase))||!update.manifest)return update;
   confirming=true;const manifest=update.manifest;
   let confirm;try{confirm=await dialog.showMessageBox(owner(),{type:'question',title:'下载官方更新',message:'下载 KOKORA '+manifest.version+'？',detail:'大小 '+(manifest.installerSize/1024**2).toFixed(2)+' MiB。下载完成并校验后，还需要确认安装。',buttons:['下载','取消'],defaultId:1,cancelId:1});}finally{confirming=false;}if(confirm.response!==0)return update;
   if(job||update.manifest!==manifest||!(update.phase==='available'||update.retryable===true&&['failed','cancelled'].includes(update.phase)))return update;
   const c=new AbortController();job=c;set({phase:'downloading',manifest,received:0,total:manifest.installerSize});let stage='官方来源核验';
   try{await core.authenticateManifest(manifest,{signal:AbortSignal.any([c.signal,AbortSignal.timeout(20000)])});if(savedCandidate&&core.payload(savedCandidate.manifest)===core.payload(manifest)&&ownedFile(savedCandidate.file)){try{await core.verifyInstaller(savedCandidate.file,manifest);return set({phase:'ready',manifest,file:savedCandidate.file,message:'已重新核对官方来源及完整文件，无需重复下载。'});}catch{savedCandidate=null;}}stage='安装包下载';const file=await core.download(manifest,path.join(app.getPath('userData'),'updates'),{signal:AbortSignal.any([c.signal,AbortSignal.timeout(60*60*1000)]),onProgress:(received,total)=>set({phase:'downloading',manifest,received,total})});return set({phase:'ready',manifest,file});}
   catch(e){return set({...updateDownloadError(e,stage,c.signal.aborted),manifest,retryable:true});}finally{if(job===c)job=null;}
  }
  if(v?.action==='install'){
   if(update.phase!=='ready'||pendingInstall||confirming||job)return update;
   if(!app.isPackaged)return set({...update,phase:'failed',message:'开发环境不执行安装，请使用官方安装版验证升级'});
   confirming=true;try{const candidate=update;await core.authenticateManifest(candidate.manifest,{signal:AbortSignal.timeout(20000)});await core.verifyInstaller(candidate.file,candidate.manifest);
   const r=await dialog.showMessageBox(owner(),{type:'question',title:'关闭并安装更新',message:'正常退出 KOKORA，然后启动官方安装程序？',detail:'活动AI任务会阻止退出。设置、API配置、聊天与工程保持原位置。',buttons:['退出并安装','取消'],defaultId:1,cancelId:1});if(r.response!==0)return update;
   pendingInstall=candidate;set({...candidate,phase:'installing'});const ok=await exit();if(!ok){pendingInstall=null;return set({...candidate,phase:'ready',message:'退出尚未完成；未启动安装。请先完成当前任务。'});}return {phase:'installing'};}finally{confirming=false;}
  }
  throw Error('更新操作无效');
  }finally{await flush();}
 });
 return {store,version,async beforeQuit(){
  job?.abort();store.close();await restored;await flush();if(!pendingInstall)return;
  const {file,manifest}=pendingInstall;await core.verifyInstaller(file,manifest);
  const dir=path.dirname(file);for(const n of ['update-handoff.cjs','update-core.cjs','update-policy.json'])await fs.promises.copyFile(path.join(__dirname,n),path.join(dir,n));
  // The one-shot runner lives outside the install tree so it cannot hold an
  // installed Node binary open while NSIS replaces that version.
  const pins=JSON.parse(await fs.promises.readFile(path.join(home(),'runtime-lock.json'),'utf8'));
  const nodeHash=pins.files['runtime/node/node.exe'],node=path.join(dir,'update-runner-'+nodeHash+'.exe');
  if(!fs.existsSync(node)){const temp=node+'.'+crypto.randomUUID()+'.part';await fs.promises.copyFile(path.join(home(),'runtime/node/node.exe'),temp);if(await core.hashFile(temp)!==nodeHash){await fs.promises.unlink(temp);throw Error('升级交接运行时校验失败');}await fs.promises.rename(temp,node);}
  const runnerStat=await fs.promises.lstat(node);if(!runnerStat.isFile()||runnerStat.isSymbolicLink()||await core.hashFile(node)!==nodeHash)throw Error('升级交接运行时校验失败');
  const ticket=path.join(dir,'handoff-'+crypto.randomUUID()+'.json');await fs.promises.writeFile(ticket,JSON.stringify({schema:1,parentPid:process.pid,file,manifest,notifyPython:path.join(home(),'runtime/python/python.exe')}),{flag:'wx'});
  await new Promise((resolve,reject)=>{const p=spawn(node,[path.join(dir,'update-handoff.cjs'),ticket],{cwd:dir,detached:true,stdio:'ignore',windowsHide:true,shell:false,env:{SystemRoot:process.env.SystemRoot,TEMP:app.getPath('temp')}});p.once('error',reject);p.once('spawn',()=>{p.unref();resolve();});});
 }};
}
module.exports={installFeatures,updateDownloadError};



