import fs from 'node:fs';
import path from 'node:path';
import {assertProjectIdentity} from './access.mjs';
import {generatePlannerPrompt,genres,tasks,plannerModules,mechanismPresets,mechanismChoice,mapInstructions} from './game-planner.mjs';
import {splitModel,classifyModelError} from '../settings/ownership.mjs';
import {requireConfiguredModel} from '../executor-opencode/opencode/client.mjs';
import {attachmentParts} from '../../apps/web/src/canvas-context/context.mjs';
import {readPlannerModelChoice,resolvePlannerModel} from './planner-model.mjs';

// Existing native transport and credential owner only. No Agent, tool dispatcher or game I/O.
export function plannerAIInput(draft,project){
  const keys=['genre','task','newLevelName','sceneRef','connection','mechanism','mechanismPreset','mechanismAction','mapOperation','mapRedoScope','mapRedoConfirmed','moduleIds','parameters','description','depth','intentSelections'];
  const d=Object.fromEntries(keys.filter(k=>Object.hasOwn(draft||{},k)).map(k=>[k,draft[k]]));
  if(!Array.isArray(d.moduleIds)||!d.parameters||typeof d.parameters!=='object'||Array.isArray(d.parameters)||typeof d.description!=='string')throw Error('PLANNER_INVALID_INPUT');
  // Reuse R3 validation. Server does not accept a client claim of verified resource existence.
  generatePlannerPrompt({...d,sceneVerified:false},{project,ready:true});
  return {userOriginal:d.description,project:{name:project.name,projectId:project.projectId,rootPath:project.rootPath},
    genre:genres.find(g=>g.id===d.genre)?.label,task:tasks.find(t=>t.id===d.task)?.label,selectionAuthority:{genre:d.intentSelections?.genre===true?'用户明确选择':'界面默认参考，不能覆盖原文',task:d.intentSelections?.task===true?'用户明确选择':'界面默认参考，不能覆盖原文'},
    targetMechanism:{preset:mechanismPresets.find(m=>m.id===mechanismChoice(d))?.label||'',custom:d.mechanism||'',operation:d.mechanismAction},
    targetScene:{ref:d.sceneRef||'',verification:'未在策划请求中读取文件；执行前必须核实'},newLevelName:d.newLevelName||'',connection:d.connection||'',
    modules:plannerModules.filter(m=>d.moduleIds.includes(m.id)),parameters:d.parameters,depth:d.depth,
    mapProtection:mapInstructions(d),scope:!d.intentSelections?.task?'任务选择为界面默认参考；以用户原文明确的新建/修改/机制意图为准。新建不覆盖旧场景；修改限指定目标与必要依赖；未授权工程禁止操作。':d.task==='new-level'?'创建新场景及必要脚本；不覆盖原场景；仅在用户要求时连接现有关卡。':'仅修改指定目标与必要依赖；保留未要求修改的地图、敌人、事件和机制；不得以新地图替代修改。'};
}
export const plannerAISystem=`你是专业Godot游戏策划师。本次仅输出供用户预览、编辑、随后自行发送的开发Prompt，不执行开发。无工具权限，不读取文件，不调用MCP、命令或Godot，不声称已检查工程或实现/验证成功。
用户完整自然语言原文是核心，优先于界面默认游戏类型/任务。selectionAuthority标明哪些是明确选择、哪些仅为默认参考：默认值不构成用户约束；按原文明确意图组织新建/修改/机制任务。用户明确选择与原文实质冲突时，保留双方并醒目标注关键待确认问题，不能擅自覆盖。预设机制和实际勾选模块仅作参考，不是机制白名单；无机制、无模块、无参数也应根据原文生成专业方案。未选推荐不自动成为开发任务。
理解并拆分需求，给出专业、可操作的玩法关系、开发顺序和每项关键需求的实际验收。原创机制不受预设模块限制；仅加入满足本次目标所需的系统。原始需求完整保留在第五章，并参与目标、设计、联动和验收规划。
保留八章：一、任务目标与预期体验；二、现有Godot工程检查；三、场景与系统设计；四、玩法执行顺序及事件连接；五、用户指定的全部参数和要求；六、现有素材及玩法机制复用；七、实际Godot执行与必要验证；八、交付结果与问题报告。内容重点随需求改变。第五章只保留原文和必要结构化参数，不粘贴内部JSON、模块元数据或重复整套模板。
后续执行AI先核实真实工程、目标场景和必要依赖，不能虚构已有节点、脚本、资源或接口。事实能确定的事项自主处理；合理低风险默认值可自主采用并在结果说明，不要求每个细节询问用户。仅关键且无法从工程确定的歧义、实质需求冲突、不可逆或高风险操作须确认；不得强制逐步审批。体力、弹药等词先结合真实工程辨明含义，仍存在会改变用户目标的歧义时再确认，不能凭空假定接口或新增并行系统。
新建不覆盖已有场景；修改仅限指定目标与必要依赖，保留未要求修改的玩法；不操作未授权工程。地图重做遵守范围确认与可恢复保护。优先复用真实素材、Skills和既有机制，不重建整套核心系统。
状态机、算法、建议参数与实现顺序是可调整设计，执行AI可据工程事实采用等效或更合适的实现；用户明确要求、工程保护与实际验收是必须满足的约束。不设机制白名单、脚本数量、工具调用次数或固定审批阶段上限。
升级奖励须覆盖用户指定的每类奖励及实际数值联动和分别验收。已选三选一时，每次从有效奖励池展示三个选项、选一生效后恢复流程，不把四类奖励缩成三类。未要求的复杂成长系统不可强加。原创Boss等机制按实际需求设计必要的观测、状态变化、反馈、反制与验证；未知现有结构标为执行前核实，建议数值不是用户已指定值。
按depth调整展开程度：quick突出用户目标、具体玩法、清晰开发顺序和可观察验收，合并重复检查与说明；professional完整展开必要的机制、状态、依赖、边界和测试，仍避免堆砌。两种模式都保留八章、真实工程检查和保护。
验收必须对应真实交互和游戏效果，截图或代码静态检查不代替玩法验证；环境受限如实列出未验证项。只返回中文开发Prompt正文，不输出工具调用、内部JSON或执行声明。`;


