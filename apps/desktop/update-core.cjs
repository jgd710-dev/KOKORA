// Explicit requests only. This module never reads projects or Provider storage.
'use strict';
const crypto=require('node:crypto'),fs=require('node:fs'),path=require('node:path');
const {Readable,Transform}=require('node:stream');const {pipeline}=require('node:stream/promises');
const policy=require('./update-policy.json');
const fields=['schema','version','channel','releaseNotes','installerUrl','installerSize','sha256','publishedAt'];
const payload=m=>JSON.stringify(Object.fromEntries(fields.map(k=>[k,m[k]])));
function compare(a,b){const parse=v=>{if(!/^\d+\.\d+\.\d+$/.test(v))throw Error('版本格式无效');return v.split('.').map(Number);};const x=parse(a),y=parse(b);for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;}
function validateManifest(m){
 if(!m||m.schema!==1||!['beta','stable'].includes(m.channel)||!/^\d+\.\d+\.\d+$/.test(m.version)||!Number.isSafeInteger(m.installerSize)||m.installerSize<2||m.installerSize>2*1024**3||!/^[a-f0-9]{64}$/.test(m.sha256)||typeof m.releaseNotes!=='string'||m.releaseNotes.length>12000||!Number.isFinite(Date.parse(m.publishedAt)))throw Error('更新清单格式无效');
 const expected=`https://github.com/jgd710-dev/kokora-releases/releases/download/v${m.version}${m.channel==='beta'?'-beta':''}/KOKORA_Setup.exe`;
 if(m.installerUrl!==expected)throw Error('安装包不是受信任的官方发布地址');
 return m;
}
function verifyManifest(m,key=policy.publicKey){
 validateManifest(m);
 if(typeof m.signature!=='string'||!crypto.verify(null,Buffer.from(payload(m)),key,Buffer.from(m.signature,'base64')))throw Error('更新清单签名校验失败，请使用官方手动下载页面');
 return Object.freeze({...m});
}
function trustedURL(value,manifest=false){const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password||u.port)throw Error('拒绝不可信下载地址');if(manifest?u.href!==policy.manifestUrl:!['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com'].includes(u.hostname))throw Error('拒绝不可信下载来源');return u;}
async function response(url,{signal,manifest=false,fetcher=fetch}={}){
 let u=trustedURL(url,manifest);for(let i=0;i<6;i++){
  const r=await fetcher(u.href,{redirect:'manual',signal,headers:{'Cache-Control':'no-cache','User-Agent':'KOKORA-Manual-Update'}});
  if([301,302,303,307,308].includes(r.status)){await r.body?.cancel();if(manifest)throw Error('更新清单重定向被拒绝');u=trustedURL(new URL(r.headers.get('location'),u).href);continue;}
  if(!r.ok)throw Error('官方服务器返回 HTTP '+r.status);return r;
 }throw Error('下载重定向次数异常');
}
async function githubJSON(url,{signal,fetcher=fetch}={}){
 if(!url.startsWith(policy.releaseApi)||new URL(url).origin!=='https://api.github.com')throw Error('非官方发布API');
 const r=await fetcher(url,{redirect:'error',signal,headers:{Accept:'application/vnd.github+json','User-Agent':'KOKORA-Manual-Update','X-GitHub-Api-Version':'2022-11-28'}});if(!r.ok)throw Error('官方发布API返回 HTTP '+r.status);
 const chunks=[];let bytes=0;for await(const c of r.body){bytes+=c.length;if(bytes>1024*1024)throw Error('发布信息过大');chunks.push(Buffer.from(c));}return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
function releaseManifest(r){
 const tag=/^v(\d+\.\d+\.\d+)(-beta)?$/.exec(r?.tag_name||'');if(!tag||r.draft||!r.published_at)return null;
 const a=r.assets?.find(a=>a.name==='KOKORA_Setup.exe'&&a.state==='uploaded');if(!a||!/^sha256:[a-f0-9]{64}$/.test(a.digest||''))return null;
 const m={schema:1,version:tag[1],channel:tag[2]?'beta':'stable',releaseNotes:typeof r.body==='string'?r.body.slice(0,12000):'请参阅官方GitHub Release说明。',installerUrl:a.browser_download_url,installerSize:a.size,sha256:a.digest.slice(7),publishedAt:r.published_at,authentication:'github-release-api'};validateManifest(m);return m;
}
async function authenticateManifest(m,{signal,fetcher=fetch}={}){
 if(m.authentication!=='github-release-api')return verifyManifest(m);
 validateManifest(m);const tag=`v${m.version}${m.channel==='beta'?'-beta':''}`;
 const verified=releaseManifest(await githubJSON(policy.releaseApi+'/tags/'+tag,{signal,fetcher}));
 if(!verified||payload(verified)!==payload(m))throw Error('官方发布信息已变化，安装包验证未通过，请重新检查更新');return m;
}
async function check(current,{signal,fetcher,key}={}){
 let r;try{const timeout=AbortSignal.timeout(8000);r=await response(policy.manifestUrl,{signal:signal?AbortSignal.any([signal,timeout]):timeout,manifest:true,fetcher});}
 catch(e){
  if(signal?.aborted)throw e;
  // Website deployment can lag. Independently attest against the fixed official
  // repository's HTTPS API and its GitHub-calculated asset digest, never a user URL.
  const releases=await githubJSON(policy.releaseApi+'?per_page=20',{signal,fetcher});if(!Array.isArray(releases))throw Error('官方发布列表无效');
  const candidates=releases.map(releaseManifest).filter(Boolean).sort((a,b)=>compare(b.version,a.version));if(!candidates.length)throw Error('未找到带官方SHA-256的公开安装包');
  const manifest=candidates[0];return {manifest,source:policy.releaseApi,websiteError:e.message,available:compare(manifest.version,current)>0};
 }
 let size=0,chunks=[];for await(const c of r.body){size+=c.length;if(size>32768)throw Error('更新清单过大');chunks.push(Buffer.from(c));}const manifest=verifyManifest(JSON.parse(Buffer.concat(chunks).toString('utf8')),key);return {manifest,source:policy.manifestUrl,available:compare(manifest.version,current)>0};
}
async function hashFile(file){const h=crypto.createHash('sha256');for await(const c of fs.createReadStream(file))h.update(c);return h.digest('hex');}
async function verifyInstaller(file,m){const stat=await fs.promises.lstat(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size!==m.installerSize)throw Error('安装包大小不符');if(await hashFile(file)!==m.sha256)throw Error('安装包 SHA-256 校验失败');const f=await fs.promises.open(file,'r');try{const b=Buffer.alloc(2);await f.read(b,0,2,0);if(b.toString()!=='MZ')throw Error('文件不是 Windows 安装程序');}finally{await f.close();}}
async function download(m,dir,{signal,fetcher,onProgress=()=>{}}={}){
 await fs.promises.mkdir(dir,{recursive:true});const part=path.join(dir,'KOKORA-'+crypto.randomUUID()+'.part'),file=part.replace(/\.part$/,'.exe');let bytes=0,last=0;
 // Cover redirects and the first byte as well as later body stalls. The same
 // signal must reach fetch and the file pipeline so cancellation closes both.
 const idle=new AbortController(),combined=AbortSignal.any([idle.signal,...(signal?[signal]:[])]);let timer,reader,writer,abortHandler;
 const reset=()=>{clearTimeout(timer);timer=setTimeout(()=>idle.abort(Error('下载中断：30秒没有收到数据')),30000);timer.unref?.();};reset();
 const aborted=new Promise((_,reject)=>{abortHandler=()=>reject(combined.reason||Error('下载已取消'));if(combined.aborted)abortHandler();else combined.addEventListener('abort',abortHandler,{once:true});});
 const bounded=work=>Promise.race([work,aborted]);
 try{
  const r=await bounded(response(m.installerUrl,{signal:combined,fetcher}));const length=r.headers.get('content-length');if(length&&Number(length)!==m.installerSize)throw Error('服务器文件大小与签名清单不一致');
  reader=Readable.fromWeb(r.body);writer=fs.createWriteStream(part,{flags:'wx'});
  await bounded(pipeline(reader,new Transform({transform(chunk,enc,cb){bytes+=chunk.length;reset();if(bytes>m.installerSize)return cb(Error('下载数据超出签名大小'));if(Date.now()-last>150){last=Date.now();onProgress(bytes,m.installerSize);}cb(null,chunk);}}),writer,{signal:combined}));
  clearTimeout(timer);
  await verifyInstaller(part,m);await fs.promises.rename(part,file);onProgress(bytes,m.installerSize);return file;
 }catch(e){
  reader?.destroy();writer?.destroy();
  if(writer&&!writer.closed)await Promise.race([new Promise(resolve=>writer.once('close',resolve)),new Promise(resolve=>setTimeout(resolve,1500))]);
  let removed=false;for(let i=0;i<3&&!removed;i++){try{await fs.promises.unlink(part);removed=true;}catch(x){if(x.code==='ENOENT')removed=true;else if(i<2)await new Promise(resolve=>setTimeout(resolve,100));}}
  if(!removed)throw Error('下载中断且临时文件仍被占用，请关闭占用程序后重试');
  if(idle.signal.aborted&&!signal?.aborted)throw Error('下载中断：30秒没有收到数据，请检查网络后重试');throw e;
 }finally{clearTimeout(timer);combined.removeEventListener('abort',abortHandler);}
}
module.exports={payload,compare,verifyManifest,validateManifest,authenticateManifest,githubJSON,releaseManifest,trustedURL,response,check,download,verifyInstaller,hashFile};
