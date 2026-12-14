import React,{useEffect,useLayoutEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import './desktop-tools.css';
const desktop=()=>window.kokoraHubDesktop;
const versionText=v=>v?`KOKORA HUB · v${v.version} ${v.channel==='development'?'开发版':v.channel==='beta'?'Beta':''}`:'KOKORA HUB · Web 开发环境';
export function DesktopTools({extra=null}={}){
 const [version,setVersion]=useState(null),[store,setStore]=useState(false),[storeState,setStoreState]=useState({phase:'loading'}),[zoom,setZoom]=useState(1),[attempt,setAttempt]=useState(0),[updateOpen,setUpdateOpen]=useState(false),[update,setUpdate]=useState({phase:'idle'});
 const viewport=useRef(null),life=useRef(0);
 useLayoutEffect(()=>{const hub=document.querySelector('.hub');hub?.classList.toggle('hub-store-open',store);return()=>hub?.classList.remove('hub-store-open');},[store]);
 useEffect(()=>{let live=true;desktop()?.runtimeVersion().then(v=>{if(live)setVersion(v);}).catch(()=>{});return()=>{live=false;};},[]);
 useEffect(()=>desktop()?.onUpdateState(setUpdate),[]);
 useEffect(()=>desktop()?.onStoreState(setStoreState),[]);
 useEffect(()=>{const close=e=>{if(e.target.closest('.hub-topbar nav,.hub-brand,.header-control,.inspiration-launch'))setStore(false);};document.addEventListener('click',close,true);return()=>document.removeEventListener('click',close,true);},[]);
 useLayoutEffect(()=>{
  if(!store||!viewport.current)return;const generation=++life.current;let frame;
  const box=()=>{const main=document.querySelector('.hub main')?.getBoundingClientRect();if(main){Object.assign(viewport.current.parentElement.style,{top:main.y+'px',left:main.x+'px',right:'auto',bottom:'auto',width:main.width+'px',height:main.height+'px'});}const r=viewport.current.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};
  setStoreState({phase:'loading',message:'正在加载官网素材商城…'});
  desktop()?.store({action:'open',bounds:box()}).catch(e=>{if(life.current===generation)setStoreState({phase:'failed',message:e.message});});
  const resize=new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>desktop()?.store({action:'bounds',bounds:box()}).catch(()=>{}));});resize.observe(viewport.current);const main=document.querySelector('.hub main');if(main)resize.observe(main);
  return()=>{life.current++;resize.disconnect();cancelAnimationFrame(frame);void desktop()?.store({action:'close'});};
 },[store,attempt]);
 const action=async name=>{try{const v=await desktop().update({action:name});if(v?.phase)setUpdate(v);}catch(e){setUpdate(s=>({...s,phase:'failed',message:e.message}));}};
 const check=async()=>{setStore(false);setUpdateOpen(true);try{const state=await desktop().update({action:'status'});if(state.manifest&&(state.phase==='ready'||state.recovered===true&&state.retryable)){setUpdate(state);return;}}catch{}void action('check');};
 const active=['checking','downloading','installing'].includes(update.phase);
 const labels={idle:'点击检查获取官网发布信息',checking:'正在读取官网版本清单…',available:'发现可用更新',current:'当前已是最新版本',downloading:'正在下载安装包…',ready:'完整性校验通过，可以安装',cancelled:'操作已取消',failed:'更新未完成',installing:'正在正常关闭并交接安装程序…'};
 return <>
  <button className="desktop-store-launch" onClick={()=>{if(desktop()){setStore(v=>!v);setUpdateOpen(false);}else{setUpdateOpen(true);setUpdate({phase:'failed',message:'素材商城需要在 KOKORA 桌面应用中打开'});}}} aria-expanded={store}>素材商城</button>
  <span className="hub-topbar-minor">{extra}<button className="desktop-update-launch" onClick={check} disabled={!desktop()}>检查更新</button></span>
  {createPortal(<small className="desktop-version" title={version?`${version.buildId} · ${version.packaged?'已打包应用':'未打包开发环境'}`:'浏览器开发环境'}>{versionText(version)}</small>,document.body)}
  {store&&createPortal(<section className="desktop-store" aria-label="素材商城"><div className="desktop-store-toolbar"><button onClick={()=>setStore(false)}>← 返回工作区</button><strong>素材商城</strong><span role="status">{storeState.phase==='loading'?'正在加载…':storeState.phase==='ready'?'官网实时内容':'加载未完成'}</span><label>缩放 <select value={zoom} onChange={e=>{const v=Number(e.target.value);setZoom(v);void desktop().store({action:'zoom',value:v});}}>{[.6,.75,.85,1,1.15,1.25,1.5].map(z=><option key={z} value={z}>{Math.round(z*100)}%</option>)}</select></label><button onClick={()=>setAttempt(v=>v+1)}>重新加载</button></div><div ref={viewport} className="desktop-store-viewport">{storeState.phase==='loading'&&<p role="status">正在连接官网，请稍候…</p>}{storeState.phase==='failed'&&<div role="alert"><p>{storeState.message}</p><button onClick={()=>setAttempt(v=>v+1)}>重试</button><button onClick={()=>desktop().store({action:'external'})}>在浏览器打开官网</button></div>}</div></section>,document.body)}
  {updateOpen&&createPortal(<div className="desktop-update-backdrop"><section className="desktop-update-dialog" role="dialog" aria-modal="true" aria-label="检查更新"><h2>检查更新</h2><p>当前：{versionText(version)}</p>{update.manifest&&<p>官网最新：v{update.manifest.version} {update.manifest.channel==='beta'?'Beta':''}</p>}<p role="status">{labels[update.phase]||update.phase}</p>{update.source?.includes('api.github.com')&&<small>官网同步尚未就绪，已通过官方 GitHub 发布API和资产摘要核实版本。</small>}{update.manifest&&<><p className="desktop-release-notes">{update.manifest.releaseNotes}</p><p>{(update.manifest.installerSize/1024**2).toFixed(2)} MiB</p><details><summary>完整性信息</summary><code>{update.manifest.sha256}</code></details></>}{update.phase==='downloading'&&<><progress value={update.received||0} max={update.total||1}/><p>{((update.received||0)/1024**2).toFixed(2)} / {((update.total||0)/1024**2).toFixed(2)} MiB</p></>}{update.message&&<p role="alert">{update.message}</p>}<div className="desktop-update-actions">{(update.phase==='available'||update.retryable===true&&['failed','cancelled'].includes(update.phase))&&<button className="primary-button" onClick={()=>action('download')}>{update.recovered?'校验并继续':update.retryable?'重新下载':'下载并安装'}</button>}{update.phase==='ready'&&<button className="primary-button" onClick={()=>action('install')}>关闭并安装</button>}{active&&update.phase!=='installing'&&<button onClick={()=>action('cancel')}>取消</button>}{!active&&<button onClick={()=>action('check')}>重新检查</button>}<button onClick={()=>action('manual')}>官方手动下载</button><button disabled={update.phase==='installing'} onClick={()=>setUpdateOpen(false)}>关闭</button></div><small>仅手动检查；下载校验后仍需确认安装。</small></section></div>,document.body)}
 </>;
}
