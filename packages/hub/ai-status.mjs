// Read-only presentation of the locked native store. Never owns task execution.
const active = new Set(['inprogress','in_progress','running','started','pending']);
const failed = new Set(['failed','error']);
const stopped = new Set(['cancelled','canceled','interrupted','declined','rejected']);
export function itemStatus(item) {
  const status=String(item?.detail?.status||'').toLowerCase();
  if(item?.role==='error'||failed.has(status))return 'error';
  if(stopped.has(status))return 'error';
  if(active.has(status))return item.detail.kind==='reasoning'?'thinking':'running';
  if(['completed','succeeded','success'].includes(status))return 'success';
  return 'idle';
}
export function requestKey(s){return s.messages?.findLast(m=>m.role==='user'&&(!m.threadId||m.threadId===s.activeThreadId))?.id||s.activeTurnId||'';}
export function aiPresentation(s,terminal=null){
  const messages=(s.messages||[]).filter(m=>!m.threadId||m.threadId===s.activeThreadId);
  const latestUser=messages.findLastIndex(m=>m.role==='user');
  const current=messages.slice(latestUser<0?messages.length:latestUser+1).filter(m=>!s.activeTurnId||!m.turnId||m.turnId===s.activeTurnId);
  const busy=!!(s.sending||s.waiting);
  const pending=(s.pendingApprovals||[]).filter(a=>!a.threadId||a.threadId===s.activeThreadId).length+Number(!!s.pendingTool);
  const tools=busy?current.filter(m=>m.role==='tool'&&itemStatus(m)==='running'&&m.detail?.kind!=='todo'):[];
  const result=(state,label)=>({state,label,busy,activeIds:tools.map(m=>m.id)});
  if(!s.connected)return result(s.connectError||busy?'error':'idle',busy?'连接中断，等待状态更新':s.connectError?'AI 连接暂不可用':'AI 尚未连接');
  if(busy&&s.activity==='停止失败')return result('error','停止未确认，任务状态保留；请查看执行详情');
  if(busy&&s.activity==='停止中')return result('running','正在请求停止，等待原生执行器确认');
  if(pending)return result('approval','等待你的确认');
  if(tools.length){
    const kind=tools.at(-1).detail?.kind;
    return result('running',kind==='command'?`正在执行 ${tools.length} 条命令`:kind==='file'?'正在写入工程':kind==='image'?'正在处理图像':'正在调用工具');
  }
  if(busy)return result('thinking',current.some(m=>m.role==='assistant'&&m.streamId)?'正在整理回复':'正在思考');
  const receipt=current.findLast(m=>m.itemId==='hub-result');
  if(receipt){try{const r=JSON.parse(receipt.detail.output);return result(r.status==='completed'?'success':'error',r.label);}catch{}}
  if(terminal?.threadId===s.activeThreadId&&terminal.requestId===requestKey(s))return result(terminal.state,terminal.label);
  if(current.at(-1)?.role==='error')return result('error','执行失败');
  return result('idle','空闲 · 随时开始');
}
// Mirrors the pinned timeline's grouping, solely to decorate the existing rows.
export function timelineRows(messages){
  const rows=[];let commands=null,scope='';
  for(const m of messages||[]){
    if(m.role==='tool'&&m.detail?.kind==='todo')continue;
    const command=m.role==='tool'&&m.detail?.kind==='command';
    const key=m.threadId&&m.turnId?m.threadId+'\0'+m.turnId:m.id;
    if(command&&commands&&key===scope){commands.push(m);continue;}
    commands=command?[m]:null;scope=key;rows.push(commands||[m]);
  }
  return rows;
}
export function decorateNativeStatus(root,s,view,orbState){
  const button=root.querySelector('.hub-composer-actions button.ant-btn-primary,.hub-composer-actions button.ant-btn-dangerous');
  if(button){button.classList.add('hub-ai-orb');button.dataset.aiState=orbState;button.setAttribute('aria-description',view.label);}
  const list=root.querySelector('.thin-scrollbar > .space-y-4.px-4.pt-4');
  if(!list)return;
  const rows=timelineRows(s.messages),nodes=[...list.children];
  const mark=(node,state,isActive=false)=>{if(!node)return;node.classList.add('hub-ai-row');node.dataset.aiState=state;node.dataset.aiActive=String(isActive);};
  rows.forEach((items,index)=>{
    const node=nodes[index];if(!node)return;
    const isTool=items[0].role==='tool',isError=items[0].role==='error';
    if(!isTool&&!isError)return;
    const live=items.some(m=>view.activeIds.includes(m.id));
    let state=live?'running':items.some(m=>itemStatus(m)==='error')?'error':items.every(m=>itemStatus(m)==='success')?'success':'idle';
    if(s.sending||s.waiting){if(items.some(m=>m.detail?.kind==='reasoning'&&itemStatus(m)==='thinking'&&(!m.turnId||m.turnId===s.activeTurnId)))state='thinking';}
    mark(node,state,live);
    node.querySelector(':scope > details > summary')?.classList.add('hub-ai-row-heading');
    if(items.length>1){
      const entries=node.querySelectorAll(':scope > details > div > div');
      items.forEach((item,i)=>{const live=view.activeIds.includes(item.id),status=itemStatus(item);mark(entries[i],status==='running'&&!live?'idle':status,live);});
    }
  });
  const approvalCount=Number(!!s.pendingTool)+(s.pendingApprovals?.length||0);
  for(let i=0;i<approvalCount;i++)mark(nodes[rows.length+i],'approval');
}
