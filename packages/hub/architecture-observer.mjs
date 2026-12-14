// Private Architecture R0/R1 build: numeric timing and UUIDs only, no input text.
if(window.kokoraHubDesktop&&!window.__kokoraArchitectureObserver){
 window.__kokoraArchitectureObserver=true;let lastClick;
 const report=(stage,id,at,durationMs=0)=>window.kokoraHubDesktop.livePreview({action:'trace',stage,traceId:id,rendererMonoMs:at,rendererTimeOrigin:performance.timeOrigin,durationMs,visible:!document.hidden}).catch(()=>{});
 document.addEventListener('click',e=>{if(!e.target.closest('button'))return;const at=performance.now(),id=crypto.randomUUID(),visible=!document.hidden;lastClick={id,at};void report('ui-click',id,at);requestAnimationFrame(()=>requestAnimationFrame(()=>{if(visible&&!document.hidden)void report('ui-feedback',id,at,performance.now()-at)}))},true);
 const original=window.fetch;window.fetch=function(input,options={}){let u;try{u=new URL(typeof input==='string'?input:input.url,location.href)}catch{return original.call(this,input,options)}if(!['http:','https:'].includes(u.protocol)||u.hostname!=='127.0.0.1'||!u.pathname.includes('/hub/')&&!u.pathname.includes('/packages/'))return original.call(this,input,options);const headers=new Headers(options.headers||{});if(!headers.has('x-kokora-trace'))headers.set('x-kokora-trace',lastClick&&performance.now()-lastClick.at<1000?lastClick.id:crypto.randomUUID());return original.call(this,input,{...options,headers})};
}
