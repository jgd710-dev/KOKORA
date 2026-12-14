'use strict';
// AI planner window: one independent top-level BrowserWindow per project, plus the only cross-window path from it to the execution input box.
//   planner renderer --invoke planner:fill--> main --send planner:fill-request--> main window renderer --planner:fill-receipt--> main
//   --> resolves the invoke with the receipt. The planner window only changes a step to "filled" after an ok receipt.
// Nothing here sends a task: the text only lands in the native input box; sending stays with the user.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const OPACITY_MIN=0.7,OPACITY_MAX=1,DEFAULT_BOUNDS={width:460,height:720},MIN_SIZE={width:360,height:480},RECEIPT_TIMEOUT_MS=5000;
const idPattern=/^[A-Za-z0-9._-]{1,128}$/;
const clampOpacity=v=>Number.isFinite(Number(v))?Math.min(OPACITY_MAX,Math.max(OPACITY_MIN,Number(v))):OPACITY_MAX;

function install({electron,mainWindow,uiOrigin,preload,stateFile,onHandles=()=>{},capture=async()=>({ok:false,code:'TOUR_NOT_CONNECTED'}),localUrl=value=>String(value).startsWith(uiOrigin+'/hub/'),timeoutMs=RECEIPT_TIMEOUT_MS}){
 const {BrowserWindow,ipcMain,screen}=electron,windows=new Map(),pending=new Map();
 let store={schema:1,projects:{}};
 try{const v=JSON.parse(fs.readFileSync(stateFile,'utf8'));if(v?.schema===1&&v.projects&&typeof v.projects==='object')store=v;}catch{}
 const persist=()=>{try{fs.mkdirSync(path.dirname(stateFile),{recursive:true});const tmp=stateFile+'.'+crypto.randomUUID()+'.tmp';fs.writeFileSync(tmp,JSON.stringify(store,null,1));fs.renameSync(tmp,stateFile);}catch{}};
 const saved=id=>store.projects[id]||{};
 // A remembered position is used only if it still lands on a display; otherwise the window opens at the default place.
 const visibleBounds=b=>{
  if(!b||![b.x,b.y,b.width,b.height].every(Number.isFinite)||b.width<MIN_SIZE.width||b.height<MIN_SIZE.height)return null;
  try{return screen.getAllDisplays().some(d=>{const a=d.workArea;return b.x<a.x+a.width-40&&b.x+b.width>a.x+40&&b.y<a.y+a.height-40&&b.y+b.height>a.y;})?b:null;}catch{return null;}
 };
 const handles=()=>[...windows.values()].filter(w=>!w.win.isDestroyed()).map(w=>{try{return w.win.getNativeWindowHandle().readBigUInt64LE().toString();}catch{return null;}}).filter(Boolean);
 const publish=()=>onHandles(handles());
 const remember=(id,win)=>{
  if(win.isDestroyed())return;
  const entry=windows.get(id);if(entry?.rememberTimer){clearTimeout(entry.rememberTimer);}
  const write=()=>{if(win.isDestroyed())return;if(!win.isMinimized()&&!win.isMaximized())store.projects[id]={...saved(id),bounds:win.getBounds()};persist();};
  if(entry)entry.rememberTimer=setTimeout(write,400);else write();
 };
 function open(projectId){
  if(!idPattern.test(String(projectId)))throw Error('PLANNER_WINDOW_INVALID_PROJECT');
  const existing=windows.get(projectId);
  if(existing&&!existing.win.isDestroyed()){if(existing.win.isMinimized())existing.win.restore();existing.win.show();existing.win.focus();return {opened:false,focused:true};}
  const s=saved(projectId),bounds=visibleBounds(s.bounds);
  const win=new BrowserWindow({...DEFAULT_BOUNDS,...(bounds||{}),minWidth:MIN_SIZE.width,minHeight:MIN_SIZE.height,title:'KOKORA · AI游戏策划师',backgroundColor:'#0f141c',show:false,autoHideMenuBar:true,webPreferences:{preload,nodeIntegration:false,contextIsolation:true,sandbox:true}});
  windows.set(projectId,{win,rememberTimer:null});
  win.setMenuBarVisibility?.(false);
  win.setOpacity(clampOpacity(s.opacity));
  if(s.alwaysOnTop===true)win.setAlwaysOnTop(true);
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',(e,url)=>{if(!localUrl(url))e.preventDefault();});
  for(const event of ['resize','move'])win.on(event,()=>remember(projectId,win));
  win.on('close',()=>{const entry=windows.get(projectId);if(entry?.rememberTimer)clearTimeout(entry.rememberTimer);if(!win.isMinimized()&&!win.isMaximized())store.projects[projectId]={...saved(projectId),bounds:win.getBounds()};persist();});
  win.on('closed',()=>{windows.delete(projectId);publish();});
  win.once('ready-to-show',()=>{win.show();win.focus();publish();});
  void win.loadURL(uiOrigin+'/hub/'+encodeURIComponent(projectId)+'?view=planner');
  publish();
  return {opened:true,focused:true};
 }
 // The sender must be the planner window that was opened for exactly this project, on its own planner page.
 const plannerSender=(e,projectId)=>{
  const entry=windows.get(projectId);
  if(!entry||entry.win.isDestroyed()||e.sender!==entry.win.webContents||e.senderFrame!==e.sender.mainFrame)return false;
  try{const u=new URL(e.senderFrame.url);return localUrl(e.senderFrame.url)&&u.searchParams.get('view')==='planner'&&decodeURIComponent(u.pathname.split('/')[2]||'')===projectId;}catch{return false;}
 };
 const projectOf=e=>{for(const [id,entry] of windows)if(!entry.win.isDestroyed()&&e.sender===entry.win.webContents)return id;return null;};

 ipcMain.handle('planner:open',(e,value)=>{
  const main=mainWindow();
  if(!main||main.isDestroyed()||e.sender!==main.webContents||e.senderFrame!==e.sender.mainFrame||!localUrl(e.senderFrame.url))throw Error('无效策划师窗口来源');
  return open(value?.projectId);
 });
 ipcMain.handle('planner:fill',async(e,value)=>{
  const projectId=projectOf(e);
  if(!projectId||!plannerSender(e,projectId)||value?.projectId!==projectId)throw Error('无效填入来源');
  const text=value?.text;
  if(typeof text!=='string'||!text.trim()||text.length>8000)return {ok:false,code:'FILL_TEXT_INVALID'};
  const mode=value?.mode==='replace'?'replace':'if-empty',main=mainWindow();
  if(!main||main.isDestroyed())return {ok:false,code:'MAIN_WINDOW_UNAVAILABLE'};
  const requestId=crypto.randomUUID();
  return new Promise(resolve=>{
   const timer=setTimeout(()=>{pending.delete(requestId);resolve({ok:false,code:'MAIN_WINDOW_NO_RECEIPT'});},timeoutMs);
   pending.set(requestId,{resolve,timer,projectId,main:main.webContents});
   try{main.webContents.send('planner:fill-request',{requestId,projectId,text,mode});}catch{clearTimeout(timer);pending.delete(requestId);resolve({ok:false,code:'MAIN_WINDOW_UNAVAILABLE'});}
  });
 });
 // Only the main window's renderer may answer, and only for a request that is still open.
 ipcMain.on('planner:fill-receipt',(e,value)=>{
  const request=pending.get(value?.requestId);
  if(!request||e.sender!==request.main||e.senderFrame!==e.sender.mainFrame)return;
  clearTimeout(request.timer);pending.delete(value.requestId);
  const r=value.receipt&&typeof value.receipt==='object'?value.receipt:{};
  request.resolve({ok:r.ok===true,code:typeof r.code==='string'?r.code.slice(0,60):undefined,length:Number.isFinite(r.length)?r.length:undefined,executing:r.executing===true,replaced:r.replaced===true});
 });
 let tour={connected:false,projectId:null};
 ipcMain.handle('planner:tour-get',e=>{if(!projectOf(e))throw Error('无效来源');return tour;});
 ipcMain.handle('planner:screenshot',async e=>{
  const projectId=projectOf(e);if(!projectId||!plannerSender(e,projectId))throw Error('无效截图来源');
  const r=await capture();return r?.ok?{ok:true,dataUrl:r.dataUrl,width:r.width,height:r.height}:{ok:false,code:r?.code||'SCREENSHOT_FAILED',message:r?.message};
 });
 ipcMain.handle('planner:window',(e,value)=>{
  const projectId=projectOf(e);if(!projectId||!plannerSender(e,projectId))throw Error('无效窗口设置来源');
  const entry=windows.get(projectId),s=saved(projectId);
  if(value&&typeof value==='object'){
   if(value.opacity!==undefined){s.opacity=clampOpacity(value.opacity);entry.win.setOpacity(s.opacity);}
   if(typeof value.alwaysOnTop==='boolean'){s.alwaysOnTop=value.alwaysOnTop;entry.win.setAlwaysOnTop(value.alwaysOnTop);}
   store.projects[projectId]={...s};persist();
  }
  return {opacity:clampOpacity(s.opacity),alwaysOnTop:s.alwaysOnTop===true,min:OPACITY_MIN,max:OPACITY_MAX};
 });
 const tourState=v=>{tour={connected:v?.connected===true,projectId:typeof v?.projectId==='string'?v.projectId:null};for(const [,w] of windows)if(!w.win.isDestroyed())try{w.win.webContents.send('planner:tour-state',tour);}catch{}};
 return {open,tourState,windows:()=>new Map([...windows].map(([id,w])=>[id,w.win])),handles,closeAll:()=>{for(const [,w] of windows)if(!w.win.isDestroyed())w.win.close();}};
}
module.exports={install,clampOpacity,OPACITY_MIN,OPACITY_MAX};
