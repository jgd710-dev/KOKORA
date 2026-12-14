import React,{useEffect,useRef,useState} from 'react';
import {useAgentStore} from '/src/stores/use-agent-store.ts';
import {AgentChatMessage} from '/src/components/agent/agent-chat-message.tsx';
import {canvasThemes} from '/src/lib/canvas-theme.ts';
import {conversationTurns} from '../../../../packages/hub/task-history.mjs';
import {GlassButton} from './glass.jsx';
import {deepseekBalanceMessage,deepseekBalanceURL} from '../../../../packages/hub/setup-help.mjs';
import {formalSuggestions} from '../../../../packages/hub/follow-up.mjs';
export function Conversation({nativeRef,onFill}){
 const s=useAgentStore(),[mode,setMode]=useState('chat'),scroll=useRef(null),follow=useRef(true);
 const approval=!!s.pendingTool||s.pendingApprovals.length>0;
 const shown=approval?'details':mode;
 const turns=conversationTurns(s.messages,s.activeThreadId);
 useEffect(()=>{if(nativeRef.current)nativeRef.current.dataset.conversationView=shown;},[shown,nativeRef]);
 useEffect(()=>{if(follow.current&&scroll.current)scroll.current.scrollTop=scroll.current.scrollHeight;},[s.messages,shown]);
 return <>
  <nav className="hub-conversation-tabs" aria-label="AI 面板视图"><GlassButton aria-pressed={shown==='chat'} onClick={()=>setMode('chat')}>对话</GlassButton><GlassButton aria-pressed={shown==='details'} onClick={()=>setMode('details')}>执行详情</GlassButton></nav>
  {shown==='chat'&&<section className="hub-conversation" aria-label="AI 对话" ref={scroll} onScroll={()=>{const e=scroll.current;follow.current=e.scrollHeight-e.scrollTop-e.clientHeight<60;}}>
   {!turns.length&&<p className="muted">说说你想制作的游戏。</p>}
   {turns.map(g=><article key={g.key} className="hub-conversation-turn" data-turn-id={g.key}>
    {g.users.map(m=><div key={m.id} className="hub-conversation-user"><small>你</small><p>{m.text}</p></div>)}
    {g.replies.map(m=><div key={m.id} className="hub-conversation-reply"><small>KOKORA AI</small><AgentChatMessage item={g.result&&!(g.key===s.activeTurnId&&(s.waiting||s.sending))?{...m,title:"KOKORA AI",text:formalSuggestions(m.text).text}:{...m,title:"KOKORA AI"}} theme={canvasThemes.dark}/></div>)}
    {!g.result&&g.hasSystemError&&!s.waiting&&!s.sending&&<div className="hub-conversation-result" data-result="failed" role="status"><strong>KOKORA 任务未能完成</strong><span>{g.systemMessage||'已有记录和修改保留，请核对本轮执行详情。'}</span><GlassButton className="text-button" onClick={()=>setMode('details')}>查看本轮执行详情</GlassButton></div>}
    {g.result&&!(g.key===s.activeTurnId&&(s.waiting||s.sending))&&<div className="hub-conversation-result" data-result={g.result.status} role="status"><strong>{g.result.label}</strong>
     {g.result.summary&&<span>{g.result.summary}</span>}
     {g.result.interruption&&g.result.providerID==='deepseek'&&<div className="balance-help"><p>{deepseekBalanceMessage}</p><a href={deepseekBalanceURL} target="_blank" rel="noopener noreferrer">查看 DeepSeek 官方余额／按需充值 ↗</a></div>}
     {g.result.changedFiles!==null&&g.result.changedFiles>0&&<span>已记录 {g.result.changedFiles} 个文件变化；不会因工具报错自动回滚。</span>}
     {g.result.checks.map(c=><span key={c.mode+':'+c.scene}>{c.mode==='import'?'引擎解析检查':'无界面运行检查'}：{c.passed?'通过':'未通过'}</span>)}
     {g.result.checks.length>0&&<span>实际画面与玩法需单独验证。</span>}
     {['failed','cancelled','partial'].includes(g.result.status)&&<GlassButton className="text-button" onClick={()=>setMode('details')}>查看本轮执行详情</GlassButton>}
    </div>}
    {['completed','partial'].includes(g.result?.status)&&!(g.key===s.activeTurnId&&(s.waiting||s.sending))&&formalSuggestions(g.replies.at(-1)?.text).suggestions.length>0&&<details className="hub-follow-up"><summary>KOKORA AI · 后续建议</summary>{formalSuggestions(g.replies.at(-1)?.text).suggestions.map(text=><GlassButton key={text} className="text-button" onClick={()=>onFill(text)}>{text}</GlassButton>)}</details>}
   </article>)}
  </section>}
 </>;
}
