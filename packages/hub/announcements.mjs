// Announcements ("公告栏"; format: docs/ANNOUNCEMENTS-FORMAT.md). A JSON feed hosted by the product owner (GitHub), read-only: the Hub fetches it asynchronously, validates it strictly,
// keeps the last good copy, and shows notices in the bell + one light popup for an important unread one. Notices only: no download, no upgrade, no code is ever taken from the feed.
// The feed addresses and the link allow-list are configuration (announcements.config.json, shipped with the app); an empty list keeps the whole feature dormant: no network request at all.
import fs from 'node:fs';import path from 'node:path';

export const TYPES=['update','toolkit','assets','vfx','notice'];
export const LIMITS={title:60,body:300,items:50,bytes:64*1024,id:64,read:200};
const FIELDS=['id','type','important','date','title','body','url','expires'];
const DEFAULT_TIMEOUT=3000;
const cp=s=>[...s].length;
const noControl=(s,multiline)=>!(multiline?/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/:/[\u0000-\u001f\u007f]/).test(s);
function validDate(v){
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
  const [y,m,d]=v.split('-').map(Number),t=new Date(y,m-1,d);return t.getFullYear()===y&&t.getMonth()===m-1&&t.getDate()===d;
}
const dayOf=now=>{const d=new Date(now);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};
function linkOk(value,linkHosts){
  if(typeof value!=='string'||value.length>500)return false;
  let u;try{u=new URL(value);}catch{return false;}
  if(u.protocol!=='https:'||u.username||u.password||u.port)return false;
  const host=u.hostname.toLowerCase();return (linkHosts||[]).some(h=>host===h||host.endsWith('.'+h));
}
// One item -> {item}|{code}. Unknown fields are dropped; text is kept literally (the page renders it as plain text, never as HTML or Markdown).
function cleanItem(raw,linkHosts){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return {code:'ITEM_SHAPE'};
  const o={};for(const k of FIELDS)if(raw[k]!==undefined)o[k]=raw[k];
  if(typeof o.id!=='string'||!/^[A-Za-z0-9._-]+$/.test(o.id)||o.id.length>LIMITS.id)return {code:'ITEM_ID'};
  if(!TYPES.includes(o.type))return {code:'ITEM_TYPE',id:o.id};
  if(o.important!==undefined&&typeof o.important!=='boolean')return {code:'ITEM_IMPORTANT',id:o.id};
  if(!validDate(o.date))return {code:'ITEM_DATE',id:o.id};
  if(typeof o.title!=='string'||!o.title.trim()||cp(o.title)>LIMITS.title||!noControl(o.title,false))return {code:'ITEM_TITLE',id:o.id};
  if(o.body!==undefined&&(typeof o.body!=='string'||cp(o.body)>LIMITS.body||!noControl(o.body,true)))return {code:'ITEM_BODY',id:o.id};
  if(o.url!==undefined&&!linkOk(o.url,linkHosts))return {code:'ITEM_URL',id:o.id};
  if(o.expires!==undefined&&!validDate(o.expires))return {code:'ITEM_EXPIRES',id:o.id};
  return {item:{id:o.id,type:o.type,important:o.important===true,date:o.date,title:o.title,body:o.body===undefined?'':o.body,...(o.url!==undefined?{url:o.url}:{}),...(o.expires!==undefined?{expires:o.expires}:{})}};
}
// text -> {items,problems,fatal}. fatal: FEED_TOO_LARGE | FEED_NOT_JSON | FEED_SHAPE (nothing is taken from such a file); everything else skips single items.
export function validateFeed(text,{linkHosts=[]}={}){
  const none=fatal=>({items:[],problems:[],fatal});
  if(typeof text!=='string')return none('FEED_NOT_JSON');
  if(Buffer.byteLength(text,'utf8')>LIMITS.bytes)return none('FEED_TOO_LARGE');
  let j;try{j=JSON.parse(text.replace(/^﻿/,''));}catch{return none('FEED_NOT_JSON');}
  // the list is `items` (the file in use: {"schemaVersion":1,"items":[...]}); `announcements` is accepted as an alias
  const list=j&&typeof j==='object'&&!Array.isArray(j)?(Array.isArray(j.items)?j.items:Array.isArray(j.announcements)?j.announcements:null):null;
  if(!list)return none('FEED_SHAPE');
  const items=[],problems=[],seen=new Set();
  list.forEach((raw,index)=>{
    if(items.length>=LIMITS.items){if(!problems.some(p=>p.code==='TOO_MANY'))problems.push({code:'TOO_MANY',index});return;}
    const r=cleanItem(raw,linkHosts);if(!r.item){problems.push({code:r.code,index,...(r.id?{id:r.id}:{})});return;}
    if(seen.has(r.item.id)){problems.push({code:'DUPLICATE_ID',index,id:r.item.id});return;}
    seen.add(r.item.id);items.push(r.item);
  });
  return {items,problems,fatal:null};
}
// Expired items are never shown; judged at display time so a cached item expires while offline. Newest first (stable for equal dates).
export function visibleItems(items,now=new Date()){
  const today=dayOf(now);
  return items.filter(i=>!i.expires||i.expires>=today).map((i,n)=>[i,n]).sort((a,b)=>a[0].date<b[0].date?1:a[0].date>b[0].date?-1:a[1]-b[1]).map(x=>x[0]);
}
export function readConfig(file){
  try{const c=JSON.parse(fs.readFileSync(file,'utf8').replace(/^﻿/,''));return {feeds:Array.isArray(c.feeds)?c.feeds.filter(x=>typeof x==='string'):[],linkHosts:Array.isArray(c.linkHosts)?c.linkHosts.filter(x=>typeof x==='string').map(x=>x.toLowerCase()):[],timeoutMs:Number.isFinite(c.timeoutMs)&&c.timeoutMs>0?c.timeoutMs:DEFAULT_TIMEOUT};}
  catch{return {feeds:[],linkHosts:[],timeoutMs:DEFAULT_TIMEOUT};}
}
async function readCapped(res,max){
  const len=Number(res.headers.get('content-length'));if(Number.isFinite(len)&&len>max)throw Object.assign(Error('FEED_TOO_LARGE'),{code:'FEED_TOO_LARGE'});
  const reader=res.body.getReader(),chunks=[];let n=0;
  for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){try{await reader.cancel();}catch{}throw Object.assign(Error('FEED_TOO_LARGE'),{code:'FEED_TOO_LARGE'});}chunks.push(value);}
  return Buffer.concat(chunks).toString('utf8');
}
const atomic=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.tmp-'+process.pid;fs.writeFileSync(tmp,JSON.stringify(value));fs.renameSync(tmp,file);};
const loopback=u=>u.protocol==='http:'&&['127.0.0.1','localhost','[::1]'].includes(u.hostname);

