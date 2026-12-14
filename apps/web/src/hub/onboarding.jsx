import React,{useEffect,useState}from'react';
import{GlassButton}from'./glass.jsx';
import{providerHelp,godotHelp,setupPrivacy,setupState,readSetupPreference,saveSetupPreference}from'./setup-help.mjs';
export function OfficialLinks({items}){return <div className="setup-links">{items.map(([label,url])=><a key={url} href={url} target="_blank" rel="noopener noreferrer">{label} ↗</a>)}</div>;}
export function FirstUseGuide({projectId,data,onAI,onToolkits}){
 const [settings,setSettings]=useState(null),[preference,setPreference]=useState(()=>readSetupPreference(localStorage)),[provider,setProvider]=useState(''),[error,setError]=useState('');
 useEffect(()=>{let live=true;fetch('http://127.0.0.1:19351/settings?projectId='+encodeURIComponent(projectId)).then(r=>r.ok?r.json():null).then(s=>{if(live){setSettings(s);setProvider(s?.ai.providers.find(p=>p.id==='deepseek')?.id||s?.ai.providers[0]?.id||'');}}).catch(()=>{});return()=>{live=false;};},[projectId]);
 const state=setupState(settings,data.engine,{hasGame:data.projects.some(p=>p.godotProject),started:preference.started});
 useEffect(()=>{if(state.offer&&!preference.started){const next={...preference,started:true};saveSetupPreference(localStorage,next);setPreference(next);}},[state.offer]);
 useEffect(()=>{if(state.complete&&!preference.completed){const next={...preference,completed:true};saveSetupPreference(localStorage,next);setPreference(next);}},[state.complete]);
 if(preference.dismissed||preference.completed||!state.offer)return null;
 const help=providerHelp(provider);
 return <section className="first-use-guide" aria-label="首次使用配置">
  <header><div><small>WELCOME TO KOKORA</small><h2>三个起点，开始你的游戏创作</h2></div><GlassButton className="text-button" onClick={()=>{const next={...preference,dismissed:true};saveSetupPreference(localStorage,next);setPreference(next);}}>稍后设置</GlassButton></header>
  <p className="setup-intro">{setupPrivacy}</p>
  <div className="setup-steps">
   <section><span className="setup-number">01</span><h3>配置 AI 服务商 {state.aiReady&&<small>已完成</small>}</h3><label>模型服务商<select aria-label="首次使用模型服务商" value={provider} onChange={e=>setProvider(e.target.value)}>{settings.ai.providers.map(p=><option key={p.id} value={p.id}>{p.name||p.id}</option>)}</select></label><GlassButton className="secondary-button" onClick={()=>onAI(provider)}>配置 API Key 与模型</GlassButton><details><summary>申请 Key 与计费帮助</summary><p>{help.copy}</p><OfficialLinks items={help.links}/></details></section>
   <section><span className="setup-number">02</span><h3>Godot 环境 {state.engineReady&&<small>已完成</small>}</h3><p>安装版随附 Godot 4.7.2，默认自动定位，无需单独下载。</p><GlassButton className="secondary-button" onClick={async()=>{try{if(!window.kokoraHubDesktop?.openSettings)throw Error('请通过 KOKORA 菜单打开桌面引擎设置。');await window.kokoraHubDesktop.openSettings();}catch(e){setError(e.message);}}}>查看引擎设置</GlassButton><details><summary>引擎与连接说明</summary><p>{godotHelp.copy} 保存后按现有提示正常重开软件。</p><OfficialLinks items={godotHelp.links}/></details></section>
   <section><span className="setup-number">03</span><h3>开始游戏创作</h3><p>创建空白 Godot 工程 → 引用素材或功能模块 → 自然语言创作。</p><GlassButton className="secondary-button" onClick={onToolkits}>浏览游戏功能模块</GlassButton><p>尚未配置也可先浏览素材、功能模块和已有工程。帮助始终保留在设置中。</p></section>
  </div>{error&&<p role="status">{error}</p>}
 </section>;
}
