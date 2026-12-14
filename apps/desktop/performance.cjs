'use strict';
const fs=require('node:fs'),path=require('node:path'),{monitorEventLoopDelay,performance}=require('node:perf_hooks');
const architecture=require('../../packages/diagnostics/trace.cjs');let writer=null;const counters={};
function note(kind,data={}){writer?.({kind,...data});}
function count(name){counters[name]=(counters[name]||0)+1;}
function start({app,ipcMain,allow,workspace}){
 const stopArchitecture=architecture.monitor('electron-main');app.once('will-quit',()=>{stopArchitecture();void architecture.flush()});
 const file=path.join(workspace,'work/performance/observations.jsonl');fs.mkdirSync(path.dirname(file),{recursive:true});let queue=[],writing=false,disposed=false;
 const flush=async()=>{if(writing||!queue.length)return;writing=true;const rows=queue.splice(0);try{const stat=await fs.promises.stat(file).catch(()=>null);if(stat?.size>4*1024*1024){await fs.promises.rm(file+'.previous',{force:true});await fs.promises.rename(file,file+'.previous');}await fs.promises.appendFile(file,rows.join(''));}catch{}finally{writing=false;if(queue.length)void flush();}};
 writer=v=>{if(disposed||queue.length>=256)return;queue.push(JSON.stringify({at:new Date().toISOString(),pid:process.pid,...v})+'\n');void flush();};
 const hist=monitorEventLoopDelay({resolution:20});hist.enable();let previous=performance.eventLoopUtilization(),rendererBudget=0;
 const timer=setInterval(()=>{const elu=performance.eventLoopUtilization(previous);previous=performance.eventLoopUtilization();note('main-sample',{eventLoopMaxMs:hist.max/1e6,eventLoopP99Ms:hist.percentile(99)/1e6,utilization:elu.utilization,counters:{...counters},processes:app.getAppMetrics().map(p=>({pid:p.pid,type:p.type,cpu:p.cpu.percentCPUUsage,workingSetKiB:p.memory.workingSetSize}))});hist.reset();for(const key in counters)delete counters[key];rendererBudget=0;},5000);timer.unref();
 const listener=(e,value)=>{if(!allow(e)||++rendererBudget>3||!value||typeof value!=='object'||JSON.stringify(value).length>1800)return;const fields=['longTaskCount','longTaskMaxMs','longTaskTotalMs','timerDelayMaxMs','rafCount','rafGapMaxMs','mutations','domNodes','heapBytes','rendersHub','rendersViewer','rendersLive','rendersTarget','visible'];if(Object.keys(value).some(k=>!fields.includes(k))||Object.entries(value).some(([k,v])=>k==='visible'?typeof v!=='boolean':!Number.isFinite(v)||v<0))return;note('renderer-sample',value);};ipcMain.on('hub:performance',listener);
 const watched=new WeakSet();function attach(w){if(watched.has(w))return;watched.add(w);w.on('unresponsive',()=>note('window-unresponsive',{windowId:w.id}));w.on('responsive',()=>note('window-responsive',{windowId:w.id}));w.webContents.on('render-process-gone',(_e,d)=>note('renderer-gone',{reason:d.reason,exitCode:d.exitCode}));w.on('close',()=>note('window-close-request',{windowId:w.id}));w.on('closed',()=>note('window-closed',{windowId:w.id}));}
 app.once('will-quit',()=>{note('will-quit');clearInterval(timer);hist.disable();ipcMain.removeListener('hub:performance',listener);void flush();disposed=true;writer=null;});note('monitor-ready');return{attach};
}
module.exports={start,note,count};
