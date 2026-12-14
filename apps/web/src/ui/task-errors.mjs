// User-facing projection only. Original task/native evidence is never rewritten.
const bounded=value=>String(value??'').slice(0,1600).replace(/(?:Bearer\s+)[^\s"']+/gi,'Bearer [已隐藏]').replace(/\b(?:sk-|sk_)[a-zA-Z0-9_-]{8,}/g,'[已隐藏]').replace(/((?:api[_-]?key|authorization|password|secret|credential|cookie|token)\s*[=:]\s*)[^\s,;]+/gi,'$1[已隐藏]');
const safe=value=>Array.isArray(value)?value.slice(0,16).map(safe):value&&typeof value==='object'?Object.fromEntries(Object.entries(value).filter(([key])=>!/key|authorization|password|secret|credential|cookie|token/i.test(key)).slice(0,20).map(([key,v])=>[key,safe(v)])):typeof value==='string'?bounded(value):value;
// Classification only: never retries requests or changes execution permissions.
export function providerBalanceFailure(error){
 const data=error?.data||{},status=Number(data.statusCode??error?.statusCode),text=[data.message,data.responseBody,error?.message].filter(v=>typeof v==='string').join(' ');
 return error?.code==='PROVIDER_INSUFFICIENT_BALANCE'||status===402||/insufficient[ _-]+(?:balance|quota)|余额不足/i.test(text)?{code:'PROVIDER_INSUFFICIENT_BALANCE',statusCode:Number.isFinite(status)?status:null,message:'模型服务商返回余额或额度不足，AI 已中断；这不是 Godot 导入失败。'}:null;
}
export function taskFailureView(result={}){
 const raw=result.error||result.name||'TASK_FAILED',diagnostic=result.safeDiagnostic||{},code=String(diagnostic.code||result.code||raw).match(/TASK_STATE_[A-Z_]+|CONTEXT_TOO_LARGE|READBACK_MISMATCH|MODEL_OUTPUT_LIMIT|UnknownError|EPERM|[A-Z][A-Z_]{3,}/)?.[0]||'TASK_FAILED';
 const beforeProvider=code==='CONTEXT_TOO_LARGE'&&diagnostic.stage==='CONTEXT_PREPARATION_BEFORE_PROVIDER';
 const validationMessage={MODULE_OUTSIDE_ROOM:'方案中有对象超出当前房间范围，校验已拒绝这份方案。',PLATFORM_DIMENSIONS_INVALID:'平台尺寸或摆放范围不符合当前房间要求，校验已拒绝这份方案。',PLAN_SCHEMA_INVALID:'提案参数不符合当前工具合同，校验未接受这份方案。',PRESERVE_VIOLATION:'方案涉及要求保留的对象，校验已阻止这项更改。',ENEMY_SUPPORT_INVALID:'敌人的站立或巡逻支撑范围不合法，校验已拒绝这份方案。'}[code];
 const what=code==='PROVIDER_INSUFFICIENT_BALANCE'?'模型服务商返回余额或额度不足，AI 已中断；这不是 Godot 导入失败。':beforeProvider?'AI请求尚未发送。KOKORA准备上下文时发现内容超出当前安全限制，项目没有被修改，也没有产生模型费用。':code==='LOOP_GUARD'?'AI没有取得新的有效进展，KOKORA已停止重复尝试。对话和工具反馈已保留，尚未自动采纳或应用；完整提案如已生成也会保留。':code==='CONTEXT_TOO_LARGE'?'KOKORA准备专业上下文时发现内容超出当前安全限制，提案尚未提交，请查看记录。':code==='READBACK_MISMATCH'?'当前项目或执行配置与提交时不一致，任务已停止。':code==='MODEL_OUTPUT_LIMIT'?'模型的附加说明未完整生成，请核对已保留的方案。':/TASK_STATE_|EPERM/.test(code)?'任务状态未能可靠保存，执行结果需要核对。':'AI 任务未完成，请查看已保留的记录。';
 const unknown=result.status==='unknown'||/UNKNOWN|TASK_STATE_|EPERM/.test(code);
 const changed=!!result.changes?.length||!!result.godotOperation;
 const effectLoop=code==='LOOP_GUARD'&&String(raw).includes('CREATOR_EFFECT_MISSING_NO_PROGRESS');
 const fields={what:effectLoop?'这次没有生成新的方案。当前仍保留上一版预览，没有修改草稿或游戏。我尝试继续生成更新方案，但没有取得有效的创作结果。':validationMessage||what,game:unknown?'修改结果尚待核实，请勿重复应用。':changed?'已记录文件或工具变化，请查看更改；失败不等于回滚。':'本次任务记录未发现游戏文件修改。',preserved:'原始对话、任务和失败证据已保留；未自动重试或回滚。',next:code==='PROVIDER_INSUFFICIENT_BALANCE'?'先核对已保存的工程成果，再到模型服务商检查余额或额度；不会自动重发收费请求。':unknown?'先核对更改和任务记录，再决定下一步。':validationMessage?'按校验反馈调整方案后重新预览；尚未采纳或应用。':'查看技术详情；核对当前项目后再手动操作。'};
 return {title:'AI 任务需要核对',...fields,technical:{code,stage:diagnostic.stage||result.stage||'NATIVE_TASK',contextBudget:safe(diagnostic.contextBudget??null),expected:safe(diagnostic.expected??null),actual:safe(diagnostic.actual??null),path:bounded(diagnostic.path||result.file||''),tool:bounded(diagnostic.tool||''),safeDiagnostic:bounded(diagnostic.message||raw),mismatches:safe(diagnostic.mismatches||[])}};
}
export function taskFailureText(result){const v=taskFailureView(result);return `发生什么：${v.what}\n是否已经修改游戏：${v.game}\n已经保留什么：${v.preserved}\n建议下一步：${v.next}`;}
export function taskDiagnostic(error){return {code:error.code||null,stage:error.contextBudget?.stage||error.readback?.stage||'TASK_EXECUTION',contextBudget:safe(error.contextBudget??null),path:error.file||'',message:bounded(error.message),mismatches:safe(error.readback?.mismatches||[])};}
export function nativeTaskDiagnostic(info){const balance=providerBalanceFailure(info.error);if(balance)return {...taskDiagnostic({code:balance.code,message:info.error?.data?.message||balance.message}),stage:'PROVIDER_RESPONSE',statusCode:balance.statusCode};const message=info.error?.data?.message||info.error?.name||'',prefix='CONTEXT_TOO_LARGE ';let budget;
 if(info.error?.name==='UnknownError'&&message.startsWith(prefix))try{const b=JSON.parse(message.slice(prefix.length));if(['CHAT_CONTEXT','CREATOR_CONTEXT'].includes(b.profile)&&Number.isInteger(b.bytes)&&b.limit===12000&&b.sections&&['CONTEXT_PREPARATION_BEFORE_PROVIDER','CREATOR_CONTEXT_TOOL'].includes(b.stage))budget=b;}catch{}
 return taskDiagnostic({code:budget?'CONTEXT_TOO_LARGE':message==='CONTEXT_TOO_LARGE'?'CONTEXT_TOO_LARGE':message.startsWith('LOOP_GUARD')?'LOOP_GUARD':info.error?.name,message,contextBudget:budget});}
export function appendTaskFailure(container,result){
 const v=taskFailureView(result),section=document.createElement('section');section.dataset.wbTaskError='true';
 for(const [label,text]of [['发生什么',v.what],['是否已经修改游戏',v.game],['已经保留什么',v.preserved],['建议下一步',v.next]]){const p=document.createElement('p');p.textContent=label+'：'+text;section.append(p);}
 const details=document.createElement('details'),summary=document.createElement('summary'),pre=document.createElement('pre');summary.textContent='查看技术详情';pre.textContent=JSON.stringify(v.technical,null,2);pre.style.whiteSpace='pre-wrap';pre.style.overflowWrap='anywhere';details.append(summary,pre);section.append(details);container.append(section);
}
