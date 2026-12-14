import React,{useState} from 'react';
import {GlassButton,useDialogFocus} from './glass.jsx';
import {Icon,SearchIcon} from './components.jsx';
import {guideCategories,filterPrompts} from '../../../../packages/hub/inspiration-model.mjs';
import './planner.css';
// Preset creation guides and tutorials only. Choosing a preset writes its template text into the execution input box (never calls a model);
// when the box already has text the user is asked whether to replace it. AI generation of prompts lives in the planner window.
export function GuideList({items,gameType,onFill}){
 const [category,setCategory]=useState('全部'),[query,setQuery]=useState(''),[selected,setSelected]=useState(null),[mode,setMode]=useState('simple'),[status,setStatus]=useState(''),[replaceFor,setReplaceFor]=useState(null);
 const rows=filterPrompts(items,{category,query,gameType}),body=p=>mode==='simple'?(p.simple||p.body):p.body;
 const fill=async(p,how)=>{
  setReplaceFor(null);
  try{
   const r=await onFill({...p,body:body(p)},how);
   if(r?.ok===false){if(r.code==='COMPOSER_NOT_EMPTY')setReplaceFor({id:p.id,length:r.length});else setStatus(r.code==='COMPOSER_UNAVAILABLE'?'执行输入框还没有就绪（AI 服务准备中），没有写入。':'写入执行输入框失败，没有改动输入框。');}
  }catch{setStatus('写入执行输入框失败，没有改动输入框。');}
 };
 return <div className="planner-legacy"><p>学会描述目标，让 AI 自主完成真实游戏。模板可修改，不是能力白名单，也不会自动执行。</p>
 <div className="inspiration-toolbar"><label><SearchIcon/><input aria-label="搜索创作指南" placeholder="搜索想做的事" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
 <div className="inspiration-categories" role="group" aria-label="指南分类">{['全部',...guideCategories].map(c=><GlassButton key={c} className="quiet-button" aria-pressed={category===c} onClick={()=>{setCategory(c);setSelected(null);}}>{c}</GlassButton>)}</div>
 <div className="guide-mode">{[['simple','简单需求'],['professional','专业 Prompt']].map(([id,label])=><GlassButton key={id} className="quiet-button" aria-pressed={mode===id} onClick={()=>setMode(id)}>{label}</GlassButton>)}</div>
 <p className="workflow-status" role="status">{status||rows.length+' 个教程 · 只填入执行输入框，不调用模型'}</p>
 <div className="inspiration-grid">{rows.map(p=><article className="inspiration-card" key={p.id}><span>{p.category}</span><h3>{p.title}</h3><p>{p.description}</p><div><GlassButton className="text-button" onClick={()=>setSelected(selected===p.id?null:p.id)}>查看教程</GlassButton><GlassButton className="text-button" onClick={async()=>{try{await navigator.clipboard.writeText(body(p));setStatus('已复制，未发送或执行。');}catch{setStatus('复制不可用，请展开正文手动复制。');setSelected(p.id);}}}>复制</GlassButton><GlassButton className="secondary-button" onClick={()=>fill(p,'if-empty')}><Icon name="spark" size={13}/>填入执行框</GlassButton></div>
  {replaceFor?.id===p.id&&<div className="guide-confirm" role="alertdialog" aria-label="替换执行框内容"><p>执行框里已有 {replaceFor.length??'若干'} 个字符的内容。要用这个模板替换它吗？被替换的内容无法恢复。</p><GlassButton className="secondary-button" onClick={()=>fill(p,'replace')}>替换</GlassButton><GlassButton className="text-button" onClick={()=>setReplaceFor(null)}>取消</GlassButton></div>}
  {selected===p.id&&<div className="guide-details">{[['适用情况',p.useCase],['AI 实际工作',p.work],['你可以提供',p.information],['AI 自主设计范围',p.freedom]].map(([name,value])=>value&&<p key={name}><strong>{name}：</strong>{value}</p>)}<p className="inspiration-body">{body(p)}</p>{p.verification&&<p><strong>验证要点：</strong>{p.verification}</p>}</div>}</article>)}</div>
 {!rows.length&&<p className="empty-state">没有匹配教程。自由输入始终可用。</p>}
 </div>;
}
export function CreationGuides({items=[],gameType,onFill,onClose}){
 useDialogFocus(true,onClose);
 return <div className="hub-modal-backdrop inspiration-backdrop" onClick={onClose}><section className="hub-dialog inspiration-dialog creation-guides" role="dialog" aria-modal="true" aria-label="创作指南" onClick={e=>e.stopPropagation()}>
  <GlassButton className="dialog-close" aria-label="关闭创作指南" onClick={onClose}>×</GlassButton>
  <h2>创作指南</h2>
  <GuideList items={items} gameType={gameType} onFill={onFill}/>
 </section></div>;
}
