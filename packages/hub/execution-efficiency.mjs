// The fixed "execution efficiency" block. It reaches the executor by two routes that do not depend on the planner model or on any Skill being read:
//  1. appended to every task text the planner window fills into the execution box (planner-window-model.mjs, once, never duplicated);
//  2. part of the constant system text of every executor turn (capability-contract.mjs).
// Defaults only: the user's own words win, nothing here is a creation whitelist or a gate.
export const EXECUTION_EFFICIENCY_TITLE='【执行效率（默认做法，用户另有要求时以用户为准）】';
export const EXECUTION_EFFICIENCY_BODY='已有素材不逐个重新核实，同类素材批量检索、批量导入，清单只记录真正用到的；一批修改做完再做一次检查，不要每改一处就检查；大量重复的节点（护栏段、背景拼接、同类道具）用 GDScript 循环或脚本批量生成，不手写；截图只做最终验收，最多 1～2 张，同一截图失败 2 次就停下并如实报告失败原因与已验证内容；排查和验证用的临时场景、脚本放在 res://.kokora_tmp/，结束前删除，不要为截图或验证在工程里新建测试场景（用已有场景和相机位置参数）；不要用 read 直接读素材 PNG（体积大），用 hub_assets 查询取尺寸和动作名。';
export const EXECUTION_EFFICIENCY_BLOCK='\n\n'+EXECUTION_EFFICIENCY_TITLE+EXECUTION_EFFICIENCY_BODY;
export function withExecutionEfficiency(text){
 const t=String(text??'');
 return t.includes(EXECUTION_EFFICIENCY_TITLE)?t:t.replace(/\s+$/,'')+EXECUTION_EFFICIENCY_BLOCK;
}
