import React,{useState,useRef,useEffect} from 'react';
import {GlassButton,useDialogFocus} from './glass.jsx';import {Icon} from './components.jsx';import {resumeText} from '../../../../packages/hub/presentation.mjs';
export function ProjectEntry({kind,data,onClose,request,onOpen}){
 const pendingKey='kokora.pending-create:godot-blank-v1:'+kind+':'+String(data.project?.projectId||'welcome');
 const saved=useRef((()=>{try{return JSON.parse(sessionStorage.getItem(pendingKey)||'null');}catch{return null;}})());
 const [name,setName]=useState(saved.current?.name||''),[folder,setFolder]=useState(saved.current?.rootPath||''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[operationId,setOperationId]=useState(saved.current?.operationId||null);
 const attempt=useRef(saved.current),submitting=useRef(false),cancelIntent=useRef(false),ready=data.engine.status==='AVAILABLE';
 useDialogFocus(true,()=>{if(!busy)onClose();});
 const persist=()=>{try{sessionStorage.setItem(pendingKey,JSON.stringify(attempt.current));}catch{}};
 useEffect(()=>{if(!busy||!attempt.current?.operationId)return;let alive=true,timer;const tick=async()=>{try{const v=await request('/hub/project-operation/status?operationId='+encodeURIComponent(attempt.current.operationId));if(alive){if(v.cancelRequested){setStatus('取消已请求，正在完成当前安全步骤；已创建的工程会保留。');return;}const phases={VERIFY_AND_DESTINATION:'正在核验 Godot 与目标目录',CORE_COPY:'正在准备起始场景与必需资源',DEMO_COPY:'正在准备起始场景与必需资源',COPY_READY:'工程文件已准备完成',GODOT_IMPORT:'Godot正在首次导入资源',PROJECT_REGISTRATION:'正在登记独立工程',NATIVE_SESSION:'正在准备原生AI会话',READY:'工程已准备完成'};if(v.status!=='INITIALIZATION_INCOMPLETE')setStatus(v.importResume&&v.phase==='GODOT_IMPORT'?resumeText(v.importResume)+(v.elapsedMs?' · '+Math.round(v.elapsedMs/1000)+'秒':''):(phases[v.phase]||'正在准备工程')+(v.elapsedMs?' · '+Math.round(v.elapsedMs/1000)+'秒':''));}}catch{}if(alive)timer=setTimeout(tick,1000);};timer=setTimeout(tick,500);return()=>{alive=false;clearTimeout(timer);};},[busy,operationId]);
 const submit=async()=>{if(submitting.current)return;submitting.current=true;cancelIntent.current=false;setBusy(true);setStatus('正在检查 Godot 环境…');try{
   await request('/hub/engine/authorize',{action:kind==='create'?'CREATE_BLANK':'IMPORT_PROJECT'});
   if(cancelIntent.current)throw Error('CREATE_CANCELLED');
   let display=name;
   if(kind==='import'){
     const resolved=await request('/hub/project-operation/resolveImport',{rootPath:folder});
     if(resolved.project){await onOpen(resolved.project);return;}
     display=resolved.name;
   }
   if(!attempt.current){attempt.current={operationId:crypto.randomUUID(),name:display,rootPath:folder||undefined,...(kind==='create'?{creatorModel:'godot-blank',initialization:'blank'}:{}),staged:false};persist();setOperationId(attempt.current.operationId);}
   if(kind==='create'&&!attempt.current.staged){setStatus('正在准备独立游戏的起始场景…');await request('/hub/project-operation/stage',attempt.current);attempt.current.staged=true;persist();}
   if(cancelIntent.current)throw Error('CREATE_CANCELLED');
   if(!attempt.current.canvasId){
     const {useCanvasStore}=await import('/src/stores/canvas/use-canvas-store.ts');
     if(!useCanvasStore.persist.hasHydrated())await new Promise(resolve=>{const unsub=useCanvasStore.persist.onFinishHydration(()=>{unsub();resolve();});});
     const canvasId=useCanvasStore.getState().createProject(display),payload=useCanvasStore.getState().projects.find(p=>p.id===canvasId);
     Object.assign(attempt.current,{canvasId,payload});persist();
   }
   if(cancelIntent.current)throw Error('CREATE_CANCELLED');
   setStatus('正在检查工程并恢复原生 AI 会话…');
   const p=await request('/hub/project-operation/'+(kind==='create'?'finish':'importProject'),attempt.current);
   await onOpen(p,kind==='create');sessionStorage.removeItem(pendingKey);attempt.current=null;
 }catch(e){let detail='';try{const s=attempt.current?.operationId?await request('/hub/project-operation/status?operationId='+encodeURIComponent(attempt.current.operationId)):null;if(s?.engineFailure)detail='Godot资源导入未通过（退出码 '+s.engineFailure.exitCode+'）'+(s.engineFailure.attempts>1?'，已自动继续导入 1 次仍未通过。':'。');else if(s?.error)detail=s.error+'。';}catch{}setStatus((safelyCancelled(detail,e)?'准备已取消，已创建的工程保留，可继续准备。':'操作未完成：')+detail+e.message+'。保留当前副本；再次提交会继续同一任务，不重复创建。诊断编号：'+(attempt.current?.operationId||'未分配'));setBusy(false);}finally{submitting.current=false;}};
 const safelyCancelled=(detail,e)=>detail.includes('CREATE_CANCELLED')||e.message==='CREATE_CANCELLED';
 const cancel=async()=>{cancelIntent.current=true;if(!attempt.current?.operationId){setStatus('已请求取消，当前环境检查完成后停止，不会开始创建工程。');return;}try{const v=await request('/hub/project-operation/cancel',{operationId:attempt.current.operationId});setStatus(v.message||'尚未登记的暂存副本已取消。');if(v.cancelled){sessionStorage.removeItem(pendingKey);if(attempt.current)attempt.current.staged=false;}}catch(e){setStatus('取消未完成：'+e.message+'；现有工程保留。');}};
 return <div className="hub-modal-backdrop"><section className="hub-dialog creation-dialog" role="dialog" aria-modal="true" aria-label={kind==='create'?'创建游戏':'打开已有 Godot 工程'}>
  <GlassButton className="dialog-close" disabled={busy} aria-label="关闭工程操作" onClick={onClose}>×</GlassButton>
  <h2>{kind==='create'?'创建新游戏':'打开已有游戏'}</h2><p>{kind==='create'?'为独立的 Godot 游戏取一个名字，从空白工程开始创作。':'选择真实 project.godot 所在目录。已登记工程使用原名称、原路径和原会话。'}</p>
  {kind==='create'?<><label className="entry-field">游戏名称<input aria-label="工程名称" placeholder="例如：月影庭院" disabled={busy||!!attempt.current} value={name} onChange={e=>setName(e.target.value)}/></label>
   <p>创建标准空场景，通过 AI 自由添加角色、玩法与模块。</p>
   <small>Godot {data.engine.version||'未就绪'} · 自动生成安全的新文件夹，不覆盖已有作品或原始示例。</small>
  </>:<label className="entry-field">已有工程目录<input aria-label="工程目录" placeholder="选择已授权游戏工程目录" disabled={busy} value={folder} onChange={e=>setFolder(e.target.value)}/><small>当前登记支持已授权的独立 Godot 工程目录；不会复制或重建工程。</small></label>}
  <div className="hero-actions"><GlassButton className="primary-button" busy={busy} disabled={!ready||(kind==='create'?!name.trim():!folder.trim())} onClick={submit}>{busy?'正在准备工程…':kind==='create'?(attempt.current?'继续准备当前工程':'创建新游戏'):'读取并打开'}</GlassButton><GlassButton className="secondary-button" onClick={busy?cancel:onClose}>{busy?"取消准备":"取消"}</GlassButton></div>
  {status&&<p className="operation-notice" role="status">{status}</p>}
 </section></div>;
}

