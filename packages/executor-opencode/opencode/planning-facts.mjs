import {taskFailureText,taskFailureView,nativeTaskDiagnostic} from '../../../apps/web/src/ui/task-errors.mjs';
// Copy only safe bounded native planning knobs, never credentials or routing.
export function planningToolAllowed(tool){return ['read','glob','grep','list','skill'].includes(tool)||/godot_arena_(plan_context|propose_plan)$/.test(tool)||/godot_request_product_play$/.test(tool);}
export function platformerPlanningToolAllowed(tool){return tool==='godot_platformer_propose_plan';}
export function planningBounds(previous, model) {
  const providerId=model?.providerID||model?.providerId,modelId=model?.modelID||model?.modelId;
  const limit=previous?.provider?.[providerId]?.models?.[modelId]?.limit;
  const positive=v=>Number.isInteger(v)&&v>0;
  if(!limit||!['context','input','output'].every(k=>positive(limit[k]))||
     limit.context>65536||limit.input>limit.context||limit.output>8192)return {};
  const result={provider:{[providerId]:{models:{[modelId]:{limit:{context:limit.context,input:limit.input,output:limit.output}}}}}};
  // Preserve this bounded native mode across reconnects; never copy arbitrary provider options.
  if(providerId==='deepseek'&&modelId==='deepseek-flash'&&previous.provider[providerId].models[modelId].options?.thinking?.type==='disabled')
    result.provider[providerId].models[modelId].options={thinking:{type:'disabled'}};
  if(previous.compaction?.auto===false)result.compaction={auto:false};
  const steps=previous.agent?.build?.steps;
  if(positive(steps)&&steps<=12)result.agent={build:{steps}};
  return result;
}

export function nativeErrorItem(info,sessionId,turnId){
  if(info.role!=='assistant'||!info.error)return null;
  const stopped=info.error.name==='MessageAbortedError';
  const itemId=info.id+':final-error';
  const failed={error:info.error.name,safeDiagnostic:nativeTaskDiagnostic(info)};
  return {id:sessionId+':'+turnId+':'+itemId,itemId,threadId:sessionId,turnId,
    role:'tool',text:stopped?'任务已停止；已保存的修改不会自动撤销。':taskFailureText(failed),
    detail:{kind:'command',status:stopped?'cancelled':'failed',output:stopped?'执行器已确认取消；取消不等于回滚。':JSON.stringify(taskFailureView(failed).technical)}};
}