// dir: the user's profile folder for announcements (cache.json, read.json) - never a project folder.
export function createAnnouncements({dir,config,fetcher=globalThis.fetch,now=()=>new Date(),allowLoopbackHttp=false}){
  const feeds=(config?.feeds||[]).filter(f=>{try{const u=new URL(f);return u.protocol==='https:'||(allowLoopbackHttp&&loopback(u));}catch{return false;}});
  const linkHosts=config?.linkHosts||[],timeoutMs=config?.timeoutMs||DEFAULT_TIMEOUT,enabled=feeds.length>0;
  const cacheFile=path.join(dir,'cache.json'),readFile=path.join(dir,'read.json');
  let last=null,inflight=null;
  const loadCache=()=>{try{const c=JSON.parse(fs.readFileSync(cacheFile,'utf8'));const r=validateFeed(JSON.stringify({items:c.items||[]}),{linkHosts});return {items:r.fatal?[]:r.items,fetchedAt:typeof c.fetchedAt==='string'?c.fetchedAt:null};}catch{return {items:[],fetchedAt:null};}};
  const loadRead=()=>{try{const j=JSON.parse(fs.readFileSync(readFile,'utf8'));return Array.isArray(j.read)?j.read.filter(x=>typeof x==='string'):[];}catch{return [];}};
  async function once(){
    if(!enabled)return {dormant:true};
    for(let i=0;i<feeds.length;i++){
      try{
        const res=await fetcher(feeds[i],{method:'GET',redirect:'error',signal:AbortSignal.timeout(timeoutMs),headers:{Accept:'application/json'}});
        if(!res.ok)continue;
        const parsed=validateFeed(await readCapped(res,LIMITS.bytes),{linkHosts});if(parsed.fatal)continue;
        const at=now().toISOString();atomic(cacheFile,{schemaVersion:1,fetchedAt:at,source:i,items:parsed.items});
        last={ok:true,at};return {ok:true,source:i,count:parsed.items.length};
      }catch{/* silent: the next address, then the last cache */}
    }
    last={ok:false,at:now().toISOString()};return {ok:false};
  }
  return {
    enabled,
    // Never throws, never blocks the caller for more than one round; concurrent calls share one attempt.
    refresh(){if(!enabled)return Promise.resolve({dormant:true});if(!inflight)inflight=once().finally(()=>{inflight=null;});return inflight;},
    view(){
      if(!enabled)return {enabled:false,items:[],unread:0,popup:null,refreshed:null};
      const cache=loadCache(),read=new Set(loadRead()),items=visibleItems(cache.items,now()).map(i=>({...i,read:read.has(i.id)}));
      return {enabled:true,items,unread:items.filter(i=>!i.read).length,popup:items.find(i=>i.important&&!i.read)||null,refreshed:last||(cache.fetchedAt?{ok:true,at:cache.fetchedAt}:null)};
    },
    markRead(which){
      if(!enabled)return;
      const cache=loadCache(),visible=visibleItems(cache.items,now()).map(i=>i.id),add=which==='all'?visible:(Array.isArray(which)?which.filter(x=>typeof x==='string'&&x.length<=LIMITS.id):[]);
      const have=loadRead(),next=[...have.filter(x=>!add.includes(x)),...add].slice(-LIMITS.read);atomic(readFile,{schemaVersion:1,read:next});
    },
  };
}
