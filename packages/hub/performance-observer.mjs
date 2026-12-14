const renders={};
export function countRender(name){renders[name]=(renders[name]||0)+1;}
// Isolated-development diagnostics only. Numeric summaries; no prompts, paths or credentials.
if(window.kokoraHubDesktop?.performance){
 let data={},raf,lastFrame,lastTick=performance.now(),closed=false;
 const reset=()=>{data={longTaskCount:0,longTaskMaxMs:0,longTaskTotalMs:0,timerDelayMaxMs:0,rafCount:0,rafGapMaxMs:0,mutations:0};};reset();
 const tasks=new PerformanceObserver(list=>{for(const entry of list.getEntries()){data.longTaskCount++;data.longTaskMaxMs=Math.max(data.longTaskMaxMs,entry.duration);data.longTaskTotalMs+=entry.duration;}});try{tasks.observe({type:'longtask',buffered:true});}catch{}
 const mutations=new MutationObserver(rows=>{data.mutations+=rows.length;});mutations.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style']});
 const frame=now=>{if(closed)return;if(!document.hidden){data.rafCount++;if(lastFrame)data.rafGapMaxMs=Math.max(data.rafGapMaxMs,now-lastFrame);}lastFrame=now;raf=requestAnimationFrame(frame);};raf=requestAnimationFrame(frame);
 const tick=setInterval(()=>{const now=performance.now();data.timerDelayMaxMs=Math.max(data.timerDelayMaxMs,Math.max(0,now-lastTick-1000));lastTick=now;},1000);
 const report=setInterval(()=>{window.kokoraHubDesktop.performance({...data,rendersHub:renders.Hub||0,rendersViewer:renders.Viewer||0,rendersLive:renders.Live||0,rendersTarget:renders.Target||0,visible:!document.hidden,domNodes:document.getElementsByTagName('*').length,heapBytes:performance.memory?.usedJSHeapSize||0});reset();for(const k in renders)delete renders[k];},5000);
 document.addEventListener('visibilitychange',()=>{lastFrame=0;lastTick=performance.now();});
 addEventListener('pagehide',()=>{closed=true;cancelAnimationFrame(raf);clearInterval(tick);clearInterval(report);tasks.disconnect();mutations.disconnect();},{once:true});
}
