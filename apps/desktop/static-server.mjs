import {proxyRequest} from './proxy-request.mjs';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {uiPort,uiOrigin,apiOrigin} from './network.mjs';
const home=fileURLToPath(new URL('../web/prebuilt/',import.meta.url)).replace(/[\\/]$/,'');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'};
http.createServer((req,res)=>{
  try{
    const u=new URL(req.url,uiOrigin);
    if(u.pathname==='/desktop-health'){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({owner:process.env.KOKORA_DESKTOP_OWNER}));}
    if(u.pathname.startsWith('/desktop-api/hub/')||/^\/desktop-api\/settings(?:\/|$)/.test(u.pathname)){
      const headers={...req.headers,host:new URL(apiOrigin).host};
      // Same-origin browser GET omits Origin. Preserve the API's existing
      // origin check by forwarding only an identified same-origin read.
      if(req.method==='GET'&&!headers.origin&&headers['sec-fetch-site']==='same-origin')headers.origin=uiOrigin;
      proxyRequest(req,res,{apiOrigin,uiOrigin,headers});return;
    }
    const relative=decodeURIComponent(u.pathname),file=path.resolve(home,'.'+relative);
    if(file!==home&&!file.startsWith(home+path.sep)||relative.includes('..')){res.writeHead(403);return res.end();}
    const target=fs.existsSync(file)&&fs.statSync(file).isFile()?file:path.join(home,'index.html');
    if(target.endsWith('index.html')&&relative!=='/'&&!relative.startsWith('/hub/')){res.writeHead(404);return res.end();}
    res.setHeader('Content-Type',mime[path.extname(target)]||'application/octet-stream');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' http://127.0.0.1:* data: blob:; font-src 'self' http://127.0.0.1:*; connect-src 'self' http://127.0.0.1:* ws://127.0.0.1:* https://raw.githubusercontent.com/yukkcat/image-prompts/; media-src 'self' http://127.0.0.1:* blob: data:; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'self'");
    fs.createReadStream(target).on('error',()=>res.destroy()).pipe(res);
  }catch{res.writeHead(400);res.end();}
}).listen(uiPort,'127.0.0.1');
