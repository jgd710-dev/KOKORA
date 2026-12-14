import fs from 'node:fs';
import {placementRecords} from './scene-edit.mjs';
import path from 'node:path';
import crypto from 'node:crypto';
import {assertProjectIdentity,projectFile} from './access.mjs';
import {genres,tasks as taskTypes,plannerModules,mechanismPresets,parameterDefinitions} from './game-planner.mjs';
import {plannerResourceStance,plannerSpecSummary} from './planner-spec.mjs';
import {callPlannerModel,plannerPending} from './planner-ai.mjs';
import {loadCapabilitySummary} from './planner-capabilities.mjs';
import {hubTaskOutcome} from './task-history.mjs';
import {gameFiles} from './scene-index.mjs';
import {attachmentParts} from '../../apps/web/src/canvas-context/context.mjs';

// AI game planner conversation. The model has no tools and never reads files: this module gathers read-only facts, asks one tool-less
// model call per user message, and keeps the conversation, the rolling summary and the plan/task list in the Hub state directory (outside
// the project). Nothing here writes game files; the only project write is the confirmed plan mirror in `.kokora/planner/`.
export const LIMITS={messageChars:4000,recentTurns:6,recentChars:8000,perMessagePromptChars:2000,summaryChars:3000,compactAfterChars:6000,contextChars:9000,scenes:60,changes:40,recentTasks:5,turnWindowStart:120,turnWindowMax:500,taskRequestChars:300,tasks:30,instructionChars:4000,acceptanceChars:1000,planChars:20000,fingerprintFiles:2000,fingerprintBytes:8*1024*1024,keptMessages:400};
// Same limits as the execution input box (attachmentParts): png/jpeg/webp, data URL at most 10 MiB characters; at most 4 per message.
export const IMAGE={max:4,types:{'image/png':'png','image/jpeg':'jpg','image/webp':'webp'},dataUrlMax:10*1024*1024};
const MAGIC={'image/png':b=>b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')),'image/jpeg':b=>b[0]===0xff&&b[1]===0xd8&&b[2]===0xff,'image/webp':b=>b.subarray(0,4).toString('latin1')==='RIFF'&&b.subarray(8,12).toString('latin1')==='WEBP'};
// Old images are never sent again: later turns see only a text placeholder with the file name.
const withPlaceholders=m=>m.text+(m.attachments?.length?'\n'+m.attachments.map(a=>'[图片：'+a.name+']').join(' '):'');
export const TASK_STATUS=['not_started','filled','sent','finished_success','finished_failure','accepted'];
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const clip=(s,n)=>{s=String(s??'');return s.length>n?s.slice(0,n-1)+'…':s;};
const clean=s=>String(s??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
const atomicJson=(file,value)=>{fs.mkdirSync(path.dirname(file),{recursive:true});const tmp=file+'.'+crypto.randomUUID()+'.tmp';try{fs.writeFileSync(tmp,JSON.stringify(value,null,1),{flag:'wx'});fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}};

// ---------- internal knowledge: the existing type / task / module / acceptance definitions ----------
let knowledge;
export function plannerKnowledge(){
  if(knowledge)return knowledge;
  const modules=plannerResourceStance;
  knowledge=clip(`游戏类型：${genres.map(g=>g.label).join('、')}。\n任务类型：${taskTypes.map(t=>t.label).join('、')}。\n可讨论的参数：${Object.values(parameterDefinitions).map(d=>d[0]).join('、')}。\n玩法机制预设：${mechanismPresets.map(m=>m.label).join('、')}。\n资源与模块（原创机制不受限制，以下不是白名单）：\n${modules}`,9000);
  return knowledge;
}
export const PLAN_OPEN='<kokora-plan>',PLAN_CLOSE='</kokora-plan>';
export const plannerSessionSystem=()=>`你是KOKORA的AI游戏策划师，与用户多轮讨论游戏框架、剧情、关卡和玩法，并把讨论结果整理成方案和可逐步执行的任务。
你没有任何工具：不读取文件、不运行Godot或命令、不修改工程，也不声称已经检查、实现或验证了什么。工程事实只来自输入里的context，由Hub提供；context里标明skipped或not-connected的部分你并不知道，不要猜测。
输入是一个JSON：summary（更早对话的摘要）、recent（最近若干轮原文）、context（Hub整理的只读工程信息）、userMessage（用户本次消息）。
用中文回答。先正常讨论；用户要求整理方案，或讨论已经成熟时，才在回复末尾附一个方案块，格式严格如下（块内是JSON，可省略时不要输出）：
${PLAN_OPEN}
{"title":"方案名","plan_markdown":"方案正文（Markdown）","tasks":[{"title":"步骤名","instruction":"可直接填入执行对话框、交给执行AI的完整指令","acceptance":"一句话的可观察验收标准"}]}
${PLAN_CLOSE}
每个步骤只写指令和验收标准。你不能决定步骤是否完成，也不要在方案块里写状态；状态只来自Hub记录的实际执行结果和用户确认。任务由用户确认后才保存、才会被发送，你不会发送任何任务。
执行AI（OpenCode）是另一个角色：你的指令要写清对象、范围和验收，让它先核实真实工程，不虚构已有节点、脚本或资源。
讨论规则：
1. 用户要求重做或大改地图（场景）时，先问清范围（哪个场景、重做哪些部分、要保留什么），并提醒风险：重做可能覆盖原场景，执行前必须保留可恢复的原版本；范围没确认前不要把它写进方案步骤。
2. 发现用户的需求互相冲突（数量、阶段、机制前后矛盾等）时，主动指出冲突，给出一两个取舍建议，由用户选择，不要擅自取舍。
3. 涉及具体场景时，用context.scenes里的场景列表确认目标场景并写出它的res://路径；列表里没有或不确定时先问用户，不要编造场景路径。
规格化提示词（新建、大改、含糊需求时使用）：
${plannerSpecSummary}
内部参考知识：
${plannerKnowledge()}`;

// ---------- plan block parsing (the draft is only ever a draft) ----------
export function parsePlanReply(raw){
  const text=String(raw??''),blocks=[...text.matchAll(/<kokora-plan>([\s\S]*?)<\/kokora-plan>/g)];
  const reply=clean(text.replace(/<kokora-plan>[\s\S]*?<\/kokora-plan>/g,'')).trim();
  if(!blocks.length)return {reply,draft:null};
  try{
    const body=blocks.at(-1)[1].trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,''),v=JSON.parse(body);
    if(!v||typeof v!=='object'||Array.isArray(v))throw Error('shape');
    const title=clip(clean(v.title).trim(),120),plan=clean(v.plan_markdown).trim();
    if(!title||!plan||plan.length>LIMITS.planChars)throw Error('plan');
    if(!Array.isArray(v.tasks)||!v.tasks.length||v.tasks.length>LIMITS.tasks)throw Error('tasks');
    // Any status/state field the model adds is ignored on purpose.
    const steps=v.tasks.map(t=>{
      const instruction=clean(t?.instruction).trim(),acceptance=clean(t?.acceptance).trim(),name=clip(clean(t?.title).trim(),120);
      if(!name||!instruction||!acceptance||instruction.length>LIMITS.instructionChars||acceptance.length>LIMITS.acceptanceChars)throw Error('task');
      return {title:name,instruction,acceptance};
    });
    return {reply,draft:{title,plan,tasks:steps}};
  }catch{return {reply,draft:null,parseError:'PLANNER_PLAN_BLOCK_INVALID'};}
}
const planMarkdown=(draft,at)=>`# ${draft.title}\n\n<!-- KOKORA AI策划师方案，用户确认于 ${at}。步骤状态见 tasks.json。 -->\n\n${draft.plan}\n\n## 任务清单\n\n${draft.tasks.map((t,i)=>`### ${i+1}. ${t.title}\n\n指令：\n\n${t.instruction}\n\n验收：${t.acceptance}\n`).join('\n')}`;

// ---------- read-only context ----------
// {path: {s: size, m: mtimeMs, h: sha256}}. A file whose size and mtime match the previous table keeps its old hash and is not read again;
// anything else is re-hashed, so a touched-but-identical file (new mtime, same bytes) ends up with the same hash and is not reported as modified.
const entryHash=e=>typeof e==='string'?e:e?.h;
async function fingerprints(root,prev={}){
  const out={};
  const files=gameFiles(root).filter(f=>/\.(tscn|gd|tres|gdshader)$/i.test(f)&&!/[\\/]KokoraCreatorTour[\\/]/.test(f)).slice(0,LIMITS.fingerprintFiles);
  for(const f of files){
    const rel=path.relative(root,f).replaceAll('\\','/'),st=fs.statSync(f),before=prev[rel];
    if(before&&typeof before==='object'&&before.s===st.size&&before.m===st.mtimeMs){out[rel]=before;continue;}
    if(st.size>LIMITS.fingerprintBytes){out[rel]={s:st.size,m:st.mtimeMs,h:'size:'+st.size};continue;}
    const h=crypto.createHash('sha256');for await(const chunk of fs.createReadStream(f))h.update(chunk);out[rel]={s:st.size,m:st.mtimeMs,h:h.digest('hex')};
  }
  return out;
}
export function diffFingerprints(before,after){
  const added=[],modified=[],deleted=[];
  for(const k of Object.keys(after)){if(!(k in before))added.push(k);else if(entryHash(before[k])!==entryHash(after[k]))modified.push(k);}
  for(const k of Object.keys(before))if(!(k in after))deleted.push(k);
  return {added:added.sort(),modified:modified.sort(),deleted:deleted.sort()};
}
// Turns of the executor session, newest last: user text, time and the Hub's own outcome projection (hubTaskOutcome). Read-only.
export function turnsFromMessages(messages,sessionId){
  const out=[];
  for(const u of messages.filter(m=>m.info?.role==='user'&&m.info.sessionID===sessionId)){
    const replies=messages.filter(m=>m.info?.role==='assistant'&&m.info.sessionID===sessionId&&m.info.parentID===u.info.id),outcome=hubTaskOutcome(replies,null);
    const request=u.parts.filter(p=>p.type==='text').map(p=>p.text).join('\n').replace(/\nFrozen Canvas selection: \[[\s\S]*$/,'');
    out.push({turnId:u.info.id,createdAt:u.info.time?.created??null,request,settled:!!outcome,status:outcome?.status??'running',label:outcome?.label??null,summary:outcome?.summary??null,changedFiles:outcome?.changedFiles??null,checks:outcome?.checks??[]});
  }
  return out.sort((a,b)=>(a.createdAt??0)-(b.createdAt??0));
}
const norm=s=>String(s??'').replace(/\s+/g,'');

const emptyConversation=projectId=>({schema:1,projectId,messages:[],summary:{text:'',coversThrough:0,updatedAt:null,mode:null},lastSnapshot:null,draft:null,plan:null,mirror:{}});

// The pack the user selected in the library (sent by the planner window from the same browser preference the AI's own context uses): two short strings or nothing.
const libraryPackageOf=body=>{const v=body?.libraryPackage;return v&&typeof v.packageId==='string'&&typeof v.version==='string'&&v.packageId.length<=128&&v.version.length<=64?{packageId:v.packageId,version:v.version}:undefined;};
export function createPlannerSession({state,bindings,locations,available,native,callModel,activity,packages,sources={}}){
  const dir=id=>path.join(state,'planner',id.replace(/[^A-Za-z0-9._-]/g,'_')),convFile=id=>path.join(dir(id),'conversation.json');
  const load=id=>{try{const v=JSON.parse(fs.readFileSync(convFile(id),'utf8'));if(v.schema===1&&v.projectId===id)return v;}catch(e){if(e.code!=='ENOENT')throw Error('PLANNER_STATE_UNREADABLE');}return emptyConversation(id);};
  const save=c=>atomicJson(convFile(c.projectId),c);
  const model=callModel||(async({system,text,signal,images})=>callPlannerModel({state,available,native,system,text,signal,images}));
  const project=body=>{const p=bindings.get(body?.project?.projectId);assertProjectIdentity(p,body.project);return p;};
  const busy=async p=>{try{return !!await (activity?activity(locations,p):false);}catch{return true;}}; // unknown state counts as running: read nothing

  const liveState=new Map();
  const src={
    scenes:sources.scenes||(async p=>{const {projectWork}=await import('./project-work.mjs');const r=await projectWork('index',{project:p});return (r.scenes||[]).map(s=>({ref:s.ref,name:s.name||s.title||null}));}),
    toolkits:sources.toolkits||(async p=>(p.enabledToolkits||[]).map(String)),
    // read-only text summary of installed modules / packs (no tools for the planner; see planner-capabilities.mjs)
    capabilities:sources.capabilities||(async(p,extra)=>packages?loadCapabilitySummary(packages,p,extra):''),
    // /session/<id>/message?limit=N returns the LAST N messages (checked on OpenCode 1.18.32). One task turn can hold 60+ assistant messages, so a fixed small window can contain no user message at all: widen until 5 user turns are in view or 500 messages have been read, whichever comes first.
    turns:sources.turns||(async(p,{wantUsers=3}={})=>{
      let limit=LIMITS.turnWindowStart,messages;
      for(;;){
        messages=await native(p,'/session/'+p.executorSessionId+'/message?limit='+limit+'&directory='+encodeURIComponent(p.rootPath));
        if(messages.filter(m=>m.info?.role==='user').length>=wantUsers||messages.length<limit||limit>=LIMITS.turnWindowMax)break;
        limit=Math.min(limit*2,LIMITS.turnWindowMax);
      }
      return turnsFromMessages(messages,p.executorSessionId);
    }),
    fingerprints:sources.fingerprints||(async(p,prev)=>fingerprints(p.rootPath,prev)),
    // What the user chose to send from the tour (R5): the current scene and the selected object. Memory only; placements stay not-connected until R6/R7.
    live:sources.live||(async p=>{const v=liveState.get(p.projectId);let placements=[];try{placements=placementRecords({state,projectId:p.projectId,limit:20});}catch{}return {scene:v?.scene||null,selection:v?.selection||null,placements};}),
  };
  const entry=(id,label,status,extra={})=>({id,label,status,...extra});

  // Builds the context block and the list of what was included. Size-limited; every trim is reported.
  async function buildContext(p,conv,extra={}){
    const items=[],data={},running=await busy(p);let snapshot=null;
    const skip=(id,label,why)=>items.push(entry(id,label,'skipped',{note:why}));
    const guard=async(id,label,f)=>{try{await f();}catch(e){items.push(entry(id,label,'unavailable',{note:clip(e.code||e.message,80)}));}};
    if(running){
      for(const [id,label] of [['scenes','场景列表'],['recentTasks','最近执行结果'],['changes','工程变化']])skip(id,label,'AI 正在执行，策划师只讨论、不读取工程');
    }else{
      await guard('scenes','场景列表',async()=>{
        const all=await src.scenes(p),shown=all.slice(0,LIMITS.scenes);data.scenes=shown;
        items.push(entry('scenes','场景列表',all.length?'included':'empty',{count:all.length,truncated:all.length>shown.length}));
      });
      await guard('recentTasks','最近执行结果',async()=>{
        const turns=(await src.turns(p,{wantUsers:LIMITS.recentTasks})).slice(-LIMITS.recentTasks);
        data.recentTasks=turns.map(t=>({turnId:t.turnId,request:clip(t.request,LIMITS.taskRequestChars),status:t.status,label:t.label,summary:t.summary&&clip(t.summary,300),changedFiles:t.changedFiles,checks:t.checks}));
        items.push(entry('recentTasks','最近执行结果',turns.length?'included':'empty',{count:turns.length}));
      });
      await guard('changes','工程变化',async()=>{
        snapshot=await src.fingerprints(p,conv.lastSnapshot?.files);
        if(!conv.lastSnapshot){data.changes={baseline:true,files:Object.keys(snapshot).length};items.push(entry('changes','工程变化','baseline',{count:Object.keys(snapshot).length,note:'首次读取，没有可对比的上次状态'}));return;}
        const d=diffFingerprints(conv.lastSnapshot.files,snapshot),total=d.added.length+d.modified.length+d.deleted.length,cap=LIMITS.changes;
        data.changes={sinceAt:conv.lastSnapshot.at,added:d.added.slice(0,cap),modified:d.modified.slice(0,cap),deleted:d.deleted.slice(0,cap),total};
        items.push(entry('changes','工程变化',total?'included':'empty',{count:total,truncated:Math.max(d.added.length,d.modified.length,d.deleted.length)>cap}));
      });
    }
    await guard('toolkits','已装工具包与素材概况',async()=>{const k=await src.toolkits(p);data.toolkits=k.slice(0,20);items.push(entry('toolkits','已装工具包与素材概况',k.length?'included':'empty',{count:k.length,note:'素材清单细节尚未接入'}));});
    await guard('capabilities','产品能力摘要',async()=>{const t=await src.capabilities(p,extra);if(t){data.capabilities=t;items.push(entry('capabilities','产品能力摘要','included',{note:'只读文字，由程序生成'}));}else items.push(entry('capabilities','产品能力摘要','empty',{note:'读不到已安装模块清单'}));});
    // Interface only in R3: R4-R7 fill these in.
    const live=await src.live(p);
    for(const [id,label,v] of [['currentScene','当前场景',live.scene],['selection','当前选中对象',live.selection],['placements','摆放记录',live.placements]]){
      const has=Array.isArray(v)?v.length>0:v!=null;
      if(has){data[id]=v;items.push(entry(id,label,'included',id==='placements'?{count:v.length}:{}));}
      else if(id==='placements')items.push(entry(id,label,'empty',{note:'还没有保存过画面里的摆放修改'}));
      else items.push(entry(id,label,'not-connected',{note:'尚未接入（R4–R7）'}));
    }
    // Hard size limit: shrink the largest lists until the serialised context fits.
    let text=JSON.stringify(data);
    for(const key of ['scenes','changes','recentTasks','toolkits']){
      if(text.length<=LIMITS.contextChars)break;
      if(key==='changes'&&data.changes&&!data.changes.baseline){for(const k of ['added','modified','deleted'])data.changes[k]=data.changes[k].slice(0,10);}
      else if(Array.isArray(data[key]))data[key]=data[key].slice(0,Math.max(5,Math.floor(data[key].length/3)));
      const it=items.find(i=>i.id===key);if(it)it.truncated=true;
      text=JSON.stringify(data);
    }
    if(text.length>LIMITS.contextChars){for(const k of Object.keys(data))if(!['changes'].includes(k))delete data[k];items.forEach(i=>{if(i.status==='included')i.truncated=true;});}
    return {data,items,running,snapshot,bytes:JSON.stringify(data).length};
  }

  // Older turns are folded into the summary only when a user message arrives (this is the only place a model may be called for it).
  async function compact(conv,signal){
    const live=conv.messages.slice(conv.summary.coversThrough),keep=LIMITS.recentTurns*2,old=live.slice(0,Math.max(0,live.length-keep));
    const size=old.reduce((n,m)=>n+m.text.length,0);
    if(!old.length||size<LIMITS.compactAfterChars)return null;
    const lines=old.map(m=>`${m.role==='user'?'用户':'策划师'}：${clip(withPlaceholders(m),600)}`).join('\n');
    let text,mode='model';
    try{
      const r=await model({system:'你负责压缩策划对话。把下面的旧摘要和新增对话合并成不超过'+LIMITS.summaryChars+'字的中文摘要，保留已达成的决定、待定问题和用户偏好；不要新增事实。只输出摘要正文。',text:JSON.stringify({previousSummary:conv.summary.text,newTurns:lines}),signal});
      text=r.text;
    }catch(e){if(['PLANNER_CANCELLED','PLANNER_TIMEOUT'].includes(e.message))throw e;mode='local';}
    if(!text)text=clip(conv.summary.text+'\n'+old.map(m=>`${m.role==='user'?'用户':'策划师'}：${clip(withPlaceholders(m),160)}`).join('\n'),LIMITS.summaryChars*3).slice(-LIMITS.summaryChars);
    conv.summary={text:clip(text.trim(),LIMITS.summaryChars),coversThrough:conv.summary.coversThrough+old.length,updatedAt:new Date().toISOString(),mode};
    return {mode,turnsFolded:old.length};
  }
  function promptHistory(conv){
    const live=conv.messages.slice(conv.summary.coversThrough),recent=[];let used=0;
    for(const m of live.slice(-LIMITS.recentTurns*2).reverse()){const t=clip(withPlaceholders(m),LIMITS.perMessagePromptChars);if(used+t.length>LIMITS.recentChars)break;used+=t.length;recent.unshift({role:m.role,text:t});}
    return recent;
  }

  const inflight=new Map(); // projectId -> the user message being answered (shown by a reopened window)
  const active=new Map(); // projectId -> AbortController of the request in flight; cancelled only by an explicit cancel, never by a closed window
  // ---------- image attachments: stored in the Hub state directory (never in the project), sent only with the turn that carries them ----------
  const attDir=id=>path.join(dir(id),'attachments'),readIndex=id=>{try{return JSON.parse(fs.readFileSync(path.join(attDir(id),'index.json'),'utf8'));}catch{return {};}};
  const attFile=(id,a,n)=>path.join(attDir(id),n+'.'+IMAGE.types[a.mime]);
  function uploadAttachment(body){
    const p=project(body),dataUrl=String(body.dataUrl??''),name=clip(String(body.name||'image').replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_'),80);
    const m=/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
    if(!m)throw Error('PLANNER_IMAGE_INVALID');
    if(dataUrl.length>IMAGE.dataUrlMax)throw Error('PLANNER_IMAGE_TOO_LARGE');
    const bytes=Buffer.from(m[2],'base64');
    if(!bytes.length||!MAGIC[m[1]](bytes))throw Error('PLANNER_IMAGE_INVALID');
    const index=readIndex(p.projectId),conv=load(p.projectId),used=new Set(conv.messages.flatMap(x=>(x.attachments||[]).map(a=>a.id)));
    // Unsent uploads older than a day that no message refers to are our own leftovers; remove them.
    for(const [oid,e] of Object.entries(index))if(!used.has(oid)&&Date.now()-Date.parse(e.at)>86400000){fs.rmSync(attFile(p.projectId,e,oid),{force:true});delete index[oid];}
    if(Object.keys(index).length>=300)throw Error('PLANNER_ATTACHMENTS_FULL');
    const id=crypto.randomUUID(),entry={name,mime:m[1],bytes:bytes.length,at:new Date().toISOString()};
    fs.mkdirSync(attDir(p.projectId),{recursive:true});
    const f=attFile(p.projectId,entry,id),tmp=f+'.tmp';fs.writeFileSync(tmp,bytes);fs.renameSync(tmp,f);
    index[id]=entry;atomicJson(path.join(attDir(p.projectId),'index.json'),index);
    return {id,name,mime:entry.mime,bytes:entry.bytes};
  }
  function discardAttachment(body){
    const p=project(body),index=readIndex(p.projectId),e=index[body.id];if(!e)return {status:'NOT_FOUND'};
    if(load(p.projectId).messages.some(x=>(x.attachments||[]).some(a=>a.id===body.id)))return {status:'IN_HISTORY'};
    fs.rmSync(attFile(p.projectId,e,body.id),{force:true});delete index[body.id];atomicJson(path.join(attDir(p.projectId),'index.json'),index);return {status:'DISCARDED'};
  }
  function attachmentData(body){const p=project(body),e=readIndex(p.projectId)[body.id];if(!e)throw Error('PLANNER_IMAGE_INVALID');return {id:body.id,name:e.name,mime:e.mime,dataUrl:'data:'+e.mime+';base64,'+fs.readFileSync(attFile(p.projectId,e,body.id)).toString('base64')};}
  function loadAttachments(p,ids){
    if(!Array.isArray(ids))return [];
    const unique=[...new Set(ids.map(String))];
    if(unique.length>IMAGE.max)throw Error('PLANNER_IMAGE_TOO_MANY');
    const index=readIndex(p.projectId);
    return unique.map(id=>{
      const e=index[id];if(!e)throw Error('PLANNER_IMAGE_INVALID');
      let bytes;try{bytes=fs.readFileSync(attFile(p.projectId,e,id));}catch{throw Error('PLANNER_IMAGE_INVALID');}
      return {id,name:e.name,mime:e.mime,bytes:e.bytes,dataUrl:'data:'+e.mime+';base64,'+bytes.toString('base64')};
    });
  }

  async function send(body,{signal:outer}={}){
    const p=project(body),message=clean(body.message).trim();
    if(!message||message.length>LIMITS.messageChars)throw Error('PLANNER_INVALID_INPUT');
    if(plannerPending.has(p.projectId))throw Error('PLANNER_BUSY');
    plannerPending.add(p.projectId);
    // The message in flight (text and image ids only), so a reopened planner window can show it with "thinking" until the reply arrives.
    inflight.set(p.projectId,{text:message,at:new Date().toISOString(),attachments:Array.isArray(body.attachments)?body.attachments.slice(0,IMAGE.max).map(String):[]});
    const own=new AbortController(),signal=outer?AbortSignal.any([outer,own.signal]):own.signal;active.set(p.projectId,own);
    try{
      const atts=loadAttachments(p,body.attachments),conv=load(p.projectId),ctx=await buildContext(p,conv,{libraryPackage:libraryPackageOf(body)}),folded=await compact(conv,signal);
      const input={summary:conv.summary.text,recent:promptHistory(conv),context:ctx.data,userMessage:message};
      const result=await model({system:plannerSessionSystem(),text:JSON.stringify(input),signal,images:atts.map(a=>({type:a.mime,name:a.name,dataUrl:a.dataUrl}))});
      const parsed=parsePlanReply(result.text),now=new Date().toISOString(),mid=crypto.randomUUID();
      const manifest=ctx.items;manifest.push(atts.length?{id:'images',label:'图片',status:'included',count:atts.length,note:'随本轮发送给当前模型服务商'}:{id:'images',label:'图片',status:'empty',note:'本轮没有附图'});
      conv.messages.push({id:mid+'-u',role:'user',text:message,at:now,...(atts.length?{attachments:atts.map(({id,name,mime,bytes})=>({id,name,mime,bytes}))}:{})},{id:mid+'-a',role:'assistant',text:parsed.reply,at:now,context:manifest,draftId:null});
      if(parsed.draft){const draftId=crypto.randomUUID();conv.draft={draftId,...parsed.draft,createdAt:now,fromMessageId:mid+'-a'};conv.messages.at(-1).draftId=draftId;}
      if(ctx.snapshot&&!ctx.running)conv.lastSnapshot={at:now,files:ctx.snapshot};
      conv.lastError=null;
      if(conv.messages.length>LIMITS.keptMessages){const drop=conv.messages.length-LIMITS.keptMessages;conv.messages.splice(0,drop);conv.summary.coversThrough=Math.max(0,conv.summary.coversThrough-drop);}
      save(conv);
      return {projectId:p.projectId,reply:parsed.reply,draft:conv.draft&&parsed.draft?summaryOfDraft(conv.draft):null,planParseError:parsed.parseError||null,context:manifest,contextBytes:ctx.bytes,summary:{mode:conv.summary.mode,folded},model:result.model??null,cost:result.cost??null,tokens:result.tokens??null,tools:0,...(result.plannerModelNote?{plannerModelNote:result.plannerModelNote}:{})};
    }catch(error){
      // Keep the failure and the unsent text so a reopened window can show them; the conversation itself is unchanged.
      try{const c=load(p.projectId);c.lastError={code:String(error.message).slice(0,80),at:new Date().toISOString(),message,attachments:Array.isArray(body.attachments)?body.attachments.slice(0,IMAGE.max).map(String):[]};save(c);}catch{}
      throw error;
    }finally{active.delete(p.projectId);inflight.delete(p.projectId);plannerPending.delete(p.projectId);}
  }
  function cancel(body){const p=project(body),c=active.get(p.projectId);if(!c)return {status:'NOTHING_RUNNING'};c.abort();return {status:'CANCELLING'};}
  const summaryOfDraft=d=>({draftId:d.draftId,title:d.title,tasks:d.tasks.map((t,i)=>({n:i+1,...t})),plan:d.plan,createdAt:d.createdAt});

  // ---------- plan confirmation and the .kokora/planner mirror ----------
  function writeMirror(p,conv,{acceptExternal=false}={}){
    const files={'plan.md':planMarkdown({title:conv.plan.title,plan:conv.plan.markdown,tasks:conv.plan.tasks},conv.plan.confirmedAt),'tasks.json':JSON.stringify({schema:1,projectId:p.projectId,revision:conv.plan.revision,title:conv.plan.title,confirmedAt:conv.plan.confirmedAt,tasks:conv.plan.tasks},null,1)};
    const out={},root=projectFile(p.rootPath,'.kokora/planner/plan.md').replace(/plan\.md$/,'');
    // Check every file before writing any of them.
    for(const name of Object.keys(files)){
      const f=path.join(root,name),recorded=conv.mirror[name];
      if(fs.existsSync(f)&&recorded&&sha(fs.readFileSync(f))!==recorded&&!acceptExternal)return {status:'CONFLICT',file:name};
      if(fs.existsSync(f)&&!recorded&&!acceptExternal)return {status:'CONFLICT',file:name,note:'existing file not written by the planner'};
    }
    fs.mkdirSync(root,{recursive:true});
    for(const [name,content] of Object.entries(files)){
      const f=path.join(root,name),tmp=f+'.'+crypto.randomUUID()+'.tmp';
      if(fs.existsSync(f)){const b=path.join(dir(p.projectId),'backups');fs.mkdirSync(b,{recursive:true});fs.copyFileSync(f,path.join(b,Date.now()+'-'+name));}
      try{fs.writeFileSync(tmp,content,{flag:'wx'});fs.renameSync(tmp,f);}finally{fs.rmSync(tmp,{force:true});}
      conv.mirror[name]=sha(fs.readFileSync(f));out[name]=conv.mirror[name];
    }
    return {status:'WRITTEN',files:out};
  }
  async function confirm(body){
    const p=project(body),conv=load(p.projectId);
    if(!conv.draft||conv.draft.draftId!==body.draftId)throw Error('PLANNER_DRAFT_NOT_FOUND');
    if(body.confirmedByUser!==true)throw Error('PLANNER_USER_CONFIRMATION_REQUIRED');
    const now=new Date().toISOString(),d=conv.draft;
    conv.plan={revision:(conv.plan?.revision||0)+1,title:d.title,markdown:d.plan,confirmedAt:now,tasks:d.tasks.map((t,i)=>({taskId:'t'+(i+1),...t,status:'not_started',statusAt:now,history:[{status:'not_started',at:now,source:'user-confirmed-plan'}],link:null}))};
    const mirror=writeMirror(p,conv,{acceptExternal:body.acceptExternal===true});
    if(mirror.status==='CONFLICT'){return {status:'MIRROR_CONFLICT',conflict:mirror,note:'工程内 .kokora/planner 文件已被修改；方案未保存。可确认后覆盖（会先备份）。'};}
    conv.draft=null;save(conv);
    return {status:'SAVED',revision:conv.plan.revision,files:mirror.files,tasks:conv.plan.tasks.length};
  }
  function discardDraft(body){const p=project(body),conv=load(p.projectId);conv.draft=null;save(conv);return {status:'DISCARDED'};}

  // ---------- step status: only user actions and actual execution results move it ----------
  const flow={fill:{from:['not_started','filled','finished_success','finished_failure'],to:'filled'},send:{from:['filled'],to:'sent'},link:{from:['filled','sent'],to:'sent'},accept:{from:['finished_success'],to:'accepted'},reopen:{from:['accepted'],to:'finished_success'}};
  function setStatus(t,status,source,extra={}){const at=new Date().toISOString();t.status=status;t.statusAt=at;t.history.push({status,at,source,...extra});}
  async function updateTask(body){
    const p=project(body),conv=load(p.projectId);
    if(!conv.plan)throw Error('PLANNER_NO_PLAN');
    const t=conv.plan.tasks.find(x=>x.taskId===body.taskId);if(!t)throw Error('PLANNER_TASK_NOT_FOUND');
    const rule=flow[body.action];if(!rule)throw Error('PLANNER_ACTION_UNSUPPORTED'); // "finish" is not a public action
    if(!rule.from.includes(t.status))throw Error('PLANNER_STATUS_TRANSITION_DENIED');
    if(['accept','reopen'].includes(body.action)&&body.confirmedByUser!==true)throw Error('PLANNER_USER_CONFIRMATION_REQUIRED');
    if(body.action==='fill'){t.filledAt=new Date().toISOString();if(t.link)(t.usedTurns??=[]).push(t.link.turnId);t.link=null;} // a re-fill never re-links the turn of an earlier attempt
    if(body.action==='link'&&!body.turnId)throw Error('PLANNER_INVALID_INPUT');
    if(['send','link'].includes(body.action)&&body.turnId)t.link={turnId:String(body.turnId),by:'user'};
    setStatus(t,rule.to,'user:'+body.action);
    return persistPlan(p,conv);
  }
  function persistPlan(p,conv){const mirror=writeMirror(p,conv);save(conv);return {status:'OK',tasks:conv.plan.tasks,mirror:mirror.status,...(mirror.status==='CONFLICT'?{mirrorConflict:mirror}:{})};}
  // Links filled steps to the executor's real user turns (instruction text sent after the fill) and settles linked steps from the
  // Hub's own outcome projection. Never from model text.
  async function reconcile(body){
    const p=project(body),conv=load(p.projectId);
    if(!conv.plan)return {status:'NO_PLAN'};
    if(!conv.plan.tasks.some(t=>['filled','sent'].includes(t.status)))return {status:'UNCHANGED',tasks:conv.plan.tasks}; // nothing is waiting for the executor: no request
    const turns=await src.turns(p,{wantUsers:2}),claimed=new Set(conv.plan.tasks.map(t=>t.link?.turnId).filter(Boolean));let changed=false;
    for(const t of conv.plan.tasks){
      if(['filled','sent'].includes(t.status)&&!t.link){
        const since=Date.parse(t.filledAt||t.statusAt)-2000,want=norm(t.instruction);
        const hit=turns.find(x=>!claimed.has(x.turnId)&&!t.usedTurns?.includes(x.turnId)&&(x.createdAt??0)>=since&&want&&norm(x.request).includes(want));
        if(hit){t.link={turnId:hit.turnId,by:'text-match'};claimed.add(hit.turnId);if(t.status==='filled')setStatus(t,'sent','hub:matched-executor-turn',{turnId:hit.turnId});else t.history.push({status:'sent',at:new Date().toISOString(),source:'hub:matched-executor-turn',turnId:hit.turnId});changed=true;}
      }
      if(t.status==='sent'&&t.link){
        const turn=turns.find(x=>x.turnId===t.link.turnId);
        if(turn?.settled){setStatus(t,turn.status==='completed'?'finished_success':'finished_failure','hub:execution-result',{turnId:turn.turnId,outcome:turn.status,summary:turn.summary&&clip(turn.summary,200)});changed=true;}
      }
    }
    if(changed)persistPlan(p,conv);
    return {status:changed?'UPDATED':'UNCHANGED',tasks:conv.plan.tasks};
  }

  function view(body){
    const p=project(body),c=load(p.projectId);
    return {projectId:p.projectId,busy:plannerPending.has(p.projectId),pending:inflight.get(p.projectId)||null,lastError:c.lastError||null,messages:c.messages.slice(-60).map(({id,role,text,at,context,draftId,attachments})=>({id,role,text,at,context,draftId,attachments})),summary:{text:c.summary.text,mode:c.summary.mode,coversThrough:c.summary.coversThrough},draft:c.draft?summaryOfDraft(c.draft):null,plan:c.plan&&{revision:c.plan.revision,title:c.plan.title,confirmedAt:c.plan.confirmedAt,tasks:c.plan.tasks},files:Object.keys(c.mirror)};
  }
  // Recent user turns of the executor session, for the manual "link to turn" fallback in the planner window. Read-only.
  async function recentTurns(body){const p=project(body),turns=await src.turns(p);return {turns:turns.slice(-10).reverse().map(t=>({turnId:t.turnId,createdAt:t.createdAt,request:clip(t.request,200),status:t.status,label:t.label}))};}
  // The tour's current scene and selection, sent by the user on purpose. Values are re-shaped here, never stored as given.
  function setLive(body){
    const p=project(body),v=body.live,s=x=>typeof x==='string'?x.replace(/[ -]/g,' ').slice(0,300):null,n=x=>Array.isArray(x)&&x.length===2&&x.every(Number.isFinite)?x.map(i=>Math.round(i*10)/10):null;
    if(v==null){liveState.delete(p.projectId);return {ok:true,cleared:true};}
    const scene=s(v.scene);if(!scene||!scene.startsWith('res://'))throw Error('PLANNER_LIVE_SCENE_INVALID');
    const t=v.selection,selection=t&&typeof t==='object'?{type:s(t.type),name:s(t.name),scenePath:scene,nodePath:s(t.nodePath),nodeClass:s(t.nodeClass),texture:s(t.texture),worldPosition:n(t.worldPosition),size:n(t.size),sourceClass:s(t.sourceClass),sourceNote:s(t.sourceNote)}:null;
    liveState.set(p.projectId,{scene,selection,at:Date.now()});return {ok:true,scene,hasSelection:!!selection};
  }
  return {send,cancel,recentTurns,setLive,uploadAttachment,discardAttachment,attachmentData,state:async body=>{const v=view(body);if(v.plan)try{await reconcile(body);return view(body);}catch{}return v;},confirm,discardDraft,updateTask,reconcile};
}
