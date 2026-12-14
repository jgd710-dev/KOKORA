import {providerBalanceFailure} from '../../apps/web/src/ui/task-errors.mjs';
// Read-only projection of native, parent-bound receipts. Never decides execution.
export function hubTaskOutcome(replies,receipt){
 const last=replies.at(-1)?.info;if(!last?.time?.completed||['tool-calls','unknown'].includes(last.finish))return null;
 const tools=replies.flatMap(m=>m.parts.filter(p=>p.type==='tool'));
 const checks=tools.filter(p=>p.tool==='hub_godot_check'&&p.state.status==='completed').flatMap(p=>{try{return [JSON.parse(p.state.output)];}catch{return [];}});
 const latestChecks=new Map(checks.map(c=>[c.mode+':'+c.scene,c]));
 const cancelled=last.error?.name==='MessageAbortedError';
 const failed=!!last.error;
 const changedFiles=Array.isArray(receipt?.changes)?receipt.changes.length:null;
 const savedChanges=changedFiles>0,balance=providerBalanceFailure(last.error);
 const indexIssue=receipt?.capabilityVerification?.indexReadable===false;
 const partial=!cancelled&&((failed&&savedChanges)||(!failed&&(indexIssue||last.finish==='length'||[...latestChecks.values()].some(c=>c.passed===false))));
 const summary=failed?(savedChanges?(balance?'工程已产生修改，但 AI 因模型服务商余额或额度不足中断，最终成果尚待确认。':'工程已产生修改，但 AI 执行中断，最终成果尚待确认。'):(balance?balance.message:'AI 执行中断，已有记录保留。')+(changedFiles===0?'本轮未记录文件变化。':'工程修改状态尚待核对。')):indexIssue?receipt.capabilityVerification.message:null;
 const status=cancelled?'cancelled':partial?'partial':failed?'failed':'completed';
 return {status,providerID:last.providerID||last.model?.providerID||(typeof receipt?.model==='string'?receipt.model.split('/')[0]:receipt?.model?.providerID)||null,label:cancelled?'已停止':failed&&savedChanges?'工程已修改，AI已中断':balance?'模型余额或额度不足':failed?'任务执行失败':partial?'部分完成，仍有未验证项':'任务已完成',summary,interruption:balance,
  changedFiles,toolErrors:tools.filter(p=>p.state.status==='error').length,
  checks:[...latestChecks.values()].map(({mode,scene,passed})=>({mode,scene,passed})),
  error:last.error||null,adapterError:receipt?.error||null,interactiveGameplayVerified:false,...(receipt?.capabilityVerification?{capabilityVerification:receipt.capabilityVerification}:{})};
}
export function hubHistory(messages,session,receipt){
 const out=[],settled=[];
 const users=messages.filter(m=>m.info.role==='user'&&m.info.sessionID===session);
 for(const u of users){
  const turn=u.info.id,replies=messages.filter(m=>m.info.role==='assistant'&&m.info.sessionID===session&&m.info.parentID===turn);
  const texts=replies.flatMap(m=>m.parts.filter(p=>p.type==='text').map(p=>({m,p})));
  const lastText=texts.at(-1)?.p.id;
  const add=(id,role,text,detail)=>out.push({id:session+':'+turn+':'+id,itemId:id,threadId:session,turnId:turn,role,text,detail});
  for(const p of u.parts.filter(p=>p.type==='text'))add(p.id,'user',p.text.replace(/\nFrozen Canvas selection: \[[\s\S]*$/,''));
  for(const m of replies){
   for(const p of m.parts){
    if(p.type==='text')add(p.id,'assistant',p.text,{kind:p.id===lastText&&m.info.time?.completed&&!m.info.error&&!['tool-calls','unknown'].includes(m.info.finish)?'reply':'progress',status:'completed'});
    if(p.type==='tool')add(p.id,'tool',p.tool,{kind:'command',status:p.state.status,rows:[{label:'输入',value:JSON.stringify(p.state.input)}],output:p.state.output||p.state.error||''});
   }
   if(m.info.error)add(m.info.id+':native-error','tool','原生执行记录',{kind:'command',status:'failed',output:JSON.stringify(m.info.error)});
  }
  const ownReceipt=receipt?.sessionId===session&&receipt?.turn===turn?receipt:null;
  const outcome=hubTaskOutcome(replies,ownReceipt);
  if(outcome){settled.push(turn);add('hub-result','tool',outcome.label,{kind:'command',status:outcome.status,output:JSON.stringify(outcome)});}
 }
 return {messages:out,settledTurnIds:settled,historyReady:true};
}
export function conversationTurns(messages,session){
 const groups=[];const byId=new Map();let pending;
 for(const m of messages){if(m.threadId&&m.threadId!==session)continue;
  const key=m.turnId|| (m.role==='user'?m.id:pending?.key);if(!key)continue;
  let g=byId.get(key);if(!g){g={key,users:[],replies:[],result:null,hasSystemError:false};byId.set(key,g);groups.push(g);}pending=g;
  if(m.role==='user')g.users.push(m);
  if(m.role==='assistant'&&m.detail?.kind!=='progress')g.replies.push(m);
  if(m.role==='error'){g.hasSystemError=true;if(/尚未配置凭据|请先在 AI 模型设置|所选模型已不可用/.test(m.text||''))g.systemMessage=m.text.slice(0,500);}
  if(m.itemId==='hub-result'){try{g.result=JSON.parse(m.detail.output);}catch{}}
 }
 // The latest normal assistant response is the visible answer; all intermediate
 // progress/tool text remains intact in Execution Details.
 return groups.map(g=>({...g,replies:g.replies.slice(-1)}));
}