// A short, credential-free description of a failed model call for diagnostics: status, error name and a clipped message with anything that looks
// like a key, bearer token or request header removed. It is attached to the thrown error as `detail`; the error code itself stays the contract.
export function safeErrorDetail(error){
  const clean=s=>String(s??'').replace(/(sk-|key[-_ ]?)[A-Za-z0-9_-]{6,}/gi,'$1***').replace(/bearer\s+\S+/gi,'bearer ***').replace(/\*{4}[A-Za-z0-9]{2,}/g,'****').slice(0,400);
  return {name:clean(error?.name),status:error?.status||error?.statusCode||error?.data?.statusCode||null,message:clean(error?.data?.message||error?.message)};
}

// One project at a time across the one-shot generator and the planner conversation (both share this guard).
export const plannerPending=new Set();
// One isolated, tool-less model call. The session lives in `state/planner-text`, outside every project, so the executor's per-project
// activity (`/session/status?directory=<project>`) never counts it as a running AI task. Shared by createPlannerAI and the planner conversation.
// `images` are [{type,name,dataUrl}] exactly as the execution input box submits them; they become `file` parts through the same
// attachmentParts() the executor uses, so the part format and the limits are identical. A model without image input is refused up front.
export async function callPlannerModel({state,available,native,system,text,signal,images=[]}){
  let executor,session,query,stopped=false;
  const timeout=AbortSignal.timeout(180000),abort=signal?AbortSignal.any([signal,timeout]):timeout;
  try{
    abort.throwIfAborted();executor=await available();abort.throwIfAborted();
    const config=await native(executor,'/global/config'),directory=path.join(state,'planner-text');
    query='?directory='+encodeURIComponent(directory);
    fs.mkdirSync(directory,{recursive:true});
    const effective=await native(executor,'/config'+query);
    const catalog=await native(executor,'/provider'+query),{model,note:modelNote}=resolvePlannerModel({choice:readPlannerModelChoice(state),catalog,defaultModel:config.model||effective.model,splitModel,requireConfiguredModel});
    let imageParts=[];
    if(images.length){
      try{imageParts=attachmentParts(images,catalog.all.find(p=>p.id===model.providerID)?.models[model.modelID]);}
      catch(e){throw Error(/视觉能力/.test(e.message)?'PLANNER_IMAGE_NOT_SUPPORTED':/too large/.test(e.message)?'PLANNER_IMAGE_TOO_LARGE':'PLANNER_IMAGE_INVALID');}
    }
    abort.throwIfAborted();
    // Deny all permissions removes native and MCP tool definitions before Provider dispatch.
    // A custom title avoids the runtime's automatic title-generation model call.
    session=await native(executor,'/session'+query,'POST',{title:'KOKORA planner text only',permission:[{permission:'*',pattern:'*',action:'deny'}]});
    if(!Array.isArray(session.permission)||!session.permission.some(r=>r.permission==='*'&&r.pattern==='*'&&r.action==='deny')||session.permission.some(r=>r.action!=='deny'))throw Error('PLANNER_ISOLATION_FAILED');
    abort.throwIfAborted();
    const response=await native(executor,'/session/'+session.id+'/message'+query,'POST',{
      model,system,tools:{},parts:[{type:'text',text},...imageParts],
    },180000,abort);
    if(response.info?.error)throw Object.assign(Error('MODEL_RESPONSE_FAILED'),{nativeError:response.info.error});
    if(response.parts?.some(p=>p.type==='tool'))throw Error('PLANNER_UNEXPECTED_TOOL');
    const reply=response.parts?.filter(p=>p.type==='text'&&!p.ignored&&!p.synthetic).map(p=>p.text).join('\n').trim();
    if(!reply)throw Error('PLANNER_EMPTY_RESPONSE');
    return {text:reply,model: model.providerID+'/'+model.modelID,cost:response.info?.cost??null,tokens:response.info?.tokens??null,tools:0,...(modelNote?{plannerModelNote:modelNote}:{})};
  }catch(e){
    if(abort.aborted)throw Error(signal?.aborted?'PLANNER_CANCELLED':'PLANNER_TIMEOUT');
    const code=e.code||e.message;
    if(code?.startsWith('PLANNER_')||['MODEL_NOT_CONFIGURED','MODEL_NOT_FOUND','AUTH_NOT_CONFIGURED','RUNTIME_OFFLINE'].includes(code))throw Error(code);
    const failure=Error(classifyModelError(e.nativeError||e));failure.detail=safeErrorDetail(e.nativeError||e);throw failure;
  }finally{
    if(session){
      try{await native(executor,'/session/'+session.id+'/abort'+query,'POST',{},10000);stopped=true;}catch{}
      if(stopped)try{await native(executor,'/session/'+session.id+query,'DELETE',undefined,10000);}catch{}
    }
  }
}

export function createPlannerAI({state,bindings,available,native}){
  return async function plannerGenerate(body,{signal}={}){
    const p=bindings.get(body?.project?.projectId);assertProjectIdentity(p,body.project);
    if(plannerPending.has(p.projectId))throw Error('PLANNER_BUSY');
    const input=plannerAIInput(body.draft,p);plannerPending.add(p.projectId);
    try{
      const result=await callPlannerModel({state,available,native,system:plannerAISystem,text:JSON.stringify(input),signal});
      return {text:result.text,model:result.model,projectId:p.projectId,cost:result.cost,tokens:result.tokens,tools:0};
    }finally{plannerPending.delete(p.projectId);}
  };
}
