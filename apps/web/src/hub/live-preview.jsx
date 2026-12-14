import {countRender} from '../../../../packages/hub/performance-observer.mjs';
import React,{useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {createPortal} from 'react-dom';
import {useAgentStore} from '/src/stores/use-agent-store.ts';
import {appendReference,editsText} from '../../../../packages/hub/tour-reference.mjs';
import {liveLayout,resizePlan,fitPicture,basePicture} from '../../../../packages/hub/live-layout.mjs';
const desktop=()=>window.kokoraHubDesktop;
// A render error inside the live preview must not take the whole Hub page down (React unmounts the tree on an uncaught render error): show one line and log it.
export class LivePreview extends React.Component{
 constructor(props){super(props);this.state={error:null};}
 static getDerivedStateFromError(error){return {error};}
 componentDidCatch(error){
  const message=String(error&&error.message||error).slice(0,200);
  try{console.error('[LivePreview] render error: '+message);}catch{}
  try{desktop()?.livePreview?.({action:'trace',traceId:crypto.randomUUID(),stage:'render-error',error:message,rendererMonoMs:performance.now(),rendererTimeOrigin:performance.timeOrigin,durationMs:0,visible:true})?.catch?.(()=>{});}catch{}
 }
 render(){
  if(this.state.error)return <div className="p4-r3-live-frame" role="alert" hidden={this.props.active===false}><p className="p4-error">实时交互暂时无法显示：{String(this.state.error&&this.state.error.message||this.state.error).slice(0,160)}。其他页面不受影响；可以重试，或重启软件。<button className="secondary-button" type="button" onClick={()=>this.setState({error:null})}>重试</button></p></div>;
  return <LivePreviewInner {...this.props}/>;
 }
}
function LivePreviewInner({project,scene,active=true,toolbarHost,startTrace,onPanorama}){countRender('Live');
 const region=useRef(),fitEl=useRef(),visible=useRef(false),[state,setState]=useState({phase:'idle'}),[error,setError]=useState('');
 const [controlBusy,setControlBusy]=useState(false),[notice,setNotice]=useState('');
 const [picking,setPicking]=useState(false);useEffect(()=>{if(typeof state.picking==='boolean')setPicking(state.picking);if(['stopped','preparing'].includes(state.phase))setPicking(false);},[state.phase,state.picking]);
 // ---- R6: editing the scene from the view mode (staging lives in the game; saving goes through the Hub's file queue) ----
 const aiBusy=useAgentStore(s=>s.sending||s.waiting||!!s.pendingApprovals.length);
 const edit=state.edit||{},dirty=edit.dirty||0;
 const [more,setMore]=useState(false),focusOn=useSyncExternalStore(liveLayout.subscribe,liveLayout.preferred);
 // Success notices fade after about 3 s (a little longer for a long sentence); errors stay until dismissed. Notices from elsewhere in the Hub (e.g. "已交给策划师") arrive through the layout store so they never take page space.
 useEffect(()=>{if(!notice)return;const t=setTimeout(()=>setNotice(''),Math.min(6000,3000+Math.max(0,notice.length-20)*60));return()=>clearTimeout(t);},[notice]);
 useEffect(()=>liveLayout.onToast(text=>setNotice(text)),[]);
 const [targetEdit,setTargetEdit]=useState(null),[saveInfo,setSaveInfo]=useState({available:false}),[conflict,setConflict]=useState(false);
 const [wiringFile,setWiringFile]=useState(0);
 // P4a: objects placed from the build tray whose mechanism is still to be wired. Counted from the saved scene file (also after the preview is closed); the task text only goes into the input box, never sent.
 useEffect(()=>{let live=true;if(dirty>0)return;desktop()?.livePreview?.({action:'wiring-status'})?.then(r=>{if(live)setWiringFile(r?.ok?r.count:0);}).catch(()=>{});return()=>{live=false;};},[state.phase,dirty,saveInfo.record?.id]);
 const fillWiring=async only=>{try{const r=await desktop().livePreview({action:'wiring-task',...(typeof only==='string'&&only?{only}:{})});if(!r?.ok||!r.text){setNotice(r?.message||'没有读到待接线的物件。');return;}const s=useAgentStore.getState(),next=appendReference(s.prompt,r.text);if(next===null){liveLayout.setComposerExpanded(true);setNotice('接线说明已在输入框末尾，已展开编辑区。');return;}s.setAgentState({prompt:next});liveLayout.setComposerExpanded(true);setNotice('已把接线说明填入输入框，未发送；光标已在第一个“用途说明”，可直接改写。');}catch(e){setNotice('填入失败：'+e.message);}};
 useEffect(()=>desktop()?.onGameTarget?.(v=>setTargetEdit(v.phase==='selected'?{...(v.edit||{}),id:v.target?.id}:null)),[]);
 useEffect(()=>{if(state.phase!=='window'||!state.controlAvailable)return;void desktop().livePreview({action:'edit-lock',enabled:aiBusy}).catch(()=>{});},[aiBusy,state.phase,state.controlAvailable]);
 const refreshSave=async()=>{try{setSaveInfo(await desktop().livePreview({action:'edit-save-status'}));}catch{}};
 useEffect(()=>{if(state.viewMode===true&&state.phase==='window')void refreshSave();},[state.viewMode,state.phase]);
 const guard=fn=>{if(dirty>0&&!window.confirm('画面里有 '+dirty+' 处未保存的修改，继续会丢失。确定要继续吗？'))return;fn();};
 const reasonFor=()=>aiBusy?'AI 正在执行，暂时不能修改；等它结束后再改。':targetEdit&&targetEdit.ok===false?targetEdit.reason:!edit.sel?'先在画面里点选一个物体。':'';
 const canEdit=!aiBusy&&targetEdit?.ok===true&&!!edit.sel;
 const saveEdits=async()=>{
  if(controlBusy||dirty===0)return false;setControlBusy(true);setError('');setNotice('');
  try{
   const pre=await desktop().livePreview({action:'edit-save-precheck'});
   if(pre.editorOpen&&!window.confirm('检测到 Godot 编辑器正打开这个工程。保存后请在编辑器里选择“重新加载”，否则编辑器之后保存会覆盖这次修改。仍然保存吗？'))return false;
   const r=await desktop().livePreview({action:'edit-save'});
   if(r.ok){setNotice(r.message);setConflict(false);void refreshSave();return true;}
   setError(r.message||'保存失败。');setConflict(['FILE_CHANGED','VALUE_CHANGED','FILE_CHANGED_DURING_SAVE'].includes(r.code));return false;
  }catch(e){setError(e.message);return false;}finally{setControlBusy(false);}
 };
 // "让 AI 接线" (toolbar button, or one object's "线" badge in the game): with unsaved changes the same save as the 保存 button runs first (backup + rollback);
 // the task text is filled into the input box only after that save succeeded, never sent. On a failed save nothing is filled and the reason shows in the tip bar.
 const wireWithAi=async only=>{
  if(controlBusy||aiBusy)return;
  if(dirty>0&&!(await saveEdits()))return;
  await fillWiring(only);
 };
 const lastWiringRequest=useRef(0);
 useEffect(()=>{const q=state.wiringRequest;if(!q||q.at===lastWiringRequest.current)return;lastWiringRequest.current=q.at;void wireWithAi(q.name);},[state.wiringRequest?.at]);
 const undoSave=async()=>{
  if(controlBusy||!saveInfo.available)return;
  if(dirty>0&&!window.confirm('画面里还有 '+dirty+' 处未保存的修改；撤销上次保存会重新载入画面，这些修改会丢失。继续吗？'))return;
  setControlBusy(true);setError('');setNotice('');
  try{const r=await desktop().livePreview({action:'edit-undo-save'});if(!r.ok){setError(r.message||'撤销失败。');return;}setNotice(r.message);setConflict(false);setControlBusy(false);await command('restart');}
  catch(e){setError(e.message);}finally{setControlBusy(false);}
 };
 const handOff=async()=>{
  try{const r=await desktop().livePreview({action:'edit-ops'});if(!r.ok||!r.ops?.length)return;const s=useAgentStore.getState(),next=appendReference(s.prompt,editsText(r.scene,r.ops));if(next!==null)s.setAgentState({prompt:next});setNotice('已把这些修改的描述追加到输入框，未发送；也可以点“放弃修改”。');}catch(e){setError(e.message);}
 };
 const command=async (action,extra={})=>{if(controlBusy&&action!=='stop')return;setControlBusy(true);setError('');setNotice('');try{const result=await api({action,project,sceneId:scene.id,...extra});if(['reset','locate-mode','mark-position','game-action','view-mode','view-camera-reset','edit-op','edit-select-instance'].includes(action)){if(!result.ok)throw Error(result.message);setNotice(result.message);if(action==='locate-mode')setPicking(result.enabled);if(action==='view-mode')setState(old=>({...old,viewMode:result.mode==='view'}));}else if(action==='stop'){setState({phase:'stopped',message:'预览已停止。'});}else setState(result);}catch(e){setError(e.message);}finally{setControlBusy(false);}};
 const api=async value=>{try{return await desktop().livePreview(value);}catch(e){setError(e.message);throw e;}};
 useEffect(()=>desktop()?.onLivePreview(setState),[]);
 useLayoutEffect(()=>{
  const el=region.current;let frame,disposed=false,last='',sent=null,sentTime=0,pending=null,timer=0;
  const post=value=>{clearTimeout(timer);timer=0;pending=null;const key=JSON.stringify(value);if(key===last)return;last=key;sent=value;sentTime=performance.now();return desktop().livePreview(value).catch(e=>{last='';setError(e.message);throw e;});};
  if(!active){visible.current=false;void desktop().livePreview({action:'visibility',visible:false}).catch(e=>setError(e.message));return;}
  const update=()=>{if(disposed)return;const r=el.getBoundingClientRect(),main=el.closest('main')?.getBoundingClientRect();
   const blocked=document.querySelector('.hub-store-open')||[...document.querySelectorAll('[role="dialog"],[aria-modal="true"],.hub-modal-backdrop,.inspiration-dialog,.hub-drawer,.ant-dropdown:not(.ant-dropdown-hidden),.ant-select-dropdown:not(.ant-select-dropdown-hidden),[data-radix-popper-content-wrapper]')].some(n=>n.getClientRects().length);
   // Fit the picture into the free space (shared rule, see fitPicture): the execution box narrows the page, the task editor covers the bottom.
   const mainRight=main?Math.max(0,innerWidth-main.right):0,editor=document.querySelector('.hub[data-composer-expanded] .hub-native>div:has([contenteditable])'),coverTop=editor?editor.getBoundingClientRect().top-8:null;
   const fit=fitPicture({region:[r.left,r.top,r.width,r.height],mainRight,coverTop}),fr={left:fit[0],top:fit[1],width:fit[2],height:fit[3]};
   if(fitEl.current){const css='left:'+(fit[0]-r.left)+'px;top:'+(fit[1]-r.top)+'px;width:'+fit[2]+'px;height:'+fit[3]+'px';if(fitEl.current.dataset.fit!==css){fitEl.current.dataset.fit=css;fitEl.current.style.cssText=css;}}
   const fits=fr.width>100&&fr.height>100&&r.width>100&&r.height>100&&r.left>=0&&r.top>=Math.max(0,main?.top||0)&&r.right<=innerWidth+1&&r.bottom<=Math.min(innerHeight,main?.bottom||innerHeight)+1;
   const next=!!fits&&!blocked&&!document.hidden;
   // The native container is placed from these measured values only (rect after layout x the window's real devicePixelRatio, from the web
   // contents' own origin); guardCss is the lowest page control above the picture, which the container must never cover.
   const guard=[...document.querySelectorAll('.hub-topbar,.p4-viewer-toolbar,.p4-live-tip,.p4-r3-mode-switch')].map(n=>n.getBoundingClientRect()).filter(b=>b.height>0&&b.top<r.top+1).reduce((m,b)=>Math.max(m,b.bottom),0);
   const round=n=>Math.round(n*100)/100;
   const value={action:'view',visible:next,insetsCss:[fr.left,fr.top,Math.max(0,innerWidth-fr.left-fr.width),Math.max(0,innerHeight-fr.top-fr.height)].map(round),rectCss:[fr.left,fr.top,fr.width,fr.height].map(round),baseRectCss:basePicture([r.left,r.top,r.width,r.height],mainRight).map(round),dpr:devicePixelRatio,guardCss:round(guard)};
   visible.current=next;
   // R6b: hiding, showing and the first placement go out at once; a region that only GROWS (nothing can be covered) waits until the layout has
   // been still for 100 ms; any other change is sent at once unless one went out in the last 80 ms, in which case the latest one is sent after 80 ms.
   // The native window is therefore resized once per layout change, not once per animation frame.
   const plan=resizePlan(sent,value,performance.now(),sentTime);
   if(plan==='now')return post(value);
   pending=value;clearTimeout(timer);timer=setTimeout(()=>{timer=0;if(!disposed&&pending)void post(pending)?.catch(()=>{});},plan==='grow'?100:80);
  };
  const schedule=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{void update()?.catch(()=>{});});};
  const offLayout=liveLayout.subscribe(schedule);const resize=new ResizeObserver(schedule);resize.observe(el);const main=el.closest('main');if(main)resize.observe(main);
  const mutations=new MutationObserver(schedule);mutations.observe(document.body,{attributes:true,childList:true,subtree:true,attributeFilter:['class','style','open','aria-expanded','data-composer-expanded']});
  addEventListener('resize',schedule);addEventListener('scroll',schedule,true);document.addEventListener('visibilitychange',schedule);
  // A DPI change (window dragged to a screen with another scale, or the system scale changed) re-measures even if no CSS size changes.
  let dprQuery=null;const watchDpr=()=>{dprQuery?.removeEventListener('change',onDpr);dprQuery=matchMedia('(resolution: '+devicePixelRatio+'dppx)');dprQuery.addEventListener('change',onDpr);};function onDpr(){watchDpr();schedule();}watchDpr();
  void Promise.resolve(update()).then(()=>{if(!disposed)return api({action:'start',project,sceneId:scene.id,visible:visible.current,traceId:startTrace?.id});}).then(async v=>{if(disposed||!v)return;if(v.editsUnsaved){if(window.confirm('上一个场景里还有 '+v.dirty+' 处未保存的修改；切换场景会丢失它们。要丢弃并切换吗？')){const v2=await api({action:'start',project,sceneId:scene.id,visible:visible.current,traceId:startTrace?.id,discardEdits:true});if(!disposed&&v2)setState(v2);return;}setNotice('仍显示上一个场景：它还有未保存的修改。');}setState(v);}).catch(()=>{});
  return()=>{disposed=true;offLayout();dprQuery?.removeEventListener('change',onDpr);clearTimeout(timer);cancelAnimationFrame(frame);resize.disconnect();mutations.disconnect();removeEventListener('resize',schedule);removeEventListener('scroll',schedule,true);document.removeEventListener('visibilitychange',schedule);void desktop().livePreview({action:'visibility',visible:false}).catch(()=>{});};
 },[project.projectId,scene.id,active]);
 // ---- R6b: picture-first layout. One compact toolbar row; state text becomes a status dot; the rest sits behind "更多" as an inline row
 // (inline, so it pushes the picture down instead of hovering over the native game window). ----
 const viewing=state.viewMode===true,inWindow=state.phase==='window';
 const showEdit=viewing&&(dirty>0||(!!edit.sel&&targetEdit?.ok===true));
 const hints=[inWindow&&!state.controlAvailable&&'当前场景未接入对象、位置及复位控制桥；这些操作不可用，正常游玩不受影响。',state.inputHint&&'当前工程按键：'+state.inputHint,state.automationHint].filter(Boolean);
 const statusText=error||notice||state.message||'预览准备中…';
 // One fixed-height line for notices, errors and reasons: it never changes the toolbar or the picture's size, so the embedded game window keeps its rectangle.
 const pending=inWindow&&typeof edit.wiring==='number'?edit.wiring:wiringFile;
 const tipText=error||notice||(pending>0&&aiBusy?'AI 正在执行，暂时不能让 AI 接线；等它结束后再点。':'');
 const dot=error?'bad':state.phase==='stopped'?'idle':(controlBusy||['preparing','stopping'].includes(state.phase)||(inWindow&&!state.controlAvailable))?'warn':inWindow?'ok':'warn';
 const statusTitle=[statusText+(controlBusy?' · 正在处理…':''),...hints].join('\n');
 const restart=<button className="secondary-button" type="button" disabled={controlBusy||state.phase==='preparing'||state.phase==='stopping'} title="停止并重新加载当前 Godot 场景，查看已保存的 AI 修改；未保存的画面修改需先确认放弃" onClick={()=>guard(()=>command('restart'))}>刷新场景</button>;
 // ---- reserved lane (fixed height, always present in the live view): notices, errors, the conflict message and the "更多" buttons live here. It overlays nothing and
 // moves nothing: the toolbar row and the picture region keep their rectangles whatever the state (layout invariant, see SMOKE-CHECKLIST). ----
 const laneText=conflict?'场景文件已被 AI 或其他程序改动，没有保存；你的修改还在画面里。':tipText;
 const moreButtons=<div id="p4-live-more" className="p4-live-more" role="group" aria-label="更多操作">
  {viewing&&<button className="secondary-button" type="button" disabled={controlBusy||!inWindow} onClick={()=>command('view-camera-reset')}>复位镜头</button>}
  {restart}
  {viewing&&<button className="secondary-button" type="button" disabled={controlBusy||aiBusy||dirty===0} title={dirty===0?'没有未保存的修改。':'放弃画面里未保存的修改'} onClick={()=>command('edit-op',{op:'discard'})}>放弃修改</button>}
  {viewing&&<button className="secondary-button" type="button" disabled={controlBusy||!saveInfo.available} title={saveInfo.available?'用保存前的备份恢复场景文件':(saveInfo.reason||'没有可撤销的保存。')} onClick={undoSave}>撤销上次保存</button>}
  <button className="secondary-button" type="button" aria-pressed={picking} disabled={viewing||controlBusy||!inWindow||!state.controlAvailable} title={!state.controlAvailable?'当前场景未连接对象定位桥':undefined} onClick={()=>command('locate-mode',{enabled:!picking})}>{picking?'退出定位':'定位对象'}</button>
  <button className="secondary-button" type="button" disabled={controlBusy||!inWindow||!state.controlAvailable} title={!state.controlAvailable?'当前场景未连接位置控制桥':undefined} onClick={()=>command('mark-position')}>标记当前位置</button>
  <button className="secondary-button" type="button" disabled={state.hasPlayer===false||controlBusy||!inWindow||!state.controlAvailable} title={!state.controlAvailable?'当前场景未连接安全复位接口':undefined} onClick={()=>command('reset')}>复位角色</button>
  {onPanorama&&<button className="secondary-button" type="button" onClick={()=>{setMore(false);onPanorama();}}>全景大图</button>}
  <button className="secondary-button" type="button" aria-pressed={focusOn} title={focusOn?'显示顶部导航栏（Esc）':'隐藏顶部导航栏，让画面更大'} onClick={()=>liveLayout.setPreferred(!focusOn)}>{focusOn?'显示导航栏':'画面优先'}</button>
 </div>;
 const editButtons=showEdit&&<span role="group" aria-label="画面编辑" style={{display:'contents'}}>
  <button className="secondary-button" type="button" disabled={controlBusy||!canEdit||!(targetEdit?.kind==='sprite'||targetEdit?.canOrder===true)} title={reasonFor()||'在同一画布绘制范围中置于最前；不跨 CanvasLayer，不改变位置或碰撞'} onClick={()=>command('edit-op',{op:'to-front'})}>置于顶层</button>
  <button className="secondary-button" type="button" disabled={controlBusy||!canEdit||!(targetEdit?.kind==='sprite'||targetEdit?.canOrder===true)} title={reasonFor()||'在同一画布绘制范围中置于最后；不跨 CanvasLayer，不改变位置或碰撞'} onClick={()=>command('edit-op',{op:'to-back'})}>置于底层</button>
  <button className="secondary-button" type="button" disabled={controlBusy||!canEdit||targetEdit?.canFlip!==true} title={reasonFor()||(targetEdit?.canOrder===true?'积木不能翻转':'水平翻转所选物体')} onClick={()=>command('edit-op',{op:'flip-h'})}>水平翻转</button>
  <button className="secondary-button" type="button" disabled={controlBusy||!canEdit||targetEdit?.canFlip!==true} title={reasonFor()||(targetEdit?.canOrder===true?'积木不能翻转':'垂直翻转所选物体')} onClick={()=>command('edit-op',{op:'flip-v'})}>垂直翻转</button>
  <button className="secondary-button" type="button" disabled={controlBusy||!canEdit||targetEdit?.canDelete!==true} title={reasonFor()||targetEdit?.deleteReason||'删除所选物体（Delete 键）'} onClick={()=>command('edit-op',{op:'delete'})}>删除</button>
  <button className="secondary-button" type="button" disabled={controlBusy||aiBusy||!edit.canUndo} title={aiBusy?'AI 正在执行，暂时不能修改。':'撤销（Ctrl+Z）'} onClick={()=>command('edit-op',{op:'undo'})}>撤销</button>
  <button className="secondary-button" type="button" disabled={controlBusy||aiBusy||!edit.canRedo} title={aiBusy?'AI 正在执行，暂时不能修改。':'重做（Ctrl+Y）'} onClick={()=>command('edit-op',{op:'redo'})}>重做</button>
  <button className="secondary-button p4-live-save" type="button" disabled={controlBusy||aiBusy||dirty===0} title={aiBusy?'AI 正在执行，等它结束后再保存。':dirty>0?'把修改写入场景文件（会先备份）· 有 '+dirty+' 处未保存':'没有未保存的修改。'} onClick={saveEdits}>保存{dirty>0&&<span className="p4-live-badge" role="status" aria-label={'有 '+dirty+' 处未保存'}>{dirty}</span>}</button>
 </span>;
 return <div className="p4-r3-live-frame" hidden={!active}>{active&&toolbarHost&&createPortal(<><div className="p4-live-left"><span role="group" aria-label="游戏功能操作" style={{display:'contents'}}>{inWindow&&(state.gameActions||[]).map(operation=><button key={operation.id} className="secondary-button" type="button" disabled={controlBusy||!operation.enabled} title={operation.enabled?'由当前游戏登记并执行':'当前游戏状态不可用'} onClick={()=>command('game-action',{operationId:operation.id,previewSession:state.previewSession,actionsRevision:state.actionsRevision})}>{operation.label}</button>)}</span><span role="group" aria-label="预览管理操作" style={{display:'contents'}}><button className="secondary-button" type="button" aria-pressed={viewing} disabled={controlBusy||!inWindow||!state.controlAvailable||state.hasPlayer===false} title={state.hasPlayer===false?'此场景没有可操作的角色，只能在创作模式里操作':'创作：自由镜头、点选对象，不会写入游戏文件'} onClick={()=>command('view-mode',{enabled:!viewing})}>{viewing?'操作角色':'创作'}</button>{editButtons}{pending>0&&<button className="secondary-button p4-live-wire" type="button" disabled={controlBusy||aiBusy} title={aiBusy?'AI 正在执行，暂时不能让 AI 接线；等它结束后再点。':dirty>0?'先保存画面里的修改（会先备份），再把接线说明填入输入框（不自动发送）':'把接线说明填入输入框（不自动发送，可以先改写用途）'} onClick={()=>wireWithAi()}>{dirty>0?'保存并让 AI 接线':'让 AI 接线'}（{pending}）</button>}</span></div><div className="p4-live-right"><button className="secondary-button" type="button" aria-expanded={more} aria-controls="p4-live-more" title="复位镜头、刷新场景、放弃修改、撤销上次保存、定位对象等" onClick={()=>setMore(v=>!v)}>更多</button><button className="secondary-button" type="button" disabled={state.phase==='stopped'||state.phase==='stopping'} onClick={()=>guard(()=>command('stop'))}>停止</button><span className={'p4-live-dot is-'+dot} title={statusTitle} aria-label={'预览状态：'+statusText} tabIndex={0}/></div></>,toolbarHost)}<div className="p4-live-tip" role="status" title={laneText}><span className={'p4-live-tip-text'+(error&&!conflict?' is-error':'')}>{laneText}</span>{conflict&&<><button className="secondary-button" type="button" onClick={()=>{command('edit-op',{op:'discard'});setConflict(false);}}>放弃我的修改</button><button className="secondary-button" type="button" onClick={handOff}>交给 AI</button></>}{error&&!conflict&&<button className="secondary-button" type="button" onClick={()=>setError('')}>知道了</button>}{more&&moreButtons}</div><div className="p4-r3-live-status p4-sr-only" role="status">{statusText}{controlBusy?' · 正在处理…':''}</div><div ref={region} className="p4-r3-live-region" aria-label="Godot原生实时交互区域"><div ref={fitEl} className="p4-live-fit"><p>{error?'预览操作未完成，可使用刷新场景或停止；独立试玩在全景大图中。':state.phase==='stopped'?'实时预览已停止。点击刷新场景继续。':'预览准备中 · 窗口出现后点击游戏画面操作'}</p></div></div></div>;
}
