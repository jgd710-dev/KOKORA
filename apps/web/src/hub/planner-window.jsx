import {readLibraryPreference} from '../../../../packages/hub/library-preferences.mjs';
import React,{useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {GlassButton} from './glass.jsx';
import {STATUS_TEXT,contextLine,contextSummary,errorText,fillThroughMain,stepActions,turnLabel,checkImageFile,copyText,IMAGE_LIMITS} from '../../../../packages/hub/planner-window-model.mjs';
import {emptyQuickStart,quickStartMessage,genres,tasks,plannerModules,parameterDefinitions,mechanismPresets,selectedParameters,recommendedGenre,recommendedModules} from '../../../../packages/hub/planner-quickstart.mjs';
import './planner-window.css';
const base='http://127.0.0.1:19351';
// Default transport for the real planner window. The desktop build maps the fixed port to the same-origin proxy.
export async function plannerRequest(route,body,options={}){
  const r=await fetch(base+route,{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined,signal:options.signal});
  const v=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(Error(v.message||v.error||'HUB_REQUEST_FAILED'),{code:v.error});
  return v;
}
function ContextList({items}){
  if(!items?.length)return null;
  return <details className="pw-context"><summary>{contextSummary(items)}</summary><ul>{items.map(i=>{const l=contextLine(i);return <li key={i.id} className={'pw-tone-'+l.tone}>{l.text}</li>;})}</ul></details>;
}
function Message({m}){
  return <article className={'pw-message pw-'+m.role} aria-label={m.role==='user'?'我':'策划师'}>
    <header>{m.role==='user'?'我':'策划师'}<time>{new Date(m.at).toLocaleTimeString('zh-CN',{hour12:false})}</time></header>
    <p>{m.text}</p>
    {m.attachments?.length>0&&<small className="pw-note">{m.attachments.map(a=>'[图片：'+a.name+']').join(' ')}</small>}
    {m.role==='assistant'&&<ContextList items={m.context}/>}
    {m.draftId&&<small className="pw-note">这条回复附带了一份方案草稿，见“方案与步骤”。</small>}
  </article>;
}
function QuickStart({disabled,onSend}){
  const [d,setD]=useState(emptyQuickStart),[error,setError]=useState('');
  const field=(k,v)=>setD(o=>({...o,[k]:v}));
  const genre=d.genre||recommendedGenre(d.description),modules=recommendedModules({...d,genre});
  const params=selectedParameters(d.moduleIds);
  return <details className="pw-quick"><summary>快速开场（可选）</summary>
    <p className="pw-help">选好类型、任务和玩法，会整理成一条开场消息发给策划师；之后和普通对话一样讨论，不会出现单独的结果页。</p>
    <div className="pw-grid">
      <label>游戏类型<select value={d.genre} onChange={e=>field('genre',e.target.value)}><option value="">由策划师判断</option>{genres.map(g=><option key={g.id} value={g.id}>{g.label}</option>)}</select></label>
      <label>任务类型<select value={d.task} onChange={e=>field('task',e.target.value)}><option value="">由策划师判断</option>{tasks.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select></label>
      {d.task==='new-level'&&<label>新关卡名称<input value={d.newLevelName} onChange={e=>field('newLevelName',e.target.value)} placeholder="可留空"/></label>}
      <label>玩法预设<select value={d.mechanismPreset} onChange={e=>field('mechanismPreset',e.target.value)}><option value="">不预设</option>{mechanismPresets.filter(p=>p.id!=='unsure').map(p=><option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
    </div>
    {d.mechanismPreset==='custom'&&<label className="pw-block">自定义玩法<input value={d.mechanism} onChange={e=>field('mechanism',e.target.value)}/></label>}
    <fieldset><legend>涉及模块（可不选）</legend><div className="pw-modules">{plannerModules.map(m=><label key={m.id} className={modules.includes(m.id)?'pw-recommended':''}><input type="checkbox" checked={d.moduleIds.includes(m.id)} onChange={e=>field('moduleIds',e.target.checked?[...d.moduleIds,m.id]:d.moduleIds.filter(x=>x!==m.id))}/>{m.label}</label>)}</div></fieldset>
    {params.length>0&&<div className="pw-grid">{params.map(id=><label key={id}>{parameterDefinitions[id][0]}<input value={d.parameters[id]||''} onChange={e=>field('parameters',{...d.parameters,[id]:e.target.value})} placeholder="可留空"/></label>)}</div>}
    <label className="pw-block">我的具体要求<textarea rows={3} value={d.description} onChange={e=>field('description',e.target.value)} placeholder="用自己的话描述想实现的游戏效果"/></label>
    {error&&<p role="alert" className="pw-error">{error}</p>}
    <GlassButton disabled={disabled} onClick={()=>{try{setError('');onSend(quickStartMessage(d));setD(emptyQuickStart());}catch(e){setError(e.message==='PLANNER_QUICKSTART_EMPTY'?'请至少选择一项或写下要求。':e.message);}}}>作为开场消息发送</GlassButton>
  </details>;
}
function Steps({plan,projectId,api,desktop,executing,onChanged,setNotice,setError}){
  const [busy,setBusy]=useState(''),[replaceFor,setReplaceFor]=useState(null),[picker,setPicker]=useState(null),[expanded,setExpanded]=useState({});
  const identity=useRef(null);identity.current=plan.__identity;
  const act=useCallback(async(taskId,action,extra={})=>{await api('/hub/planner/task',{...identity.current,taskId,action,...extra});await onChanged();},[api,onChanged]);
  const fill=async(t,mode='if-empty')=>{
    setBusy(t.taskId);setError('');setReplaceFor(null);
    try{
      const r=await fillThroughMain({desktop,projectId,task:t,mode,markFilled:()=>act(t.taskId,'fill')});
      if(r.state==='filled')setNotice(r.receipt.executing?'已填入。AI 正在执行，这条指令不会自动发送；需要时请在执行框里自行发送。':'已填入执行框，请检查后自行发送。尚未执行。');
      else if(r.state==='ask-replace')setReplaceFor({task:t,length:r.receipt.length});
      else setError(r.message);
    }catch(e){setError(errorText(e));}finally{setBusy('');}
  };
  const openPicker=async t=>{setError('');try{setPicker({task:t,turns:(await api('/hub/planner/turns',identity.current)).turns});}catch(e){setError(errorText(e));}};
  return <ol className="pw-steps">{plan.tasks.map((t,i)=>{const actions=stepActions(t);return <li key={t.taskId} className={'pw-step pw-status-'+t.status}>
    <header><b>{i+1}. {t.title}</b><span className="pw-badge" data-status={t.status}>{STATUS_TEXT[t.status]}</span>{executing&&['filled','sent'].includes(t.status)&&<span className="pw-badge pw-running">执行中</span>}</header>
    <p className="pw-accept">验收：{t.acceptance}</p>
    <button className="pw-link" onClick={()=>setExpanded(o=>({...o,[t.taskId]:!o[t.taskId]}))}>{expanded[t.taskId]?'收起指令':'查看指令'}</button>
    {expanded[t.taskId]&&<pre className="pw-instruction">{t.instruction}</pre>}
    {t.link&&<small className="pw-note">已关联执行回合 {String(t.link.turnId).slice(-8)}（{t.link.by==='user'?'手动':'文本匹配'}）</small>}
    {t.status==='finished_failure'&&<small className="pw-error">执行结果为失败或未完成，不能直接验收；可修改后重新填入。</small>}
    <div className="pw-actions">
      {actions.includes('fill')&&<GlassButton busy={busy===t.taskId} onClick={()=>fill(t)}>填入执行框</GlassButton>}
      {actions.includes('refill')&&<GlassButton busy={busy===t.taskId} onClick={()=>fill(t)}>重新填入</GlassButton>}
      <GlassButton className="secondary-button" onClick={async()=>{if(await copyText(t.instruction)){setError('');setNotice('已复制这一步的提示词，步骤状态没有改变。');}else setError('复制失败，请在“查看指令”里手动选择复制。');}}>复制</GlassButton>
      {actions.includes('link')&&<GlassButton className="secondary-button" onClick={()=>openPicker(t)}>关联到回合</GlassButton>}
      {actions.includes('accept')&&<GlassButton onClick={()=>act(t.taskId,'accept',{confirmedByUser:true}).catch(e=>setError(errorText(e)))}>验收</GlassButton>}
      {actions.includes('reopen')&&<GlassButton className="secondary-button" onClick={()=>act(t.taskId,'reopen',{confirmedByUser:true}).catch(e=>setError(errorText(e)))}>重新打开</GlassButton>}
    </div>
    {replaceFor?.task.taskId===t.taskId&&<div className="pw-confirm" role="alertdialog" aria-label="替换执行框内容"><p>执行框里已有 {replaceFor.length??'若干'} 个字符的内容。要用这一步的指令替换它吗？被替换的内容无法恢复。</p><GlassButton onClick={()=>fill(t,'replace')}>替换</GlassButton><GlassButton className="secondary-button" onClick={()=>setReplaceFor(null)}>取消</GlassButton></div>}
    {picker?.task.taskId===t.taskId&&<div className="pw-picker" role="dialog" aria-label="关联到回合"><p>选择你已经发送的那条执行任务：</p>{picker.turns.length===0&&<p className="pw-help">还没有可选的执行回合。</p>}<ul>{picker.turns.map(x=><li key={x.turnId}><button onClick={async()=>{setPicker(null);try{await act(t.taskId,'link',{turnId:x.turnId});}catch(e){setError(errorText(e));}}}>{turnLabel(x)}</button></li>)}</ul><GlassButton className="text-button" onClick={()=>setPicker(null)}>关闭</GlassButton></div>}
  </li>;})}</ol>;
}
// The pack picked in the library (same browser preference the AI's own context uses); sent read-only so the planner's capability summary can name it.
function selectedLibraryPack(){try{const p=readLibraryPreference(localStorage);return p.packageId&&p.version?{libraryPackage:{packageId:p.packageId,version:p.version}}:{};}catch{return {};}}
export function PlannerWindow({projectId,api=plannerRequest,desktop=typeof window!=='undefined'?window.kokoraPlannerDesktop:undefined,pollMs=4000}){
  const [project,setProject]=useState(null),[view,setView]=useState(null),[tab,setTab]=useState('chat'),[text,setText]=useState(''),[sending,setSending]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[executing,setExecuting]=useState(false),[win,setWin]=useState(null),[conflict,setConflict]=useState(null),[overwrite,setOverwrite]=useState(false);
  const [outbox,setOutbox]=useState(null); // R6c: the message being sent or that failed (see send below)
  const identity=project&&{project:{projectId:project.projectId,rootPath:project.rootPath,canvasId:project.canvasId,executorSessionId:project.executorSessionId}};
  const idRef=useRef(null);idRef.current=identity;const live=useRef(true);const listRef=useRef(null);
  const load=useCallback(async()=>{if(!idRef.current)return;try{setView(await api('/hub/planner/state',idRef.current));}catch(e){setError(errorText(e));}},[api]);
  useEffect(()=>{live.current=true;(async()=>{try{const p=await api('/hub/project/'+encodeURIComponent(projectId));setProject(p);document.title='AI游戏策划师 · '+(p.name||projectId);}catch(e){setError(errorText(e));}})();desktop?.windowState?.().then(setWin).catch(()=>{});return()=>{live.current=false;};},[projectId]);
  useEffect(()=>{if(project)void load();},[project]);
  // Poll while something can change without this window doing it: a reply in flight after a reopen, steps waiting for the executor, the AI task state.
  useEffect(()=>{if(!project)return;const t=setInterval(async()=>{await load();try{const s=await api('/hub/task-status?projectId='+encodeURIComponent(projectId)+'&sessionId='+encodeURIComponent(project.executorSessionId));if(live.current)setExecuting(!!s.active);}catch{}},pollMs);return()=>clearInterval(t);},[project,load,api,pollMs]);
  // Scroll to the newest line after layout (a just-sent message and the thinking line must be in view at once).
  useLayoutEffect(()=>{const el=listRef.current;if(!el)return;el.scrollTop=el.scrollHeight;const f=requestAnimationFrame(()=>{el.scrollTop=el.scrollHeight;});return()=>cancelAnimationFrame(f);},[view?.messages?.length,outbox,view?.busy,sending]);
  const waiting=sending||view?.busy;
  // Pending images: uploaded to the Hub state directory first (never the project); a failed send keeps text and images so nothing is lost silently.
  const [atts,setAtts]=useState([]),[dragging,setDragging]=useState(false),fileInput=useRef(null);
  const seenHint=()=>{try{return localStorage.getItem('kokora-planner-image-hint')==='1';}catch{return false;}};
  const addFiles=async files=>{
    if(!identity)return;
    let count=atts.length;setError('');
    for(const file of files){
      const code=checkImageFile(file,count);if(code){setError(errorText({code}));continue;}
      try{
        const dataUrl=await new Promise((res,rej)=>{const r=new FileReader();r.onload=()=>res(r.result);r.onerror=()=>rej(Error('read'));r.readAsDataURL(file);});
        const meta=await api('/hub/planner/attachment',{...identity,name:file.name||'image',dataUrl});
        setAtts(old=>[...old,{...meta,preview:dataUrl}]);count++;
      }catch(e){setError(errorText(e));}
    }
  };
  // Screenshot of the connected tour (overlay hidden), attached like any other image and subject to the same image rules.
  const [tourShot,setTourShot]=useState(false),[tour,setTour]=useState({connected:false,projectId:null});
  useEffect(()=>{const d=window.kokoraPlannerDesktop;if(!d?.tour)return;let on=true;d.tour().then(v=>{if(on)setTour(v);}).catch(()=>{});const off=d.onTour?.(v=>setTour(v));return()=>{on=false;off?.();};},[]);
  const captureTour=async()=>{
    if(!identity||!window.kokoraPlannerDesktop?.screenshot)return;setError('');setTourShot(true);
    try{
      const r=await window.kokoraPlannerDesktop.screenshot();
      if(!r?.ok){setError(r?.code==='TOUR_NOT_CONNECTED'?'游戏画面没有连接，请先在主窗口进入巡览。':'截图失败：'+(r?.message||r?.code||'未知原因'));return;}
      const meta=await api('/hub/planner/attachment',{...identity,name:'游戏画面.png',dataUrl:r.dataUrl});
      setAtts(old=>[...old,{...meta,preview:r.dataUrl}]);
    }catch(e){setError(errorText(e));}finally{setTourShot(false);}
  };
  const removeAtt=async a=>{setAtts(old=>old.filter(x=>x.id!==a.id));try{await api('/hub/planner/attachment/discard',{...identity,id:a.id});}catch{}};
  // R6c: the message being sent. It appears in the conversation the moment 发送 is pressed (input cleared, "thinking" with cancel); the reply
  // replaces it when it arrives. On failure it stays as "发送失败" with 重试 / 放回输入框, text and images intact.
  const imagesOf=async ids=>{const back=[];for(const id of ids||[]){try{const d=await api('/hub/planner/attachment/data',{...identity,id});back.push({id,name:d.name,mime:d.mime,bytes:0,preview:d.dataUrl});}catch{}}return back;};
  // After a reopen: a message that did not go through comes back as a failed message (text and stored images), never silently dropped.
  useEffect(()=>{const le=view?.lastError;if(!le?.message||outbox||view.busy||!identity)return;let live2=true;(async()=>{const back=await imagesOf(le.attachments);if(live2)setOutbox(o=>o||{text:le.message,atts:back,status:'failed',code:le.code});})();return()=>{live2=false;};},[view?.lastError?.at]);
  const send=async(message,images=atts)=>{
    if(!identity||!message.trim()||waiting)return;
    const item={text:message,atts:images,status:'sending'};
    setError('');setSending(true);setOutbox(item);setText('');setAtts([]);
    try{const r=await api('/hub/planner/message',{...identity,message,attachments:images.map(a=>a.id),...selectedLibraryPack()});if(images.length){try{localStorage.setItem('kokora-planner-image-hint','1');}catch{}}await load();setOutbox(null);if(r.plannerModelNote)setNotice(r.plannerModelNote);if(r.draft)setTab('plan');}
    catch(e){setOutbox({...item,status:'failed',code:e.code||e.message});await load();}
    finally{setSending(false);}
  };
  const retry=()=>{if(outbox)void send(outbox.text,outbox.atts);};
  const editBack=()=>{if(!outbox)return;setText(outbox.text);setAtts(outbox.atts);setOutbox(null);};
  const cancelReply=()=>api('/hub/planner/cancel',idRef.current).catch(e=>setError(errorText(e)));
  // The message shown as pending: our own outbox, or (reopened window, request still running) the one the Hub reports in flight.
  const shown=outbox||(view?.busy&&view?.pending?{text:view.pending.text,atts:(view.pending.attachments||[]).map(id=>({id,name:'图片'})),status:'sending'}:null);
  const confirm=async(accept=false)=>{
    setError('');setConflict(null);setOverwrite(false);
    try{const r=await api('/hub/planner/confirm',{...identity,draftId:view.draft.draftId,confirmedByUser:true,...(accept?{acceptExternal:true}:{})});
      if(r.status==='MIRROR_CONFLICT')setConflict(r.conflict);else{setNotice('方案已保存到工程的 .kokora/planner/。');await load();}
    }catch(e){setError(errorText(e));}
  };
  if(!project)return <div className="hub planner-window"><p role="status" className="pw-help">{error||'正在读取工程…'}</p></div>;
  const plan=view?.plan&&{...view.plan,__identity:identity};
  return <div className={'hub planner-window'+(dragging?' pw-dragging':'')} onDragOver={e=>{e.preventDefault();setDragging(true);}} onDragLeave={e=>{if(e.currentTarget===e.target)setDragging(false);}} onDrop={e=>{e.preventDefault();setDragging(false);const files=[...e.dataTransfer.files].filter(f=>f.type.startsWith('image/'));if(files.length)void addFiles(files);else if(e.dataTransfer.files.length)setError(errorText({code:'PLANNER_IMAGE_INVALID'}));}}>
    <header className="pw-head"><div><h1>AI游戏策划师</h1><small>{project.name}</small></div>
      <div className="pw-window-controls">{executing&&<span className="pw-badge pw-running" role="status">AI 执行中</span>}
        {win&&<><label title="窗口不透明度">透明度<input type="range" min={Math.round(win.min*100)} max={Math.round(win.max*100)} value={Math.round(win.opacity*100)} onChange={e=>desktop.windowState({opacity:Number(e.target.value)/100}).then(setWin)}/></label><label><input type="checkbox" checked={win.alwaysOnTop} onChange={e=>desktop.windowState({alwaysOnTop:e.target.checked}).then(setWin)}/>置顶</label></>}</div></header>
    <nav className="pw-tabs" role="tablist"><button role="tab" aria-selected={tab==='chat'} onClick={()=>setTab('chat')}>对话</button><button role="tab" aria-selected={tab==='plan'} onClick={()=>setTab('plan')}>方案与步骤{(view?.draft||plan)&&<i className="pw-dot" aria-label={view?.draft?'有新草稿':'有方案'}/>}</button></nav>
    {error&&<p role="alert" className="pw-error">{error}</p>}{notice&&<p role="status" className="pw-notice">{notice}</p>}
    {tab==='chat'&&<section className="pw-chat" aria-label="对话">
      <div className="pw-list" ref={listRef}>{view?.summary?.text&&<details className="pw-summary"><summary>更早的对话已压缩为摘要</summary><p>{view.summary.text}</p></details>}
        {!view?.messages?.length&&<p className="pw-help">和策划师聊聊你想做的游戏。它读不到你的文件，只会用下面“已带上”列出的信息；它不会运行任何东西，也不会自行发送任务。</p>}
        {view?.messages?.map(m=><Message key={m.id} m={m}/>)}
        {shown&&<article className={'pw-message pw-user pw-outbox is-'+shown.status} aria-label="我（等待回复）"><header>我<span className="pw-outbox-state">{shown.status==='failed'?(shown.code==='PLANNER_CANCELLED'?'已取消':'发送失败'):'已发送'}</span></header><p>{shown.text}</p>{shown.atts?.length>0&&<small className="pw-note">{shown.atts.map(a=>'[图片：'+a.name+']').join(' ')}</small>}{shown.status==='failed'&&<><p className="pw-error" role="alert">{shown.code==='PLANNER_CANCELLED'?'已取消。原文还在，可以重试或放回输入框修改。':errorText({code:shown.code})}</p><div className="pw-outbox-actions"><GlassButton className="secondary-button" disabled={!!waiting} onClick={retry}>重试</GlassButton><GlassButton className="secondary-button" disabled={!!waiting} onClick={editBack}>放回输入框</GlassButton></div></>}</article>}
        {waiting&&<p role="status" className="pw-waiting"><span className="button-spinner"/>思考中…{view?.busy&&!sending?'（上一条请求仍在进行，关闭窗口不会取消它）':''}<GlassButton className="secondary-button" onClick={cancelReply}>取消</GlassButton></p>}</div>
      {view?.lastError&&!waiting&&!outbox&&<p className="pw-error" role="alert">上一条消息没有成功：{errorText({code:view.lastError.code})}</p>}
      <QuickStart disabled={!!waiting} onSend={send}/>
      <form className="pw-input" onSubmit={e=>{e.preventDefault();void send(text);}}>
        {atts.length>0&&<div className="pw-thumbs" aria-label="待发送的图片">{atts.map(a=><figure key={a.id}><img src={a.preview} alt={a.name}/><figcaption title={a.name}>{a.name}</figcaption><button type="button" aria-label={'移除图片 '+a.name} onClick={()=>removeAtt(a)}>×</button></figure>)}</div>}
        {atts.length>0&&!seenHint()&&<p className="pw-help" role="note">图片会发送给当前模型服务商。</p>}
        <textarea aria-label="给策划师的消息" rows={3} value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();void send(text);}}} onPaste={e=>{const files=[...(e.clipboardData?.files||[])].filter(f=>f.type.startsWith('image/'));if(files.length){e.preventDefault();void addFiles(files);}}} placeholder="输入消息，可粘贴截图，Ctrl+Enter 发送" disabled={!!waiting}/>
        <input ref={fileInput} type="file" accept={IMAGE_LIMITS.types.join(',')} multiple hidden onChange={e=>{void addFiles([...e.target.files]);e.target.value='';}}/>
        <div className="pw-actions"><GlassButton type="button" className="secondary-button" disabled={!!waiting||atts.length>=IMAGE_LIMITS.max} onClick={()=>fileInput.current?.click()}>添加图片</GlassButton>{window.kokoraPlannerDesktop?.screenshot&&tour.connected&&tour.projectId===project?.projectId&&<GlassButton type="button" className="secondary-button" disabled={!!waiting||tourShot||atts.length>=IMAGE_LIMITS.max} onClick={captureTour}>截取当前画面</GlassButton>}<GlassButton disabled={!!waiting||!text.trim()} onClick={()=>send(text)}>发送</GlassButton></div>
      </form></section>}
    {tab==='plan'&&<section className="pw-plan" aria-label="方案与步骤">
      {view?.draft&&<div className="pw-draft"><h2>草稿：{view.draft.title}</h2><p className="pw-help">这只是草稿，确认之前不会写入你的工程。</p>
        <pre className="pw-plan-text">{view.draft.plan}</pre>
        <ol className="pw-draft-steps">{view.draft.tasks.map(t=><li key={t.n}><b>{t.title}</b><p>{t.instruction}</p><small>验收：{t.acceptance}</small><div><button className="pw-link" onClick={async()=>{if(await copyText(t.instruction)){setError('');setNotice('已复制这一步的提示词。');}else setError('复制失败，请手动选择复制。');}}>复制</button></div></li>)}</ol>
        {conflict&&<div className="pw-conflict" role="alert"><b>没有保存：工程里的 .kokora/planner/{conflict.file} 已被修改过（或不是策划师写入的）。</b><p>为避免覆盖你或 AI 的修改，什么都没有写。如果确认要用这份草稿替换，旧文件会先备份到 Hub 状态目录。</p>
          {!overwrite?<GlassButton className="secondary-button" onClick={()=>setOverwrite(true)}>覆盖（会备份旧文件）</GlassButton>:<div className="pw-confirm"><p>确定覆盖吗？</p><GlassButton onClick={()=>confirm(true)}>确定覆盖</GlassButton><GlassButton className="secondary-button" onClick={()=>setOverwrite(false)}>取消</GlassButton></div>}</div>}
        <div className="pw-actions"><GlassButton onClick={()=>confirm(false)}>确认保存</GlassButton><GlassButton className="secondary-button" onClick={async()=>{setConflict(null);try{await api('/hub/planner/draft/discard',idRef.current);await load();}catch(e){setError(errorText(e));}}}>丢弃</GlassButton></div></div>}
      {plan&&<div className="pw-saved"><h2>{plan.title}<small>第 {plan.revision} 版</small></h2><Steps plan={plan} projectId={projectId} api={api} desktop={desktop} executing={executing} onChanged={load} setNotice={setNotice} setError={setError}/></div>}
      {!view?.draft&&!plan&&<p className="pw-help">还没有方案。在“对话”里让策划师整理方案，草稿会出现在这里，由你确认后才保存。</p>}
    </section>}
  </div>;
}
