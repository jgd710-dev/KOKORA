import fs from 'node:fs';
import {pipeline} from 'node:stream';

// Destroy the file reader when the client cancels or closes the response.
export function sendFile(file, response, request=null, type=null) {
  let options;
  if(request){
    const stat=fs.statSync(file),size=stat.size,etag='"'+size+'-'+stat.mtimeMs+'"';
    response.setHeader('Content-Type',type||'application/octet-stream');response.setHeader('X-Content-Type-Options','nosniff');response.setHeader('Accept-Ranges','bytes');response.setHeader('ETag',etag);response.setHeader('Cache-Control','private, no-cache');
    if(request.headers['if-none-match']===etag){response.writeHead(304);response.end();return null;}
    const range=request.headers.range;
    if(range){const m=/^bytes=(\d*)-(\d*)$/.exec(range);let start,end;
      if(m&&(m[1]||m[2])){start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));end=m[1]?(m[2]?Math.min(Number(m[2]),size-1):size-1):size-1;}
      if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||start> end||start>=size){response.writeHead(416,{'Content-Range':'bytes */'+size});response.end();return null;}
      options={start,end};response.writeHead(206,{'Content-Range':'bytes '+start+'-'+end+'/'+size,'Content-Length':end-start+1});
    }else response.writeHead(200,{'Content-Length':size});
    if(request.method==='HEAD'){response.end();return null;}
  }
  const source=fs.createReadStream(file,options);
  pipeline(source,response,error=>{
    // A cancelled thumbnail is expected. Other failures remain visible and the
    // response is destroyed by pipeline, never returned as a successful read.
    if(error&&error.code!=='ERR_STREAM_PREMATURE_CLOSE')
      console.error('LOCAL_FILE_STREAM_FAILED',error.code||'UNKNOWN');
  });
  return source;
}
