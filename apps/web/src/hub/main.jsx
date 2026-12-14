import {watchFailedSession} from '../../../../packages/hub/session-recovery.mjs';
import {uninstallPolicy,riskAcknowledgement} from '../../../../packages/registry/uninstall-policy.mjs';
import {traySourceOf} from '../../../../packages/hub/tray-ui.mjs';
import {AnnouncementBell} from './announcements.jsx';
import {countRender} from '../../../../packages/hub/performance-observer.mjs';
import './performance-observer.mjs';
import {GameTarget} from './game-target.jsx';
import {appendReference} from '../../../../packages/hub/tour-reference.mjs';
import React,{useEffect,useLayoutEffect,useRef,useState,useSyncExternalStore} from 'react';
import {liveLayout,composerCompact} from '../../../../packages/hub/live-layout.mjs';
import {focusFirstPurpose} from '../../../../packages/hub/composer-purpose.mjs';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import {BrowserRouter,useLocation} from 'react-router-dom';
import {AppProviders} from '/src/components/layout/app-providers.tsx';
import {LocalAgentPanel} from '/src/components/agent/local-agent-panel.tsx';
import {useAgentStore} from '/src/stores/use-agent-store.ts';
import {postState} from '/src/services/api/canvas-agent.ts';
import {DesktopTools} from './desktop-tools.jsx';import {NoProjectAssistant} from './no-project-assistant.jsx';import {FeedbackButton} from './feedback.jsx';
import {AIStatus} from './ai-status.jsx';
import {Conversation} from './conversation.jsx';
import {syncNativeTaskState} from '../../../../packages/hub/task-sync.mjs';
import {subscribeSceneUpdates} from '../../../../packages/hub/scene-sync.mjs';
import i18n from '/src/i18n/index.ts';
import {assetReference,referenceKey} from '../../../../packages/hub/follow-up.mjs';
for(const lng of ['zh-CN','en-US'])i18n.addResourceBundle(lng,'translation',{agent:{panel:{placeholder:'向 KOKORA AI 描述你的游戏创意…',initFailed:'KOKORA AI 会话初始化未完成，请点击“新对话”重新开始'},runtime:{codexRunning:'KOKORA AI 正在运行',waitingCodexApproval:'KOKORA AI 等待你的确认'}}},true,true);
import 'antd/dist/reset.css';
import 'streamdown/styles.css';
import '/src/styles/globals.css';
import './style.css';
import {hubPages,readOnlyContext} from '../../../../packages/hub/mode.mjs';
import {readLibraryPreference,resolveLibraryPreference,libraryPreferenceChanged} from '../../../../packages/hub/library-preferences.mjs';
import {currentPackage,entryPackageKey} from '../../../../packages/hub/presentation.mjs';
import {mountSettings,applyPreferences} from '../ui/settings.mjs';
import {Home} from './home.jsx';
import {FirstUseGuide,OfficialLinks} from './onboarding.jsx';
import {godotHelp} from '../../../../packages/hub/setup-help.mjs';
import {Library} from './library.jsx';
import {CardReflection} from './glass.jsx';
import {GlassButton} from './glass.jsx';import {Icon} from './components.jsx';
import {CreationGuides} from './creation-guides.jsx';
import {PlannerWindow} from './planner-window.jsx';
import {ImportDialog,ExportDialog,errorText} from './workflows.jsx';
import {appendModuleReference} from '../../../../packages/hub/module-reference.mjs';
import {GameModules} from './game-modules.jsx';
import {ProjectEntry} from './entry.jsx';import {Browse} from './browse.jsx';
const base='http://127.0.0.1:19351';
const projectId=decodeURIComponent(location.pathname.split('/')[2]||'');
// The locked native panel owns fragment bootstrap. Do not race it with the
// fallback auto-connect to a previously remembered project's endpoint.
const nativeBootstrap=new URLSearchParams(location.hash.slice(1)).has('agentUrl');
// a failed AI session whose id no longer exists (HTTP 404) is rebuilt by itself, once the native panel has had time to start its own
{const h=new URLSearchParams(location.hash.slice(1));if(h.get('agentUrl')&&h.get('agentToken'))watchFailedSession({agentUrl:h.get('agentUrl'),token:h.get('agentToken')});}
const messages={HUB_TOOLKIT_REQUIRED:'请先安装兼容的游戏工具包。素材浏览和普通聊天仍可使用。',HUB_ENGINE_REQUIRED:'请先配置 Godot 4.7.2。当前未执行引擎操作。',HUB_TOOLKIT_ENGINE_INCOMPATIBLE:'已安装工具包与当前引擎版本不匹配。',HUB_PROJECT_IDENTITY_MISMATCH:'工程或会话已变化，请重新打开当前工程。',HUB_TASK_ACTIVE:'当前工程的 AI 任务尚未结束，请等待完成。',HUB_PROJECT_NOT_OPTED_IN:'这个旧工程尚未授权 Hub 引擎启动；原工程没有变化。',HUB_ENGINE_ALREADY_OPEN:'当前工程已经在 Godot 中打开，请先确认并关闭该窗口中的未保存内容。',HUB_GAME_VALIDATION_FAILED:'试玩副本的 Godot 检查未通过。原工程没有被修改，请查看执行日志。',HUB_LAUNCH_BUSY:'已有引擎启动操作正在执行，请等待结果。',HUB_DEMO_UNAVAILABLE:'当前 Demo 尚未通过运行准备核验。',HUB_EXECUTOR_UNAVAILABLE:'当前工程执行器暂不可用，请检查原服务。',HUB_ENGINE_LAUNCH_FAILED:'Godot 进程未能启动。未自动重试，请检查引擎日志。',TARGET_EXISTS:'目标目录已存在，未覆盖原文件。请选择全新目录。',NAME_EXISTS:'工程名称已存在，请换一个名称。',INVALID_DIRECTORY:'工程目录不可用，请检查路径与父目录。',HUB_REQUEST_FAILED:'操作未完成，请查看本次执行详情。已有工程不会被覆盖。'};
async function request(route,body,onProgress,options={}){if(body instanceof Blob)return new Promise((resolve,reject)=>{const xhr=new XMLHttpRequest();xhr.open('POST',base+route);xhr.setRequestHeader('content-type','application/zip');xhr.upload.onprogress=e=>onProgress?.(e.loaded,e.lengthComputable?e.total:body.size);xhr.onerror=()=>reject(Object.assign(Error('安装包传输中断；请核对任务状态后重新检查原ZIP，未自动重试。'),{code:'UPLOAD_INTERRUPTED',phase:'UPLOAD',retryable:true,diagnosticId:/[?&]operationId=([a-f0-9-]{36})/.exec(route)?.[1]}));xhr.onabort=()=>reject(options.signal?.aborted?Object.assign(Error(options.signal.reason?.message||'本次上传已停止。'),{code:options.signal.reason?.code||'PACKAGE_CANCELLED',phase:'UPLOAD',diagnosticId:options.signal.reason?.diagnosticId,retryable:true}):Object.assign(Error('上传连接中断，请核对任务状态后重试。'),{code:'UPLOAD_INTERRUPTED',phase:'UPLOAD',retryable:true}));xhr.onload=()=>{try{const v=JSON.parse(xhr.responseText);if(xhr.status<200||xhr.status>=300){const e=Error(v.message||v.error||'HUB_REQUEST_FAILED');Object.assign(e,{code:v.error,phase:v.phase,operation:v.operation,diagnosticId:v.diagnosticId,retryable:v.retryable,advice:v.advice});reject(e);}else resolve(v);}catch(e){reject(e);}};if(options.signal){const stop=()=>xhr.abort();xhr.onloadend=()=>options.signal.removeEventListener('abort',stop);if(options.signal.aborted){reject(options.signal.reason||Error('PACKAGE_CANCELLED'));return;}options.signal.addEventListener('abort',stop,{once:true});}xhr.send(body);});let r;try{r=await fetch(base+route,{method:body?'POST':'GET',headers:{'content-type':'application/json'},body:body?JSON.stringify(body):undefined,...(options.signal?{signal:options.signal}:!body?{signal:AbortSignal.timeout(15000)}:{})});}catch(cause){if(cause.name==='AbortError')throw cause;throw Object.assign(Error(cause.name==='TimeoutError'?'本地请求等待超时；任务可能仍在运行，请先核对状态再手动重试。':'无法连接本地服务，暂未确认任务结果；请恢复连接后核对状态，未自动重试。'),{code:cause.name==='TimeoutError'?'HUB_REQUEST_TIMEOUT':'HUB_API_UNREACHABLE',phase:'HTTP_WAIT',retryable:true,cause});}const v=await r.json();if(!r.ok){const e=Error(v.message||messages[v.error]||v.error);Object.assign(e,{code:v.error,phase:v.phase,operation:v.operation,diagnosticId:v.diagnosticId,retryable:v.retryable,advice:v.advice});throw e;}return v;}
function Settings({projectId,engine,initialSection=0,initialProvider}){const ref=useRef();useEffect(()=>{mountSettings(ref.current,{projectId,endpoint:base+'/settings',visibleSections:[0,1,4],hubMode:true,initialSection,initialProvider});},[projectId,initialSection,initialProvider]);return <section className="hub-settings"><p>Godot {engine.version||'未配置'} · {engine.status==='AVAILABLE'?'环境就绪':'尚未连接'}</p><details className="setup-help"><summary>连接 Godot 与首次使用帮助</summary><p>{godotHelp.copy} 保存后按现有提示正常重开。</p><OfficialLinks items={godotHelp.links}/><GlassButton className="secondary-button" onClick={()=>window.kokoraHubDesktop?.openSettings()}>选择本地 Godot 程序</GlassButton><p>AI 服务商的申请 Key 与计费帮助在“AI模型”内；创建空白游戏 → 引用模块或素材 → 自然语言创作。</p></details><div ref={ref}/></section>;}function Hub(){countRender('Hub');
  useEffect(()=>{applyPreferences();return syncNativeTaskState(useAgentStore,undefined,2000,async state=>{const r=await request('/hub/task-status?projectId='+encodeURIComponent(projectId)+'&sessionId='+encodeURIComponent(state.activeThreadId));if(r.projectId!==projectId||r.sessionId!==state.activeThreadId)throw Error('HUB_PROJECT_IDENTITY_MISMATCH');return r.active;});},[]);
  const route=useLocation();
  const [project,setProject]=useState(null),[data,setData]=useState(null),[error,setError]=useState(''),[page,setPage]=useState(0),[drawer,setDrawer]=useState(false),[notice,setNotice]=useState('');
  // Expanded task editor (after "让 AI 接线"): an attribute drives the CSS, the caret goes to the first 用途说明, and it folds back on send, on an emptied input, on Esc or with its 收起 button.
  const [composerOpen,setComposerOpen]=useState(false);
  useEffect(()=>{let last=false;const apply=()=>{const open=liveLayout.composerExpanded();setComposerOpen(open);if(open&&!last)focusFirstPurpose();last=open;};
    const off=liveLayout.subscribe(apply);const unsub=useAgentStore.subscribe(s=>{if(liveLayout.composerExpanded()&&!String(s.prompt||'').trim()&&!s.sending&&!s.waiting)liveLayout.setComposerExpanded(false);});
    const key=e=>{if(e.key==='Escape'&&liveLayout.composerExpanded()&&e.target?.closest?.('.hub-native')){liveLayout.setComposerExpanded(false);e.stopPropagation();}};document.addEventListener('keydown',key,true);
    return()=>{off();unsub();document.removeEventListener('keydown',key,true);};},[]);
  // While the live view is open a notice must not take page space (it would push the toolbar and the game picture): it goes to the live view's reserved lane instead.
  useEffect(()=>{if(notice&&liveLayout.isLive()&&liveLayout.toast(notice))setNotice('');},[notice]);
  const [nativeReady,setNativeReady]=useState(false),[nativeAttempt,setNativeAttempt]=useState(0),[nativeError,setNativeError]=useState(''),[waitingProject,setWaitingProject]=useState(false);
  useEffect(()=>{let live=true,timer;const deadline=Date.now()+120000;const check=async()=>{try{const v=await request('/hub/native-ready?projectId='+encodeURIComponent(projectId));if(!live)return;if(v.status==='WAITING_FOR_PROJECT'){setProject(v.project);setWaitingProject(true);setNativeReady(false);setNativeError('');return;}setWaitingProject(false);if(v.ready){setProject(v.project);setNativeReady(true);setNativeError('');return;}}catch{}if(!live)return;if(Date.now()<deadline)timer=setTimeout(check,1000);else setNativeError('AI 服务暂未就绪，本地浏览可继续使用。');};void check();return()=>{live=false;clearTimeout(timer);};},[nativeAttempt]);
  useEffect(()=>{if(project)void window.kokoraHubDesktop?.livePreview?.({action:'bind',project}).catch(()=>{});},[project?.projectId,project?.rootPath,project?.executorSessionId]);
  const connected=useAgentStore(s=>s.connected),busy=useAgentStore(s=>s.sending||s.waiting||!!s.pendingApprovals.length),session=useAgentStore(s=>s.activeThreadId);
  const [sceneRevision,setSceneRevision]=useState(0);
  useEffect(()=>subscribeSceneUpdates(useAgentStore,()=>setSceneRevision(v=>v+1)),[]);
  const activity=useAgentStore(s=>s.activity);
  const nativeTab=useAgentStore(s=>s.activeTab);
  const [entry,setEntry]=useState(null);
  const [settingsEntry,setSettingsEntry]=useState({section:0});
  const openAISettings=provider=>{setSettingsEntry({section:1,provider});setPage(5);};
  const [workflow,setWorkflow]=useState(null);
  const [playState,setPlayState]=useState(null);
  const [demoKey,setDemoKey]=useState(null),[demoStates,setDemoStates]=useState([]);
  const [inspiration,setInspiration]=useState(false);
  const [composerActions,setComposerActions]=useState(null);
  const [sceneReference,setSceneReference]=useState([]);
  const [gameTarget,setGameTarget]=useState(null);
  const focusLayout=useSyncExternalStore(liveLayout.subscribe,liveLayout.active);
  const pages=useRef(Array.from({length:6},()=>({})));
  const [composerReferences,setComposerReferences]=useState(null);
  useLayoutEffect(()=>{const main=document.querySelector('.hub main');if(!main)return;const saved=pages.current[page];let restoring=true,frame;
    const restore=()=>{if(!restoring)return;main.scrollTop=saved.scrollTop||0;if(main.scrollTop>=(saved.scrollTop||0)-1)restoring=false;};
    const stop=()=>{restoring=false;};const scroll=()=>{if(!restoring)saved.scrollTop=main.scrollTop;};
    const observer=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(restore);});observer.observe(main);if(main.firstElementChild)observer.observe(main.firstElementChild);
    main.addEventListener('scroll',scroll);main.addEventListener('wheel',stop,{passive:true});main.addEventListener('pointerdown',stop);restore();frame=requestAnimationFrame(restore);
    return()=>{observer.disconnect();cancelAnimationFrame(frame);main.removeEventListener('scroll',scroll);main.removeEventListener('wheel',stop);main.removeEventListener('pointerdown',stop);};
  },[page,!!data]);
  const [operation,setOperation]=useState(null);
  const [assetReferences,setAssetReferences]=useState(()=>{try{return (JSON.parse(localStorage.getItem('kokora-hub-input:'+projectId)||'{}').assetReferences||[]).filter(r=>r.projectId===projectId);}catch{return [];}});
  const fillPrompt=text=>{const s=useAgentStore.getState();s.setAgentState({prompt:s.prompt.trim()?s.prompt+'\n\n'+text:text});setNotice('已填入，可修改后自行发送；尚未执行。');requestAnimationFrame(()=>document.querySelector('.hub-native [role="textbox"][contenteditable]')?.focus());};
  // The one way text reaches the native input box without sending it: used by the planner window (via the main process) and the creation guides.
  // Returns a receipt; an existing text is only replaced when the caller says so.
  const fillState=useRef({});fillState.current={busy,nativeReady};
  const writeComposer=async(text,mode)=>{
    if(!fillState.current.nativeReady)return {ok:false,code:'COMPOSER_UNAVAILABLE'};
    const s=useAgentStore.getState(),current=(s.prompt||'').trim();
    if(current&&mode!=='replace')return {ok:false,code:'COMPOSER_NOT_EMPTY',length:current.length,executing:fillState.current.busy};
    s.setAgentState({prompt:text});
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    if(useAgentStore.getState().prompt!==text)return {ok:false,code:'COMPOSER_NOT_UPDATED'};
    return {ok:true,replaced:!!current,executing:fillState.current.busy};
  };
  // Tour selection -> composer: appended after existing text, never replaces it, never sends.
  const insertReference=text=>{const s=useAgentStore.getState(),next=appendReference(s.prompt,text);if(!fillState.current.nativeReady){setNotice('输入框暂不可用，未插入。');return;}if(next===null){setNotice('这个对象的引用已在输入框末尾。');return;}s.setAgentState({prompt:next});setNotice('已把对象引用追加到输入框，未发送。');};
  const sendToPlanner=async t=>{try{const identity={projectId:project.projectId,rootPath:project.rootPath,canvasId:project.canvasId,executorSessionId:project.executorSessionId};await request('/hub/planner/live',{project:identity,live:{scene:t.scenePath,selection:t}});if(window.kokoraHubDesktop?.plannerOpen)await window.kokoraHubDesktop.plannerOpen(projectId);setNotice('已把当前场景和选中对象交给策划师。');}catch(e){setNotice('未能发给策划师：'+e.message);}};
  useEffect(()=>window.kokoraHubDesktop?.onPlannerFill?.(async request=>request.projectId!==projectId?{ok:false,code:'PROJECT_MISMATCH'}:writeComposer(request.text,request.mode)),[projectId]);
  // 自定义用途: the Hub records the pending purpose and returns the task text; it goes into an EMPTY composer and is never sent from here.
  const submitPurpose=async(asset,purpose)=>{
    const s=useAgentStore.getState();if((s.prompt||'').trim())return {ok:false,message:'输入框里已有内容：先发送或清空它，再提交自定义用途。'};
    if(!fillState.current.nativeReady)return {ok:false,message:'输入框暂不可用，稍后再试。'};
    const r=await request('/hub/purpose',{projectId,op:'request',source:traySourceOf(asset),purpose});
    if(!r.ok)return {ok:false,message:r.message||'没有提交。'};
    const w=await writeComposer(r.text,'replace');if(!w.ok)return {ok:false,message:'用途已记录，但没能写进输入框（'+w.code+'）；请重新点一次“修改用途”。'};
    setNotice('已把“自定义用途”任务写入输入框，未发送。请检查后发送。');return {ok:true};
  };
  const referenceModule=id=>{const r=appendModuleReference(useAgentStore,id,{ready:fillState.current.nativeReady});setNotice(r.ok?(r.duplicate?'这个模块编号已在输入框中。':'已追加 @'+id+'，未发送或导入。'):'输入框暂不可用，未插入。');};
  const referenceAsset=a=>{const ref=assetReference(a,projectId);if(!ref){setNotice('此旧登记尚未确认可导入身份，详情仍可预览。');return;}setAssetReferences(old=>old.some(r=>referenceKey(r)===referenceKey(ref))?old:[...old,ref]);setNotice('已引用「'+ref.name+'」，未导入、未发送。');};
  useEffect(()=>{const key='kokora-hub-input:'+projectId;try{const saved=JSON.parse(localStorage.getItem(key)||'{}');localStorage.setItem(key,JSON.stringify({...saved,assetReferences}));}catch{}},[assetReferences]);
  const projectState=async(p,action)=>{try{const r=await request('/hub/project/state',{...p,action});if(action==='archive'&&p.projectId===projectId&&r.next)await openProject(r.next);else await refresh();return true;}catch(e){setNotice(e.message);return false;}};
  const [uninstall,setUninstall]=useState(null),[uninstalling,setUninstalling]=useState(false),[uninstallError,setUninstallError]=useState('');
  const [riskConfirmed,setRiskConfirmed]=useState(false);
  const [uninstallInfo,setUninstallInfo]=useState(null),[detachIds,setDetachIds]=useState([]);const uninstallRequest=useRef(0);
  const askUninstall=async p=>{const n=++uninstallRequest.current;setUninstall(p);setUninstallError('');setUninstallInfo(null);setRiskConfirmed(false);setDetachIds([]);try{const info=await request('/hub/package/uninstall-info',{packageId:p.packageId,version:p.version});if(n===uninstallRequest.current)setUninstallInfo(info);}catch(e){if(n===uninstallRequest.current)setUninstallError(e.message);}};
  const openProject=async(p,created=false)=>{
    const s=useAgentStore.getState();
    localStorage.setItem('kokora-hub-input:'+projectId,JSON.stringify({prompt:s.prompt,attachments:s.attachments,canvasReferences:s.canvasReferences,assetReferences}));
    setNotice('正在打开《'+p.name+'》并恢复对应会话…');
    await request('/hub/project/select',{projectId:p.projectId});
    if(created)sessionStorage.setItem('kokora-hub-created',p.projectId);
    location.href=base+'/hub/open/'+encodeURIComponent(p.projectId);
  };
  const openEntry=(kind,packageKey)=>setEntry({kind,packageKey:entryPackageKey(kind,packageKey,data?.packages,project)});
  const onOperation=async(action,body)=>{if(operation)return;if(action==='PLAY_DEMO')setDemoKey(body.packageKey);setOperation({action});setNotice(action==='OPEN_ENGINE'?'正在检查工程身份并打开 Godot…':action==='PLAY_DEMO'?'正在核验 Demo 并准备隔离试玩副本…':'正在检查当前真实 Godot 工程并准备启动试玩…');try{const result=await request('/hub/engine/launch',{action,...body});setNotice(result.status==='ALREADY_RUNNING'?(action==='OPEN_ENGINE'?'Godot 编辑器已经打开，没有重复启动。':'该试玩进程已经运行，没有重复启动。'):action==='OPEN_ENGINE'?'Godot 编辑器进程已启动，请在引擎窗口查看工程。':action==='PLAY_DEMO'?'Demo 试玩进程已启动，使用隔离副本与独立存档。':'已启动当前真实 Godot 工程试玩。');}catch(e){setNotice(errorText(e)+' 未自动重试。');}finally{setOperation(null);}};
  useEffect(()=>{if(!project||!data?.engine||!data.projects.some(p=>p.projectId===project.projectId&&p.godotProject))return;let live=true,checking=false;const check=async()=>{if(checking)return;checking=true;try{const r=await request('/hub/engine/status',{...project,packageKey:demoKey||data.packages.find(p=>project.enabledToolkits?.includes(p.key))?.key});if(live){setPlayState(r.launches.find(r=>r.action==='PLAY'));setDemoStates(r.launches.filter(r=>r.action==='PLAY_DEMO'));}}catch(e){if(live)setPlayState({state:'STATUS_UNAVAILABLE',detail:errorText(e)});}finally{checking=false;}};void check();const timer=setInterval(check,5000);return()=>{live=false;clearInterval(timer);};},[project?.projectId,data?.engine?.status,demoKey]);
  const continueAI=()=>{document.querySelector('.hub-native [role="textbox"][contenteditable]')?.focus();setNotice('继续创作《'+project.name+'》。已保留原输入，尚未发送请求。');};
  const nativeRef=useRef(null);
  const refresh=async(manual=false)=>{if(manual){setOperation({action:'REFRESH'});setNotice('正在读取真实工程、功能模块与引擎状态…');}try{const next=await request('/hub/snapshot?projectId='+encodeURIComponent(projectId));if(next.project&&next.project.projectId!==projectId)throw Error('HUB_PROJECT_IDENTITY_MISMATCH');setData(next);if(next.project)setProject(next.project);setError('');if(manual)setNotice('状态已刷新，当前工程和会话保持不变。');}catch(e){setError(e.message);if(manual)setNotice('状态读取未完成，工程未修改。');}finally{if(manual)setOperation(null);}};
  useEffect(()=>{let live=true;request('/hub/engine-info').then(engine=>{if(live)setData(old=>old?{...old,engine}:old);}).catch(e=>{if(live)setNotice('Godot 检测未完成：'+e.message+'；本地浏览仍可使用。');});return()=>{live=false;};},[data?.engine?.status==='CHECKING']);
  useEffect(()=>{if(!inspiration)return;let live=true;request('/hub/inspiration?projectId='+encodeURIComponent(projectId)).then(v=>{if(live)setData(old=>({...old,inspiration:v}));}).catch(e=>setNotice('创作指南暂未读取：'+e.message));return()=>{live=false;};},[inspiration]);
  useEffect(()=>{request('/hub/project/'+encodeURIComponent(projectId)).then(setProject).catch(e=>setError(e.message));void refresh();},[]);
  useEffect(()=>{
    const key='kokora-hub-input:'+projectId,s=useAgentStore.getState();
    try{const saved=JSON.parse(localStorage.getItem(key)||'null');if(saved&&!s.prompt&&!s.attachments.length)s.setAgentState({prompt:typeof saved.prompt==="string"?saved.prompt:"",attachments:Array.isArray(saved.attachments)?saved.attachments:[],canvasReferences:Array.isArray(saved.canvasReferences)?saved.canvasReferences:[]});}catch{setNotice('未发送文字的恢复未完成，请保留本页并查看本地存储状态。');}
    const off=useAgentStore.subscribe((s,old)=>{if(s.prompt!==old.prompt||s.attachments!==old.attachments||s.canvasReferences!==old.canvasReferences){try{localStorage.setItem(key,JSON.stringify({...JSON.parse(localStorage.getItem(key)||"{}"),prompt:s.prompt,attachments:s.attachments,canvasReferences:s.canvasReferences}));}catch{setNotice('未发送输入暂不能保存在浏览器，请不要关闭本页。');}}});
    if(sessionStorage.getItem('kokora-hub-created')===projectId){sessionStorage.removeItem('kokora-hub-created');setNotice('游戏已独立创建。现在可浏览／导入素材，也可直接继续 AI 创作。');}
    return off;
  },[]);
  useEffect(()=>{if(!project)return;const update=()=>{const packs=data?.materialPackages||data?.packages||[],preference=readLibraryPreference(localStorage),resolved=resolveLibraryPreference(packs,preference,data?currentPackage(data):null),pack=data?resolved.pack:preference.packageId&&preference.version?preference:null,context=readOnlyContext(project,pack,sceneReference,assetReferences,gameTarget),agent=useAgentStore.getState();agent.setCanvasContext(context);
    // Reuse the native client and snapshot channel; source selection need not
    // wait for the editor's 300 ms drawing debounce. This never sends a prompt.
    let clientId;try{clientId=sessionStorage.getItem('canvas-agent-client-id');}catch{}if(agent.connected&&agent.activeThreadId===project.executorSessionId&&clientId)void postState(agent.url,agent.token,clientId,context.snapshot);
  };update();useAgentStore.getState().setAgentState({activeTab:'chat'});window.addEventListener(libraryPreferenceChanged,update);window.addEventListener('storage',update);return()=>{window.removeEventListener(libraryPreferenceChanged,update);window.removeEventListener('storage',update);useAgentStore.getState().setCanvasContext(null);};},[project?.projectId,data,sceneReference,assetReferences,gameTarget]);
  // Native connection bootstrap may select its setup pane after mounting. Hub
  // keeps that view in global Settings, and the original chat Composer in place.
  useEffect(()=>{if(project&&nativeTab!=='chat')useAgentStore.getState().setAgentState({activeTab:'chat'});},[project?.projectId,nativeTab]);
  // Sending the wiring task: the editor folds and the execution box opens in ONE layout change (the class and the attribute below both derive from `busy` in the same render).
  useEffect(()=>{if(busy){setDrawer(true);liveLayout.setComposerExpanded(false);}},[busy]);
  useEffect(()=>{setDrawer(false);setInspiration(false);},[page,route.pathname,route.search]);
  // R6b: Esc leaves the picture-first layout (the drawer / guide close first when one is open; any visible dialog keeps Esc for itself).
  useEffect(()=>{const key=e=>{if(e.key!=='Escape'||e.defaultPrevented||drawer||inspiration||!liveLayout.active())return;if([...document.querySelectorAll('[role="dialog"],[aria-modal="true"]')].some(n=>n.getClientRects().length))return;liveLayout.setTemporary(false);};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[drawer,inspiration]);
  useEffect(()=>{
    if(!drawer&&!inspiration)return;
    const outside=e=>{const target=e.target;if(!(target instanceof Element))return;
      const insideDrawer=[...(nativeRef.current?.children||[])].some(n=>!n.querySelector('[contenteditable]')&&n.contains(target));
      // while the task editor is open, working in it (typing, its 收起 button) must not close the execution box: both panels can be open together
      const inEditor=liveLayout.composerExpanded()&&!!target.closest('.hub-native>div:has([contenteditable])');
      if(drawer&&!insideDrawer&&!inEditor&&!target.closest('[aria-label="任务与会话"]'))setDrawer(false);
      if(inspiration&&!target.closest('.inspiration-dialog,.inspiration-launch'))setInspiration(false);
    };
    const escape=e=>{if(e.key==='Escape'){setDrawer(false);setInspiration(false);}};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',escape);
    return()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',escape);};
  },[drawer,inspiration]);
  // View measurement only. The native Composer keeps its own input and execution.
  useEffect(()=>{if(!project||!nativeRef.current)return;let target,frame;
    const measure=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const current=nativeRef.current?.querySelector(':scope>div:has([contenteditable])');if(current){const hub=document.querySelector('.hub'),field=current.querySelector('[contenteditable]'),compact=composerCompact({active:liveLayout.active(),focused:current.contains(document.activeElement),hasText:!!field?.innerText?.trim()});if(compact)hub?.setAttribute('data-composer-compact','');else hub?.removeAttribute('data-composer-compact');}if(current&&!liveLayout.composerExpanded())document.querySelector('.hub')?.style.setProperty('--composer-reserve',(current.getBoundingClientRect().height+28)+'px');});};
    const resize=new ResizeObserver(measure);
    const observe=()=>{const next=nativeRef.current?.querySelector(':scope>div:has([contenteditable])');if(next&&next!==target){resize.disconnect();target=next;resize.observe(target);}
      // Mount only our shortcut in the locked native toolbar. Input/send/stop stay native.
      const box=next?.querySelector('[class*="rounded-[24px]"]'),bar=box?.lastElementChild,actions=bar?.lastElementChild;
      if(box){let slot=box.querySelector(':scope>.hub-reference-slot');if(!slot){slot=document.createElement('div');slot.className='hub-reference-slot';box.prepend(slot);}setComposerReferences(old=>old===slot?old:slot);}
      if(actions?.querySelector('button')){bar.classList.add('hub-composer-toolbar');actions.classList.add('hub-composer-actions');setComposerActions(previous=>previous===actions?previous:actions);}measure();
    };
    const mutation=new MutationObserver(observe);mutation.observe(nativeRef.current,{childList:true,characterData:true,subtree:true});nativeRef.current.addEventListener('input',measure);nativeRef.current.addEventListener('focusin',measure);nativeRef.current.addEventListener('focusout',measure);const offLayout=liveLayout.subscribe(measure);window.addEventListener('resize',measure);observe();const node=nativeRef.current;
    return()=>{offLayout();node.removeEventListener('focusin',measure);node.removeEventListener('focusout',measure);mutation.disconnect();resize.disconnect();cancelAnimationFrame(frame);node.removeEventListener('input',measure);window.removeEventListener('resize',measure);};
  },[project?.projectId,nativeReady]);
  useEffect(()=>{const timer=setTimeout(()=>{document.title='KOKORA Hub';},500);return()=>clearTimeout(timer);},[]);
  return <div className={'hub '+(drawer||busy?'hub-drawer-open':'')+(focusLayout?' hub-focus':'')} {...(composerOpen&&!busy?{'data-composer-expanded':''}:{})}>
    <header className="hub-topbar"><GlassButton className="hub-brand" aria-label="KOKORA 我的工程" onClick={()=>setPage(0)}><span className="brand-emblem"><Icon name="spark" size={22}/></span><span>KOKORA<small>AI GAME CREATION HUB</small></span></GlassButton><nav aria-label="Hub 页面">{hubPages.map((name,i)=><GlassButton key={name} aria-current={page===i?'page':undefined} onClick={()=>{setPage(i);setNotice('');}}>{name}</GlassButton>)}</nav><DesktopTools extra={<FeedbackButton/>}/><span className="engine-indicator"><i className={data?.engine.status==='AVAILABLE'?'ready-dot':'pending-dot'}/>Godot {data?.engine.version||'未就绪'}</span><AnnouncementBell request={request}/><GlassButton className="header-control" aria-label="设置" title="设置" onClick={()=>{setSettingsEntry({section:0});setPage(5);}}><Icon name="settings" size={17}/></GlassButton><GlassButton className="header-control" aria-label="任务与会话" title="任务与会话" aria-expanded={drawer} onClick={()=>setDrawer(!drawer)}><Icon name="task" size={18}/>{busy&&<i className="ready-dot"/>}</GlassButton></header>
    <main><p className="hub-status">{project?.name||'读取工程中'} · {connected?'AI 服务已连接（不代表模型鉴权通过）':'AI 服务未连接'} · {busy?(activity==='停止失败'?'停止未确认，任务仍受保护；请查看执行详情':activity==='停止中'?'正在请求停止，等待执行器确认':'任务执行中'):'空闲'}</p>{error&&<div className="workflow-error" role="alert"><p>本地服务数据暂未读取完成。工程与会话没有被修改。</p><GlassButton className="secondary-button" busy={operation?.action==='REFRESH'} onClick={()=>refresh(true)}>重新读取</GlassButton><details><summary>技术详情</summary><code>{error}</code></details></div>}
      {data?.pendingRemovals?.map(r=><div className="operation-notice" key={r.inspectionId}><span>{r.recoveryUnknown?'卸载恢复待核对':r.packageId+'@'+r.version}：{r.message}</span><GlassButton className="text-button" disabled={r.recoveryUnknown} onClick={()=>askUninstall({...r,name:r.packageId})}>核对卸载恢复</GlassButton></div>)}
      {notice&&!liveLayout.isLive()&&<p className="operation-notice" role="status" aria-live="polite">{operation&&<span className="button-spinner"/>}{notice}</p>}
      {data&&inspiration&&<CreationGuides key={projectId} items={data.inspiration?.items||[]} gameType={data.packages.find(p=>project?.enabledToolkits?.includes(p.key))?.gameType} onClose={()=>setInspiration(false)} onFill={async(p,mode)=>{const r=await writeComposer(p.body,mode);if(r.ok){setInspiration(false);setNotice('已填入执行框，可以修改后自行发送；尚未执行。');requestAnimationFrame(()=>document.querySelector('.hub-native [role="textbox"][contenteditable]')?.focus());}return r;}}/>}
      {data&&workflow&&workflow!=='export'&&<ImportDialog kind={workflow} project={project} request={request} onComplete={()=>refresh()} onClose={()=>setWorkflow(null)}/>} 
      {data&&workflow==='export'&&<ExportDialog project={project} packageKey={data.packages.find(p=>project?.enabledToolkits?.includes(p.key))?.key} request={request} onClose={()=>setWorkflow(null)}/>} 
      {data&&entry&&<ProjectEntry kind={entry.kind} packageKey={entry.packageKey} request={request} data={data} onOperation={onOperation} onOpen={openProject} onClose={()=>setEntry(null)}/>}
      {data&&page===0&&<Home setupGuide={<FirstUseGuide projectId={projectId} data={data} onAI={openAISettings} onToolkits={()=>setPage(4)}/>} cache={pages.current[0]} data={data} project={project} onNavigate={setPage} onOpen={openProject} onEntry={openEntry} onRefresh={()=>refresh(true)} onProjectState={projectState} onOperation={onOperation} onContinue={continueAI} onExport={()=>setWorkflow('export')} playState={playState} operation={operation}/>}
      {data&&page===1&&<Library request={request} cache={pages.current[1]} data={data} projectId={projectId} taskBusy={busy} onImport={setWorkflow} onReference={referenceAsset} onUninstall={askUninstall} onPurpose={submitPurpose}/>}
      {data&&page===2&&<Browse cache={pages.current[2]} kind="world" refreshKey={sceneRevision} data={data} project={project} request={request} taskBusy={busy} sceneReference={sceneReference} onReference={setSceneReference}/>}
      {data&&page===3&&<Browse cache={pages.current[3]} kind="story" refreshKey={sceneRevision} data={data} project={project} request={request} taskBusy={busy}/>}
      {data&&page===4&&<GameModules projectId={projectId} request={request} onReference={referenceModule}/>}
      {data&&page===5&&<Settings projectId={projectId} engine={data.engine} initialSection={settingsEntry.section} initialProvider={settingsEntry.provider}/>}      {data&&<details className="hub-technical"><summary>技术数据来源</summary><pre>{JSON.stringify({sources:data.sources,projectId:project?.projectId,canvasId:project?.canvasId,sessionId:session,engine:data.engine},null,2)}</pre></details>}
    </main>
    {project&&composerReferences&&composerOpen&&createPortal(<button type="button" className="hub-composer-fold secondary-button" title="收起编辑区（Esc）；文字保留，仍未发送" onClick={()=>liveLayout.setComposerExpanded(false)}>收起编辑区 ▾</button>,composerReferences)}{project&&composerReferences&&createPortal(<GameTarget project={project} onContext={setGameTarget} onInsert={insertReference} onSendPlanner={sendToPlanner}/>,composerReferences)}
    {project&&composerReferences&&assetReferences.length>0&&createPortal(<div className="hub-asset-references" aria-label="本工程素材引用">{assetReferences.map(r=><span className="hub-asset-chip" key={referenceKey(r)} title={r.name}><span>{r.name}</span><button aria-label={'移除素材引用 '+r.name} onClick={()=>setAssetReferences(old=>old.filter(v=>referenceKey(v)!==referenceKey(r)))}>×</button></span>)}</div>,composerReferences)}
    {project&&composerActions&&createPortal(<><span className="composer-project" title={project.name}>创作 · {project.name}</span><GlassButton className="inspiration-launch planner-launch" aria-label="AI游戏策划师" aria-expanded={inspiration} onClick={()=>{setDrawer(false);if(window.kokoraHubDesktop?.plannerOpen)window.kokoraHubDesktop.plannerOpen(projectId).catch(e=>setNotice('无法打开策划师窗口：'+e.message));else setNotice('AI游戏策划师窗口只在桌面版可用。');}}><Icon name="spark" size={14}/>AI游戏策划师</GlassButton><GlassButton className="inspiration-launch" aria-label="创作指南" aria-expanded={inspiration} onClick={()=>{setDrawer(false);setInspiration(!inspiration);}}>创作指南</GlassButton></>,composerActions)}
    {project&&waitingProject&&!nativeReady&&<NoProjectAssistant/>}{project&&!nativeReady&&!waitingProject&&<p role="status">{nativeError||'AI 服务正在后台准备，本地浏览已可使用。'}{nativeError&&<GlassButton onClick={()=>setNativeAttempt(n=>n+1)}>重新检查 AI 服务</GlassButton>}</p>}{project&&nativeReady&&<div ref={nativeRef} className="hub-native" aria-label="原生 AI 会话" data-project-name={project.name}><LocalAgentPanel embedded autoConnect={!nativeBootstrap}/><AIStatus nativeRef={nativeRef}/><Conversation nativeRef={nativeRef} onFill={fillPrompt}/></div>}
    {uninstall&&<div className="hub-modal-backdrop" onClick={()=>!uninstalling&&setUninstall(null)}><section className="hub-dialog" role="dialog" aria-modal="true" aria-label="卸载整包" onClick={e=>e.stopPropagation()}><h2>卸载《{uninstall.name}》？</h2><p>仅移除这个已安装版本。商品 ZIP、独立游戏、已复制资源及会话保留。包依赖、关键任务和安装安全问题不可绕过；历史工程资源风险需单独确认。</p><p>{uninstall.packageId}@{uninstall.version}</p>{!uninstallInfo&&!uninstallError&&<p role="status">正在核对安装身份、包依赖和工程实际文件…</p>}{uninstallInfo&&<div><p role="status">{uninstallInfo.message}</p>{uninstallInfo.disposition==='hard_block'&&<p role="alert">当前存在必要安全阻断，不能通过风险确认继续。</p>}{uninstallInfo.disposition==='risk_confirmation'&&<div className="setup-help"><p>{uninstallInfo.recoveryAdvice}</p><label style={{display:'flex',gap:8,alignItems:'flex-start'}}><input type="checkbox" checked={riskConfirmed} disabled={uninstalling} onChange={e=>setRiskConfirmed(e.target.checked)}/>我理解上述工程可能缺少资源，仍仅卸载此包</label></div>}{uninstallInfo.projects?.map(p=><p key={p.projectId}>《{p.name}》 · {p.status==='ARCHIVED'?'已归档':'活动登记'}<small style={{display:'block'}}>{p.reason}</small></p>)}{uninstallInfo.requiredBy?.map(p=><p key={p.packageId+'@'+p.packageVersion}>依赖包：{p.packageId}@{p.packageVersion}</p>)}</div>}{uninstallError&&<p role="alert">{uninstallError}</p>}{!uninstalling&&(uninstallError||uninstallInfo?.decision!=='allow')&&<GlassButton className="text-button" onClick={()=>askUninstall(uninstall)}>重新检查</GlassButton>}<GlassButton className="secondary-button" disabled={uninstallInfo?.decision!=='allow'&&!(uninstallInfo?.disposition==='risk_confirmation'&&riskConfirmed)} busy={uninstalling} onClick={async()=>{setUninstalling(true);try{const r=await request('/hub/package/uninstall',{packageId:uninstall.packageId,version:uninstall.version,operationId:uninstallInfo.operationId,mode:'remove',packageVersion:uninstall.version,inspectionId:uninstallInfo.inspectionId,installIntegritySha256:uninstallInfo.installIntegritySha256,uninstallPolicy,riskAcknowledgement:riskConfirmed?riskAcknowledgement:undefined});if(r.cleanupPending){setUninstallError(r.message);await refresh();return;}setUninstall(null);setNotice('已卸载该安装版本，独立工程和原始 ZIP 保留。');await refresh();}catch(e){setUninstallError(e.message);}finally{setUninstalling(false);}}}>确认卸载</GlassButton><GlassButton className="text-button" disabled={uninstalling} onClick={()=>setUninstall(null)}>取消</GlassButton></section></div>}
    <CardReflection/>
  </div>;
}
// The planner window loads this same bundle with ?view=planner and renders only the planner; the workbench is not mounted there.
createRoot(document.getElementById('root')).render(new URLSearchParams(location.search).get('view')==='planner'?<AppProviders><PlannerWindow projectId={projectId}/></AppProviders>:<AppProviders><BrowserRouter><Hub/></BrowserRouter></AppProviders>);
