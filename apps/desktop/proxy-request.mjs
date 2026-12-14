import http from 'node:http';
// Existing same-origin proxy only. Failure recovery reads the existing receipt,
// never repeats an install or broadens the allowed external URL surface.
export function proxyRequest(req,res,{apiOrigin,uiOrigin,headers}){
 let settled=false,reply;
 const upstream=http.request(new URL(req.url.slice('/desktop-api'.length),apiOrigin),{method:req.method,headers},incoming=>{
  reply=incoming;res.writeHead(incoming.statusCode,incoming.headers);incoming.on('aborted',()=>{if(!res.destroyed)res.destroy();});incoming.on('error',()=>{if(!res.destroyed)res.destroy();});incoming.pipe(res);
 });
 const fail=async()=>{if(settled)return;settled=true;req.unpipe(upstream);
  // An upstream reset otherwise leaves the browser upload paused forever.
  // Discard the remaining body without retaining it or writing another ZIP.
  req.resume();if(req.aborted||res.destroyed||res.writableEnded)return;
  if(res.headersSent){res.destroy();return;}
  let failure={error:'HUB_PROXY_INTERRUPTED',phase:'HTTP_PROXY',retryable:true,message:'本地请求连接中断；请核对任务最终状态后手动重试，未自动重复执行。'};
  const u=new URL(req.url,uiOrigin),id=u.searchParams.get('operationId');
  if(req.method==='POST'&&headers.origin===uiOrigin&&u.pathname==='/desktop-api/hub/import/preflight'&&/^[a-f0-9-]{36}$/.test(id||'')){
   try{const response=await fetch(apiOrigin+'/hub/import/status',{method:'POST',headers:{Origin:uiOrigin,'Content-Type':'application/json'},body:JSON.stringify({token:id}),signal:AbortSignal.timeout(2000)});if(response.ok){const status=await response.json();if(status.failure?.error)failure=status.failure;}}catch{}
  }
  if(res.destroyed||res.writableEnded)return;res.writeHead(502,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(failure));
 };
 upstream.on('error',()=>void fail());req.once('aborted',()=>upstream.destroy());res.once('close',()=>{upstream.destroy();reply?.destroy();});req.pipe(upstream);return upstream;
}
