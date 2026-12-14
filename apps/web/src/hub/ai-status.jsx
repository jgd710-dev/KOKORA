import React,{useEffect,useRef,useState} from 'react';
import {useAgentStore} from '/src/stores/use-agent-store.ts';
import {formatAgentEventLog} from '/src/components/agent/agent-event-formatters.ts';
import {aiPresentation,decorateNativeStatus,requestKey} from '../../../../packages/hub/ai-status.mjs';

export function AIStatus({nativeRef}){
  const s=useAgentStore();
  const [terminal,setTerminal]=useState(null),[pulse,setPulse]=useState(false);
  const seen=useRef({thread:s.activeThreadId,ids:new Set(s.eventLogs.map(e=>e.id))});
  useEffect(()=>{
    const prior=seen.current;
    seen.current={thread:s.activeThreadId,ids:new Set(s.eventLogs.map(e=>e.id))};
    if(prior.thread!==s.activeThreadId){setTerminal(null);setPulse(false);return;}
    // Consume only newly observed native lifecycle logs, never assistant prose.
    const endings=['completed','failed','interrupted'].map(status=>({status,title:formatAgentEventLog({type:'turn.completed',status})?.title}));
    const event=s.eventLogs.findLast(e=>!prior.ids.has(e.id)&&endings.some(end=>end.title===e.title));
    if(!event)return;
    const status=endings.find(end=>end.title===event.title).status;
    setTerminal({key:event.id,threadId:s.activeThreadId,requestId:requestKey(s),state:status==='completed'?'success':'error',label:status==='completed'?'已完成':status==='interrupted'?'已停止':'执行失败'});
    setPulse(true);
  },[s.eventLogs,s.activeThreadId]);
  const view=aiPresentation(s,terminal),orbState=view.state==='success'&&!pulse?'idle':view.state;
  useEffect(()=>{if(!terminal||view.busy)return;const timer=setTimeout(()=>setPulse(false),2400);return()=>clearTimeout(timer);},[terminal,view.busy]);
  const latest=useRef();latest.current={s,view,orbState};
  useEffect(()=>{
    const root=nativeRef.current;if(!root)return;let frame;
    const paint=()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{const v=latest.current;decorateNativeStatus(root,v.s,v.view,v.orbState);});};
    const observer=new MutationObserver(paint);observer.observe(root,{childList:true,subtree:true});paint();
    return()=>{observer.disconnect();cancelAnimationFrame(frame);};
  },[nativeRef]);
  useEffect(()=>{if(nativeRef.current)decorateNativeStatus(nativeRef.current,s,view,orbState);});
  return <section className="hub-ai-status" data-ai-state={view.state} role="status" aria-live="polite" aria-atomic="true">
    <span className="hub-ai-ring" aria-hidden="true"/><span>{view.label}</span><small>AI</small>
  </section>;
}
