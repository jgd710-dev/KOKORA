import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Canonical JSON contains plain JSON data only; signature is excluded explicitly.
function canonical(value){
 if(value===null||typeof value==='boolean'||typeof value==='string')return JSON.stringify(value);
 if(typeof value==='number'&&Number.isSafeInteger(value))return String(value);
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 if(value&&Object.getPrototypeOf(value)===Object.prototype)return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
 throw Error('CATALOG_INVALID_JSON');
}
export function signingPayload(document){const {signature,...data}=document;return Buffer.from('KOKORA_TOOLKIT_REVIEW_V1\n'+canonical(data));}
const version=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
const compare=(a,b)=>{const x=a.split('.').map(Number),y=b.split('.').map(Number);for(let i=0;i<3;i++)if(x[i]!==y[i])return Math.sign(x[i]-y[i]);return 0;};
export function verifyCatalog(doc,publicKey){
 if(!doc||Object.keys(doc).sort().join(',')!=='entries,publishedAt,revision,schemaVersion,signature'||doc.schemaVersion!==1||!Number.isSafeInteger(doc.revision)||doc.revision<1||!Number.isFinite(Date.parse(doc.publishedAt))||!Array.isArray(doc.entries)||doc.entries.length>10000||typeof doc.signature!=='string')throw Error('CATALOG_FORMAT_INVALID');
 const seen=new Set();
 for(const e of doc.entries){
  if(!e||Object.keys(e).sort().join(',')!=='evidence,minimumClientVersion,requiredGodotVersion,reviewStatus,starter,toolkitId,toolkitVersion,zipSha256'||! /^[\w.-]{1,100}$/.test(e.toolkitId)||! /^[\w.-]{1,100}$/.test(e.toolkitVersion)||! /^[a-f0-9]{64}$/.test(e.zipSha256)||!version(e.requiredGodotVersion)||!version(e.minimumClientVersion)||!['approved','revoked'].includes(e.reviewStatus)||typeof e.evidence!=='string'||!e.evidence.trim()||e.evidence.length>4096||typeof e.starter!=='string'||!e.starter||(e.starter!=='.'&&e.starter.split('/').some(p=>!p||p==='.'||p==='..'||/[\\:]/.test(p))))throw Error('CATALOG_ENTRY_INVALID');
  const id=e.toolkitId+'@'+e.toolkitVersion;if(seen.has(id))throw Error('CATALOG_DUPLICATE');seen.add(id);
 }
 if(!crypto.verify(null,signingPayload(doc),publicKey,Buffer.from(doc.signature,'base64')))throw Error('CATALOG_SIGNATURE_INVALID');
 return JSON.parse(JSON.stringify(doc));
}
export function createReviewCatalog({cacheFile,publicKey,url,clientVersion,fetcher=fetch}){
 if(!version(clientVersion))throw Error('CATALOG_CLIENT_VERSION_INVALID');
 const endpoint=new URL(url);if(endpoint.protocol!=='https:'||endpoint.username||endpoint.password||endpoint.port)throw Error('CATALOG_URL_INVALID');
 let current=null,loaded=false,pending=null,lastError=null,cacheFault=false;
 function load(){if(loaded)return;loaded=true;try{if(fs.lstatSync(cacheFile).isSymbolicLink()||fs.statSync(cacheFile).size>2*1024*1024)throw Error('CATALOG_CACHE_INVALID');current=verifyCatalog(JSON.parse(fs.readFileSync(cacheFile,'utf8')),publicKey);}catch(e){if(e.code!=='ENOENT'){lastError=e.message;cacheFault=true;}}}
 async function refresh(){
  if(pending)return pending;
  load();pending=(async()=>{try{
   const response=await fetcher(endpoint.href,{redirect:'error',signal:AbortSignal.timeout(8000),headers:{'Cache-Control':'no-cache'}});
   if(!response.ok)throw Error('CATALOG_HTTP_'+response.status);
   let size=0;const chunks=[];for await(const chunk of response.body){size+=chunk.length;if(size>2*1024*1024)throw Error('CATALOG_TOO_LARGE');chunks.push(Buffer.from(chunk));}
   const next=verifyCatalog(JSON.parse(Buffer.concat(chunks).toString('utf8')),publicKey);
   if(current&&(next.revision<current.revision||next.revision===current.revision&&!signingPayload(next).equals(signingPayload(current))))throw Error('CATALOG_ROLLBACK_OR_CONFLICT');
   // Preserve learned revocations in all later revisions, including after restart.
   if(current)for(const old of current.entries.filter(e=>e.reviewStatus==='revoked'))if(!next.entries.some(e=>e.toolkitId===old.toolkitId&&e.toolkitVersion===old.toolkitVersion&&e.reviewStatus==='revoked'))throw Error('CATALOG_REVOCATION_REMOVED');
   fs.mkdirSync(path.dirname(cacheFile),{recursive:true});const temp=cacheFile+'.'+crypto.randomUUID()+'.tmp';
   try{fs.writeFileSync(temp,JSON.stringify(next),{flag:'wx'});fs.renameSync(temp,cacheFile);}finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
   current=next;lastError=null;cacheFault=false;
  }catch(e){lastError=e.message;}finally{pending=null;}
  return status();})();return pending;
 }
 function status(){load();return {revision:current?.revision??null,error:lastError,verified:!!current};}
 function lookup(id,ver){load();if(cacheFault&&!current)return {status:'unavailable'};const entry=current?.entries.find(e=>e.toolkitId===id&&e.toolkitVersion===ver);if(!entry)return null;if(entry.reviewStatus==='revoked')return {status:'revoked'};if(compare(clientVersion,entry.minimumClientVersion)<0)return {status:'incompatible'};return {status:'approved',entry};}
 return {refresh,lookup,status};
}
