import {genres,tasks,plannerModules,parameterDefinitions,mechanismPresets,mechanismName,selectedParameters,recommendedGenre,recommendedModules} from './game-planner.mjs';
// The old planner form (game type, task type, parameters, mechanism preset) becomes an optional "quick start": it only composes the first user
// message of a normal planner conversation. The reply, the draft and the confirmation all go through the same flow as any other message.
export const emptyQuickStart=()=>({genre:'',task:'',newLevelName:'',mechanismPreset:'',mechanism:'',moduleIds:[],parameters:{},description:''});
export function quickStartMessage(d,limit=3800){
  const lines=['【快速开场】'];
  const genre=genres.find(g=>g.id===d.genre)?.label,task=tasks.find(t=>t.id===d.task)?.label;
  if(genre)lines.push('游戏类型：'+genre);
  if(task)lines.push('任务类型：'+task);
  if(d.newLevelName?.trim())lines.push('新关卡名称：'+d.newLevelName.trim());
  const mechanism=mechanismName(d);if(mechanism)lines.push('玩法机制：'+mechanism);
  const modules=plannerModules.filter(m=>(d.moduleIds||[]).includes(m.id));
  if(modules.length)lines.push('涉及模块：'+modules.map(m=>m.label).join('、'));
  const params=selectedParameters(d.moduleIds||[]).filter(id=>String(d.parameters?.[id]??'').trim()).map(id=>parameterDefinitions[id][0]+'='+String(d.parameters[id]).trim());
  if(params.length)lines.push('参数：'+params.join('；'));
  const description=String(d.description||'').trim();
  if(!description&&lines.length===1)throw Error('PLANNER_QUICKSTART_EMPTY');
  lines.push('我的具体要求：'+(description||'（暂未补充，请先向我提问）'));
  lines.push('请先和我讨论并确认关键问题；讨论成熟后再整理成方案和逐步任务。');
  const text=lines.join('\n');
  return text.length>limit?text.slice(0,limit-1)+'…':text;
}
export {genres,tasks,plannerModules,parameterDefinitions,mechanismPresets,selectedParameters,recommendedGenre,recommendedModules};
