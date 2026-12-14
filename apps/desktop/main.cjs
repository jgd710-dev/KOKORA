'use strict';
const {app,BrowserWindow,Menu,dialog,shell,ipcMain,nativeTheme}=require('electron');
const {performance}=require('node:perf_hooks');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),net=require('node:net');
const {spawn,execFile}=require('node:child_process');const {promisify}=require('node:util');
const {workspaceAllowed,localNavigation,externalNavigation}=require('./policy.cjs');
const {createExitController,nativeBusy,taskScopes}=require('./lifecycle.cjs');
const run=promisify(execFile);
const godotLinks=new Set(['https://godotengine.org/download/windows/','https://godotengine.org/download/archive/4.7.2-stable/']);
const own=crypto.randomUUID();let hubServiceReady=false;let window,preferences,closing=false,starting=false,env,home,settingsFile,ledger,startupPromise,processAPI;
// Private NSIS candidates must remain isolated when launched without a QA CMD.
const buildIdentity=require('./build-info.json');
const privateIdentity=typeof buildIdentity.privateTestIdentity==='string'&&/^[a-z0-9.-]{3,64}$/.test(buildIdentity.privateTestIdentity)&&/^com\.kokora\.[a-z0-9.-]+$/.test(buildIdentity.privateAppId||'')?buildIdentity.privateTestIdentity:null;
if(privateIdentity){
 if(typeof buildIdentity.privateProfile==='string'&&path.isAbsolute(buildIdentity.privateProfile)){
  if(!process.env.KOKORA_DESKTOP_TEST_PROFILE)process.env.KOKORA_DESKTOP_TEST_PROFILE=buildIdentity.privateProfile;
  const authRoot=path.join(process.env.KOKORA_DESKTOP_TEST_PROFILE,'native-auth');
  process.env.KOKORA_PREVIEW_NATIVE_AUTH_STORAGE=authRoot;process.env.XDG_DATA_HOME=authRoot;
 }
 if(!process.env.KOKORA_DESKTOP_TEST_PROFILE)app.setPath('userData',path.join(app.getPath('appData'),'KOKORA',privateIdentity));
 if(!process.env.KOKORA_DESKTOP_TEST_PORT_OFFSET)process.env.KOKORA_DESKTOP_TEST_PORT_OFFSET=String(buildIdentity.privatePortOffset);
}
const portOffset=Number(process.env.KOKORA_DESKTOP_TEST_PORT_OFFSET||1200),uiPort=19300+portOffset,apiPort=19351+portOffset,uiOrigin='http://127.0.0.1:'+uiPort,apiOrigin='http://127.0.0.1:'+apiPort;
if(process.env.KOKORA_DESKTOP_TEST_PROFILE)app.setPath('userData',process.env.KOKORA_DESKTOP_TEST_PROFILE);if(!app.isPackaged)app.setName('KOKORA Preview R3');if(!app.requestSingleInstanceLock()){app.quit();}else{
if(process.env.KOKORA_DESKTOP_TEST_CDP)app.commandLine.appendSwitch('remote-debugging-port',process.env.KOKORA_DESKTOP_TEST_CDP);
app.setAppUserModelId(privateIdentity?buildIdentity.privateAppId:'com.kokora.hub');
app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.show();window.focus();}preferences?.focus();});
app.on('before-quit',e=>{if(!closing){e.preventDefault();void exit();}});
app.on('window-all-closed',()=>{if(!closing)void exit();});
// Closing the Hub window with unsaved scene edits asks first (R6).
app.on('browser-window-created',(_e,w)=>w.on('close',ev=>{if(closing||w!==window)return;if(!require(path.join(home,'apps/desktop/live-preview/edit-guard.cjs')).confirmDiscardEdits({dialog:require('electron').dialog,win:w,dirty:livePreview?.dirtyCount?.()||0}))ev.preventDefault();}));
app.whenReady().then(async()=>{
 nativeTheme.themeSource='dark';
 if(process.env.KOKORA_DESKTOP_TEST_PROFILE)app.setPath('userData',process.env.KOKORA_DESKTOP_TEST_PROFILE);
 home=app.isPackaged?path.join(process.resourcesPath,'application'):path.resolve(__dirname,'../..');

 processAPI=app.isPackaged?require(path.join(home,'packages/hub/delivery/windows-process.cjs')):require('./dev-process.cjs');processAPI.setController?.(own);
 fs.mkdirSync(app.getPath('userData'),{recursive:true});settingsFile=path.join(app.getPath('userData'),'desktop.json');
 Menu.setApplicationMenu(Menu.buildFromTemplate([{label:'KOKORA',submenu:[{label:'桌面设置',accelerator:'CommandOrControl+,',click:()=>openPreferences()},{label:'退出',accelerator:'Alt+F4',click:()=>void exit()}]},{label:'查看',submenu:[{role:'togglefullscreen'},{role:'zoomIn'},{role:'zoomOut'},{role:'resetZoom'}]}]));
 performanceWatch=require(path.join(home,'apps/desktop/performance.cjs')).start({app,ipcMain,allow:localSender,workspace:app.getPath('userData')});
 installIPC();const config=readSettings();if(!fs.existsSync(settingsFile))openPreferences();else await start(config);
}).catch(error=>showFailure(error));
}
const trayPrefsFile=()=>path.join(app.getPath('userData'),'tray-prefs.json');
const userPrefs={get:k=>{try{return JSON.parse(fs.readFileSync(trayPrefsFile(),'utf8'))[k];}catch{return undefined;}},set:(k,v)=>{let cur={};try{cur=JSON.parse(fs.readFileSync(trayPrefsFile(),'utf8'));}catch{}cur[k]=v;const tmp=trayPrefsFile()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(cur));fs.renameSync(tmp,trayPrefsFile());}};
function readSettings(){let config;try{config=JSON.parse(fs.readFileSync(settingsFile,'utf8'));}catch{config={workspace:path.join(app.getPath('documents'),'KOKORA Workspace'),godot:''};}return require('./bundled-godot.cjs').withBundledGodot(config,home);}
function allowedSender(event){return !!preferences&&event.sender===preferences.webContents&&event.senderFrame?.url===new URL('file:///'+path.join(__dirname,'settings.html').replaceAll('\\','/')).href;}
let hubPickerOpen=false,desktopFeatures,livePreview,plannerWindows,performanceWatch,exitWindowDisabled=false;const livePreviewToken=crypto.randomBytes(32).toString('hex');
function localSender(e){return !!window&&e.sender===window.webContents&&e.senderFrame===e.sender.mainFrame&&localNavigation(e.senderFrame.url,[uiPort,apiPort]);}
function installIPC(){
 livePreview=require(path.join(home,'apps/desktop/live-preview/controller.cjs')).install({userPrefs,workspace:()=>readSettings().workspace,electron:require('electron'),owner:()=>window,allow:localSender,onState:v=>plannerWindows?.tourState(v),sceneApi:async(op,body)=>{const r=await fetch(apiOrigin+'/hub/scene-edit/'+op,{method:'POST',headers:{'content-type':'application/json',Origin:uiOrigin,'x-kokora-live-token':livePreviewToken},body:JSON.stringify(body),signal:AbortSignal.timeout(45000)});return r.json();},authorize:async (body,{signal}={})=>{const r=await fetch(apiOrigin+'/hub/live-preview/authorize',{method:'POST',headers:{'content-type':'application/json',Origin:uiOrigin,'x-kokora-live-token':livePreviewToken},body:JSON.stringify(body),signal});const value=await r.json();if(!r.ok)throw Error(value.message||value.error||'预览授权失败');return value;}});
 desktopFeatures=require('./desktop-features.cjs').installFeatures({electron:require('electron'),owner:()=>window,allow:localSender,exit:()=>exit(),home:()=>home});
 // Independent AI planner window (one per project). Its native handle also tells the preview bridge that the app is still in front.
 plannerWindows=require('./planner-window.cjs').install({electron:require('electron'),mainWindow:()=>window,uiOrigin,preload:path.join(__dirname,'planner-preload.cjs'),stateFile:path.join(app.getPath('userData'),'planner-windows.json'),onHandles:handles=>livePreview?.setAuxWindows(handles),capture:()=>livePreview?livePreview.capture():{ok:false,code:'TOUR_NOT_CONNECTED'}});
 ipcMain.handle('hub:desktop-settings',e=>{
  if(BrowserWindow.fromWebContents(e.sender)!==window||e.senderFrame!==e.sender.mainFrame||!localNavigation(e.senderFrame.url,[uiPort,apiPort]))throw Error('无效设置来源');
  openPreferences();return {opened:true};
 });

 ipcMain.handle('hub:pick',async(e,kind)=>{
  const owner=BrowserWindow.fromWebContents(e.sender);
  if(owner!==window||e.senderFrame!==e.sender.mainFrame||!localNavigation(e.senderFrame.url,[uiPort,apiPort])||!['folder','godot'].includes(kind))throw Error('无效选择来源');
  if(hubPickerOpen)throw Error('目录选择窗口已打开');hubPickerOpen=true;
  try{if(owner.isMinimized())owner.restore();owner.show();owner.focus();
   const r=await dialog.showOpenDialog(owner,kind==='folder'?{title:'选择文件夹',properties:['openDirectory','createDirectory']}:{title:'选择 Godot 程序',properties:['openFile'],filters:[{name:'Godot',extensions:['exe']}]});
   return {path:r.canceled?null:r.filePaths[0]};
  }finally{hubPickerOpen=false;if(!owner.isDestroyed())owner.focus();}
 });
 ipcMain.handle('desktop:external',async(e,url)=>{if(!allowedSender(e)||!godotLinks.has(url))throw Error('无效帮助链接');await shell.openExternal(url);return {opened:true};});
 ipcMain.handle('desktop:read',e=>{if(!allowedSender(e))throw Error('无效设置来源');return readSettings();});
 ipcMain.handle('desktop:folder',async e=>{if(!allowedSender(e))throw Error('无效设置来源');const r=await dialog.showOpenDialog(preferences,{title:'选择 KOKORA 工作空间',properties:['openDirectory','createDirectory']});return r.canceled?null:r.filePaths[0];});
 ipcMain.handle('desktop:engine',async e=>{if(!allowedSender(e))throw Error('无效设置来源');const r=await dialog.showOpenDialog(preferences,{title:'选择 Godot 4.7.2',properties:['openFile'],filters:[{name:'Godot',extensions:['exe']}]});return r.canceled?null:r.filePaths[0];});
 ipcMain.handle('desktop:save',async(e,value)=>{
  if(!allowedSender(e))throw Error('无效设置来源');
  if(typeof value?.workspace!=='string'||!workspaceAllowed(value.workspace,path.dirname(app.getPath('exe'))))throw Error('工作空间必须与程序安装文件夹分开，且不能是磁盘根目录。');
  fs.mkdirSync(value.workspace,{recursive:true});const workspace=fs.realpathSync(value.workspace);if(workspace.toLowerCase()!==path.resolve(value.workspace).toLowerCase())throw Error('请选择真实目录，不使用越界目录链接。');
  const probe=path.join(workspace,'.kokora-'+own);fs.writeFileSync(probe,'',{flag:'wx'});fs.unlinkSync(probe);
  if(value.godot){if(!path.isAbsolute(value.godot)||!fs.existsSync(value.godot)||path.extname(value.godot).toLowerCase()!=='.exe')throw Error('请选择真实 Godot 程序。');const r=await run(value.godot,['--version'],{windowsHide:true,timeout:10000});if(!r.stdout.startsWith('4.7.2.'))throw Error('当前 V1 需要 Godot 4.7.2；现有配置未改变。');}
  const config={workspace,godot:value.godot||'',schema:1};const temp=settingsFile+'.tmp';fs.writeFileSync(temp,JSON.stringify(config,null,2));fs.renameSync(temp,settingsFile);
  if(env){return {message:'桌面配置已保存。请在当前任务结束后正常关闭并重开 KOKORA，工作空间和引擎配置将生效。'};}
  const pending=start(config);preferences.close();await pending;return {message:'设置已保存。'};
 });
}
function openPreferences(){if(preferences){preferences.show();preferences.focus();return;}preferences=new BrowserWindow({width:720,height:650,minWidth:620,minHeight:600,title:'KOKORA · 桌面设置',icon:path.join(__dirname,'assets/kokora.ico'),backgroundColor:'#0f141c',webPreferences:{preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true}});preferences.setMenuBarVisibility(false);preferences.on('closed',()=>{preferences=null;if(!window&&!starting)void exit();});preferences.webContents.setWindowOpenHandler(({url})=>{if(godotLinks.has(url))void shell.openExternal(url);return {action:'deny'};});preferences.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith('file:')){e.preventDefault();if(godotLinks.has(url))void shell.openExternal(url);}});preferences.loadFile(path.join(__dirname,'settings.html'));}
async function portFree(port){return new Promise((resolve,reject)=>{const server=net.createServer();server.once('error',()=>reject(Error('端口 '+port+' 已被占用。请确认并正常关闭原 KOKORA 本地服务；本程序不会停止未知进程。')));server.listen(port,'127.0.0.1',()=>server.close(resolve));});}
function loading(message){if(!window){window=new BrowserWindow({width:1440,height:950,minWidth:1100,minHeight:720,title:'KOKORA',icon:path.join(__dirname,'assets/kokora.ico'),backgroundColor:'#0f141c',webPreferences:{preload:path.join(__dirname,'hub-preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true}});performanceWatch?.attach(window);window.on('close',e=>{if(!closing){e.preventDefault();void exit();}});window.on('closed',()=>{desktopFeatures?.store.close();window=null;});window.webContents.on('did-start-navigation',(_e,_url,inPlace,isMainFrame)=>{if(isMainFrame&&!inPlace)void livePreview?.stop();});window.webContents.setWindowOpenHandler(({url})=>{if(externalNavigation(url))void shell.openExternal(url);return {action:'deny'};});window.webContents.on('will-navigate',(e,url)=>{if(!localNavigation(url,[19300,19351,uiPort,apiPort])){e.preventDefault();if(externalNavigation(url))void shell.openExternal(url);}});window.webContents.session.webRequest.onBeforeRequest({urls:['http://127.0.0.1:19300/*','http://127.0.0.1:19351/*']},(details,callback)=>{if(!portOffset)return callback({});const u=new URL(details.url);u.port=String(Number(u.port)+portOffset);callback({redirectURL:u.href});});window.webContents.session.setPermissionRequestHandler((_w,p,callback)=>callback(p==='clipboard-sanitized-write'));}
 const html='<meta charset="utf-8"><title>KOKORA</title><body style="background:#0f141c;color:#e5cca5;font:16px Segoe UI;padding:70px"><h1>KOKORA</h1><p>'+message.replace(/[<>]/g,'')+'</p></body>';window.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));window.show();}
function start(config){if(starting)return startupPromise;config=require('./bundled-godot.cjs').withBundledGodot(config,home);starting=true;startupPromise=startServices(config).finally(()=>{starting=false;});return startupPromise;}
async function startServices(config){
 const startupAt=Date.now();loading('正在准备工作空间与本地服务…');
 try{
  await processAPI.inspect(process.pid);
  await recoverResiduals(config);await portFree(uiPort);await portFree(apiPort);
  const data=path.join(config.workspace,'work/desktop');fs.mkdirSync(data,{recursive:true});ledger=path.join(data,'processes-'+own+'.jsonl');fs.writeFileSync(ledger,'',{flag:'wx'});trace('startup-stage',{phase:'ownership-and-ports',elapsedMs:Date.now()-startupAt});
  const runtime=path.join(data,'runtime.local.json'),godot=path.join(data,'godot.local.json');
  const node=fs.realpathSync(path.join(home,'runtime/node/node.exe')),agentRoot=fs.realpathSync(path.join(home,'apps/web/canvas-agent')),opencode=fs.realpathSync(path.join(home,'runtime/opencode/opencode.exe'));
  for(const f of [node,opencode,path.join(agentRoot,'dist/index.js'),path.join(home,'apps/web/prebuilt/index.html'),path.join(home,'runtime/python/python.exe'),path.join(home,'runtime/git/cmd/git.exe')])if(!fs.existsSync(f))throw Error('安装文件不完整，缺少 '+path.basename(f)+'。请重新运行 KOKORA 安装程序；原工作空间保留。');
  const pins=JSON.parse(fs.readFileSync(path.join(home,'runtime-lock.json'),'utf8')),files=Object.entries(pins.files);
  // Keep every pinned SHA-256 check, but let the loading window paint/respond
  // during disk reads. Bound concurrency and buffers; no trust-by-mtime cache.
  for(let i=0;i<files.length;i+=3)await Promise.all(files.slice(i,i+3).map(async([f,expected])=>{
   const hash=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(path.join(home,f)))hash.update(chunk);
   if(hash.digest('hex')!==expected)throw Error('安装文件校验未通过，工作空间未修改。');
  }));
  const previousRuntime=fs.existsSync(runtime)?JSON.parse(fs.readFileSync(runtime,'utf8')):{};
  await require('./plugin-sdk.cjs').seedPluginSdk(home);
  fs.writeFileSync(runtime,JSON.stringify({...previousRuntime,node,opencode,agentRoot,frontendRoot:path.join(home,'apps/web/prebuilt'),defaultProjectsRoot:previousRuntime.defaultProjectsRoot||path.join(config.workspace,'projects')},null,2));
  fs.writeFileSync(godot,JSON.stringify({executable:config.godot,consoleExecutable:config.godot?.replace('_win64.exe','_win64_console.exe'),expectedVersion:'4.7.2'},null,2));
  env={...process.env,KOKORA_LIVE_PREVIEW_TOKEN:livePreviewToken,KOKORA_WORKSPACE_ROOT:config.workspace,KOKORA_RUNTIME_CONFIG:runtime,KOKORA_GODOT_CONFIG:godot,KOKORA_GODOT_EXECUTABLE:config.godot||'NOT_CONFIGURED',KOKORA_DESKTOP_OWNER:own,KOKORA_DESKTOP_PORT_OFFSET:String(portOffset),KOKORA_DESKTOP_PROCESS_LEDGER:ledger,PATH:[path.join(home,'runtime/git/cmd'),path.join(home,'runtime/git/usr/bin'),path.join(home,'runtime/python'),path.join(home,'runtime/node'),process.env.PATH].join(path.delimiter),PYTHONNOUSERSITE:'1',PYTHONDONTWRITEBYTECODE:'1'};
  const recoveredLocks=await run(path.join(home,'runtime/python/python.exe'),['-X','utf8',path.join(home,'packages/settings/recover-locks.py'),config.workspace],{cwd:home,windowsHide:true,timeout:10000,maxBuffer:8192,env:{...process.env,PYTHONNOUSERSITE:'1',PYTHONDONTWRITEBYTECODE:'1'}});trace('startup-lock-recovery',JSON.parse(recoveredLocks.stdout));
  trace('startup-stage',{phase:'runtime-integrity',elapsedMs:Date.now()-startupAt});const script=path.join(home,'apps/desktop/boot.mjs');const out=fs.openSync(path.join(data,'startup-'+own+'.log'),'a');
  const child=spawn(node,[script],{cwd:config.workspace,env,windowsHide:true,stdio:['ignore',out,out]});fs.closeSync(out);
  await childIdentity(child.pid,node,script);
  let exited=false;child.once('exit',code=>{if(code!==0)exited=true;});child.once('error',()=>exited=true);
  const end=Date.now()+30000;let ready=false;while(Date.now()<end){if(exited)throw Error('本地服务未能启动，请查看工作空间 work/desktop 中的本次启动日志。');try{const r=await fetch(apiOrigin+'/health',{signal:AbortSignal.timeout(1500)});const h=await r.json();const ui=await fetch(uiOrigin+'/desktop-health',{signal:AbortSignal.timeout(1500)}).then(r=>r.json());if(h.desktopOwner===own&&ui.owner===own){ready=true;break;}}catch{}await new Promise(r=>setTimeout(r,350));}
  if(!ready)throw Error('本地服务在30秒内未就绪。请查看本次启动日志并正常退出后重开；没有自动重试，没有修改游戏文件。');
  hubServiceReady=true;trace('startup-stage',{phase:'local-service-ready',elapsedMs:Date.now()-startupAt});await window.loadURL(apiOrigin+'/hub/open');trace('startup-stage',{phase:'ui-loaded',elapsedMs:Date.now()-startupAt});window.setTitle('KOKORA');window.show();window.focus();
 }catch(error){try{await cleanup();}catch(cleanupError){trace('startup-cleanup-failed',{message:cleanupError.message});}showFailure(error);}
}
async function childIdentity(pid,exe,token){const p=await processAPI.inspect(pid);if(!p||fs.realpathSync(p.exe).toLowerCase()!==fs.realpathSync(exe).toLowerCase()||!p.commandLine.includes(token))throw Error('无法确认新进程归属，已停止启动。');fs.appendFileSync(ledger,JSON.stringify({owner:own,pid,exe:p.exe,startedAt:p.startedAt,token})+'\n');}
function trace(event,data={}){if(ledger)fs.appendFileSync(ledger+'.lifecycle.log',JSON.stringify({time:new Date().toISOString(),owner:own,event,...data})+'\n');}
async function instances(directory){return processAPI.instances(directory,process.pid);}
async function taskState(records,workspace){
 const file=path.join(workspace,'work/foundation-r4/projects.json'),projects=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):[];const busy=[];
 for(const record of records.filter(r=>r.token.startsWith('--port '))){
  const port=record.token.split(' ')[1];
  const directories=taskScopes(record,workspace,projects);trace('task-status-scope',{pid:record.pid,scopes:directories.length});
  for(const directory of directories){
   const url='http://127.0.0.1:'+port+'/session/status'+(directory?'?directory='+encodeURIComponent(directory):'');
   const response=await fetch(url,{signal:AbortSignal.timeout(5000)});if(!response.ok)throw Error('当前任务状态暂不可确认，请保留窗口并稍后再退出。');
   if(nativeBusy(await response.json()))busy.push(record);
  }
 }
 return busy;
}
async function activeTasks(){if(!env||!ledger)return [];const current=(await instances(path.dirname(ledger))).find(i=>i.owner===own);return taskState(current?.records||[],env.KOKORA_WORKSPACE_ROOT);}
async function stopInstance(instance,workspace){
 if(instance.controllerAlive)throw Error('发现仍在运行的 KOKORA 实例，请先正常退出原窗口。');
 if((await taskState(instance.records,workspace)).length)throw Error('发现仍在执行的 AI 任务，后台服务和游戏文件已保留。');
 const append=record=>fs.appendFileSync(instance.ledger,JSON.stringify(record)+'\n');
 const recorded=new Set(fs.readFileSync(instance.ledger,'utf8').trim().split('\n').filter(Boolean).map(s=>JSON.parse(s)).map(r=>r.pid+':'+r.startedAt));
 for(const r of instance.records)if(!recorded.has(r.pid+':'+r.startedAt))append(r);
 const records=instance.records.slice().reverse(),errors=[];
 const stop=async r=>{try{
  if(r.token.startsWith('--port ')&&(await taskState([r],workspace)).length)throw Error('AI 仍在执行，原生进程已保留。');
  await processAPI.stopOwned(r);
 }catch(error){errors.push(r.pid+': '+error.message);}};
 for(let i=0;i<records.length;i+=8){await Promise.all(records.slice(i,i+8).map(stop));if(errors.length)break;}
 const remaining=(await instances(path.dirname(instance.ledger))).find(i=>i.owner===instance.owner);
 fs.appendFileSync(instance.ledger+'.lifecycle.log',JSON.stringify({time:new Date().toISOString(),owner:instance.owner,event:'drain-check',remaining:remaining?.records.map(r=>r.pid)||[],errors})+'\n');
 if(remaining?.records.length||errors.length)throw Error('后台清理未完成，窗口已保留。请稍后重试退出；详情保留在工作空间退出日志。');
}
async function recoverResiduals(config){
 const directory=path.join(config.workspace,'work/desktop');if(!fs.existsSync(directory))return;
 for(const instance of await instances(directory)){
  if(instance.owner===own||instance.controllerAlive)continue;
  await stopInstance(instance,config.workspace);
 }
}
async function cleanup(){
 if(!ledger||!home)return;
 trace('drain-start');const current=(await instances(path.dirname(ledger))).find(i=>i.owner===own);
 if(current)await stopInstance(current,env.KOKORA_WORKSPACE_ROOT);
 await portFree(uiPort);await portFree(apiPort);trace('ports-released',{ports:[uiPort,apiPort]});
}
const exitController=createExitController({
 waitForStartup:async()=>{if(starting)await startupPromise;},activeTasks,
 drain:async()=>{
  // Stop cross-process native children before disabling the owner HWND.
  // Never await a Renderer paint/timer to make shutdown progress.
  const step=async(name,fn)=>{trace('exit-drain-step',{name,boundary:'start'});const at=performance.now();try{return await fn();}finally{trace('exit-drain-step',{name,boundary:'end',ms:performance.now()-at});}};
  if(window&&!window.isDestroyed())window.setTitle('KOKORA · 正在安全退出…');
  await step('planner-windows-close',()=>plannerWindows?.closeAll());
  await step('native-preview-stop',()=>livePreview?.stop());
  await step('capture-jobs-stop',async()=>{if(!hubServiceReady)return;const response=await fetch(apiOrigin+'/hub/scene/drain',{method:'POST',headers:{Origin:uiOrigin,'x-kokora-live-token':livePreviewToken},signal:AbortSignal.timeout(10000)});if(!response.ok)throw Error('截图任务未能安全停止，窗口已保留。');});
  await step('disable-owner-after-native-stop',()=>{if(window&&!window.isDestroyed()){window.setEnabled(false);exitWindowDisabled=true;}});
  await step('owned-services-stop',()=>cleanup());
  await step('desktop-features-stop',()=>desktopFeatures?.beforeQuit());
 },
 quit:()=>{closing=true;app.quit();},
 busy:async()=>{await dialog.showMessageBox(window,{type:'info',title:'AI 仍在执行',message:'当前工程仍有活动任务。请在原 Composer 中停止任务，或等待任务完成后退出。',buttons:['保留窗口'],noLink:true});},
 failed:async error=>{if(window&&!window.isDestroyed()){if(exitWindowDisabled)window.setEnabled(true);exitWindowDisabled=false;window.setTitle('KOKORA');}trace('exit-failed',{message:error.message});const result=await dialog.showMessageBox(window||preferences,{type:'error',title:'退出检查未完成',message:error.message,detail:'无法确认后台状态时不会结束进程。你可以返回工作台重试，或仅关闭窗口并保留后台；已有任务和文件不会因此撤销。',buttons:['返回工作台','关闭窗口，保留后台'],defaultId:0,cancelId:0,noLink:true});if(result.response===1){trace('exit-detached',{processesPreserved:true});closing=true;app.quit();}},
 state:phase=>trace('exit-state',{phase})
});
function exit(){return exitController.request();}

function showFailure(error){loading('启动未完成：'+error.message+'\n现有工程、素材和会话保留。可以通过 KOKORA 菜单打开桌面设置。');if(ledger)fs.appendFileSync(ledger+'.error.log',error.message+'\n');}


