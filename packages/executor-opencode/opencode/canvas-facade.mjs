import{registerPurposes}from'../../hub/asset-purposes.mjs';
import{capabilitySystemContext,capabilityRequestContext,normalizeHubPrompt,verifyCapabilityResult}from'../../hub/capability-contract.mjs';
// Compatibility facade for locked Canvas Agent 0.6.0; original HTTP/Canvas/MCP/storage remain unchanged.
import crypto from "node:crypto";
import fs from "node:fs";
import {taskStateVersion, updateTaskState, saveTaskResult} from '../../hub/godot/task-state.mjs';
import {submissionSnapshot,assertSubmissionReadback} from '../../hub/godot/task-preflight.mjs';
import {configGate,root as settingsRoot,splitModel} from '../../settings/ownership.mjs';
import {matchesStarter as legacyMatchesStarter} from '../../hub/godot/starter.mjs';
import { OpenCodeExecutor,requireConfiguredModel } from "./client.mjs";
import {replyProjection} from './stream-projection.mjs';
import {nativeErrorItem}from './planning-facts.mjs';
import { bindings, locations, connection } from "../../hub/runtime.mjs";
import { freezeTask } from "../../hub/project/binding.mjs";
import {
  normalizeSelection,
  attachmentParts,
} from "../../../apps/web/src/canvas-context/context.mjs";
import { snapshot, changes } from "../../hub/result-bridge/changes.mjs";
import {observeTaskFiles} from "../../hub/result-bridge/observe.mjs";
import { captureTask, isGodot as legacyIsGodot, operationFact } from "../../hub/godot/service.mjs";
import {freezeArenaPlan,arenaPlanInstruction} from '../../hub/survivor/plan-task.mjs';
import {freezePlatformerPlan} from '../../hub/platformer/plan-task.mjs';
import {structuredPlanInstruction} from '../../hub/platformer/plan-dispatch.mjs';
import {freezeMetroidvaniaPlan} from '../../hub/metroidvania/plan-task.mjs';
import {priorConversation} from '../../hub/metroidvania/agent-continuation.mjs';
import {conversationInstruction as metroidvaniaInstruction} from '../../hub/metroidvania/plan-dispatch.mjs';
import {supported as legacyMetroidvaniaConversation} from '../../hub/metroidvania/canvas/service.mjs';
import {taskFailureText,taskDiagnostic,nativeTaskDiagnostic} from '../../../apps/web/src/ui/task-errors.mjs';
import {runCreatorTask} from '../same-task-continuation.mjs';
import {taskResult,internalFeedback} from '../task-effect.mjs';
import {hubHistory,hubTaskOutcome} from '../../hub/task-history.mjs';
const projectId = process.env.WORKBENCH_PROJECT_ID;
// Registration only: Hub uses the same native loop/file tools, never legacy Creator adapters.
const hubMode=process.env.WORKBENCH_RUNTIME_MODE==='hub';
const isGodot=p=>!hubMode&&legacyIsGodot(p),matchesStarter=p=>!hubMode&&legacyMatchesStarter(p),metroidvaniaConversation=p=>!hubMode&&legacyMetroidvaniaConversation(p);
const project = bindings.get(projectId);
const executor = new OpenCodeExecutor(
  process.env.WORKBENCH_OPENCODE_URL,
  project.rootPath,
);
const api = (...args) => executor.request(...args);
const subscribe = (...args) => executor.streamEvents(...args);
const sameRoot = (a, b) =>
  a.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase() ===
  b.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
async function selectedModel() {
  const native = await api('/global/config');
  // Before first explicit Settings save, preserve the existing effective native configuration.
  return splitModel(native.model || (await api('/config')).model);
}
const EVIDENCE = locations(projectId).dir;
let running = null;
const approvals = new Map();
export class CodexSkillLookupError extends Error {
  constructor(message, statusCode = 501) {
    super(message);
    this.statusCode = statusCode;
  }
}
function unsupported() {
  throw new CodexSkillLookupError(
    "This adapter does not expose Codex skills",
    501,
  );
}
export const resolveCodexSkill = unsupported,
  configureCodexSkill = unsupported,
  generateCodexSkillDraft = unsupported;
export async function listCodexSkills() {
  return { cwd: project.rootPath, skills: [], errors: [] };
}
export async function listCodexModels() {
  const chosen=await selectedModel(), modelId=chosen.providerID+'/'+chosen.modelID;
  return {
    data: [
      {
        id: modelId,
        model: modelId,
        displayName: "OpenCode · " + modelId + " (BYOK)",
        description: "Project-bound OpenCode executor",
        isDefault: true,
        // The locked host hides models without an effort entry. This is its
        // compatibility label only; runProjectTurn retains native Provider options.
        supportedReasoningEfforts: [{reasoningEffort:"low",description:"使用当前 OpenCode 模型配置"}],
        defaultReasoningEffort: "low",
      },
    ],
  };
}
export function isRecoverableThreadError() {
  return false;
}
export function summarizeCodexThread(s) {
  return {
    id: s.id,
    sessionId: s.id,
    name: s.title,
    preview: s.title,
    cwd: s.directory,
    status: "idle",
    source: "opencode",
    createdAt: Math.floor((s.time?.created || Date.now()) / 1000),
    updatedAt: Math.floor((s.time?.updated || Date.now()) / 1000),
  };
}
async function prepare(emit) {
  const mcp = await api("/mcp");
  const status = mcp["infinite-canvas"]?.status;
  emit("agent_bootstrap", {
    type: "mcp.startup",
    phase: "preheat",
    name: "infinite-canvas",
    status: status === "connected" ? "ready" : "failed",
    error: status === "connected" ? null : "OpenCode MCP not connected",
  });
  emit("agent_bootstrap", {
    type: "mcp.complete",
    phase: "preheat",
    services: [
      {
        name: "infinite-canvas",
        authStatus: status === "connected" ? "loggedIn" : "notLoggedIn",
      },
    ],
  });
  if (status !== "connected")
    throw new Error("OpenCode native Canvas MCP discovery failed");
}
export async function startCodexThread(emit) {
  await prepare(emit);
  const s = await executor.createSession(project.name);
  bindings.session(projectId, s.id);
  return summarizeCodexThread(s);
}
export async function listCodexThreads() {
  return {
    data: (await api("/session"))
      .filter((s) => sameRoot(s.directory, project.rootPath))
      .map(summarizeCodexThread),
    nextCursor: null,
  };
}
function history(messages, id) {
  if(hubMode){let receipt;try{receipt=JSON.parse(fs.readFileSync(EVIDENCE+'/result.json','utf8'));}catch{}return hubHistory(messages,id,receipt);}
  let turn = "";
  const settled = [];
  const out = [];
  const logical=new Map(),lastText=new Map();
  for(const m of messages){const feedback=m.parts.find(internalFeedback);if(feedback)logical.set(m.info.id,feedback.metadata.kokora.logicalTaskId);}
  for(const m of messages)if(m.info.role==='assistant'&&m.parts.some(p=>p.type==='text'))lastText.set(logical.get(m.info.parentID)||m.info.parentID,m.info.id);
  for (const m of messages) {
    if (m.info.role === "user") {
      turn = logical.get(m.info.id)||m.info.id;
      if(!logical.has(m.info.id))settled.push(turn);
    }
    const finalError=nativeErrorItem(m.info,id,turn);
    if(finalError)out.push(finalError);
    for (const p of m.parts) {
      if(internalFeedback(p))continue;
      if(p.type==='text'&&m.info.role==='assistant'&&[...logical.values()].includes(turn)&&lastText.get(turn)!==m.info.id)continue;
      const role =
        m.info.role === "user"
          ? "user"
          : p.type === "text"
            ? "assistant"
            : "tool";
      if (!["text", "tool"].includes(p.type)) continue;
      out.push({
        id: id + ":" + turn + ":" + p.id,
        itemId: p.id,
        threadId: id,
        turnId: turn,
        role,
        text: p.type === "tool" ? p.tool + " " + p.state.status : m.info.role === "user" ? visiblePrompt(p.text || "") : taskResult(p.text || "").text,
        detail:
          p.type === "tool"
            ? {
                kind: "command",
                status: p.state.status,
                output: p.state.output || "",
              }
            : undefined,
      });
    }
  }
  return { messages: out, settledTurnIds: settled, historyReady: true };
}
function visiblePrompt(value) {
  const marker = "\nFrozen Canvas selection: ";
  const at = value.lastIndexOf(marker);
  if (at < 0) return value;
  try {
    if (Array.isArray(JSON.parse(value.slice(at + marker.length)))) return value.slice(0, at);
  } catch {}
  return value;
}
export async function readCodexThread(_emit, id) {
  const s = await api("/session/" + id);
  if (!sameRoot(s.directory, project.rootPath))
    throw new Error("Session belongs to another project");
  bindings.session(projectId, id);
  return {
    thread: summarizeCodexThread(s),
    ...history(await api("/session/" + id + "/message"), id),
  };
}
export async function resumeCodexThread(emit, id) {
  await prepare(emit);
  return readCodexThread(emit, id);
}
export async function archiveCodexThread() {
  throw new Error("Archival intentionally out of R3 scope");
}
export async function interruptCodexTurn(id) {
  if(!running){
    // After an Agent restart the native session can still be running. Abort only this project's session.
    if(!id)return false;
    const session=await api('/session/'+id);
    if(!sameRoot(session.directory,project.rootPath))throw Error('当前会话不属于此工程，未发送停止请求。');
    const status=await api('/session/status');
    if(!status[id]||status[id].type==='idle')return false;
    if(await executor.cancel(id)!==true)throw Error('原生执行器未确认停止请求，请查看执行详情；当前任务仍保留。');
    return true;
  }
  if(id&&id!==running.id)return false;
  const current=running;
  current.cancelRequested=true;
  try{if(await executor.cancel(current.id)!==true)throw Error('STOP_NOT_ACKNOWLEDGED');}
  catch{current.cancelRequested=false;throw Error('停止请求未确认，任务状态保留；请检查连接后再试，未强制结束后台。');}
  current.cancelled=true;
  if (isGodot(project)) {
    const f=EVIDENCE+"/godot-task.json";
    if(fs.existsSync(f))updateTaskState(f,{projectId,sessionId:running.id,turn:running.turn},task=>{task.cancelled=true;});
  }
  return true;
}
export async function resolveCodexApproval(id, decision) {
  const a = approvals.get(id);
  if (!a) return false;
  await api("/permission/" + id + "/reply", "POST", {
    reply:
      decision === "accept"
        ? "once"
        : decision === "acceptForSession"
          ? "always"
          : "reject",
  });
  approvals.delete(id);
  a.emit("codex_approval_resolved", { requestId: id });
  return true;
}
export async function runCodexTurn(
  prompt,
  lifecycleEmit,
  attachments = [],
  o = {},
) {
  const diagnosticId="KAI-"+crypto.randomUUID().slice(0,12);
  try {
    await runProjectTurn(prompt, lifecycleEmit, attachments, {...o,diagnosticId});
  } catch (error) {
    lifecycleEmit("agent_error", { message: error.message==='MODEL_NOT_CONFIGURED'?'请先在 AI 模型设置中配置服务商、保存 Key 并选择模型。未发送模型请求。':error.message });
    running = null;
    o.onFinish?.();
  }
}
async function runProjectTurn(prompt, lifecycleEmit, attachments = [], o = {}) {
  if(hubMode)prompt=normalizeHubPrompt(prompt,attachments);
  const binding = bindings.get(projectId);
  if ((binding.status || "ACTIVE") !== "ACTIVE") throw new Error("项目已归档或在回收站，恢复后才能执行任务");
  const task = freezeTask(binding, o.threadId);
  const diagnosticId=o.diagnosticId;
  running={id:task.sessionId,turn:null,cancelled:false,connectionError:null};
  const priorTaskVersion = isGodot(binding) ? taskStateVersion(EVIDENCE+'/godot-task.json') : undefined;
  const continuity=metroidvaniaConversation(binding)&&fs.existsSync(EVIDENCE+'/godot-task.json')?
    priorConversation(JSON.parse(fs.readFileSync(EVIDENCE+'/godot-task.json')),fs.existsSync(EVIDENCE+'/result.json')?JSON.parse(fs.readFileSync(EVIDENCE+'/result.json')):null,binding):{};
  const before = hubMode ? null : snapshot(task.rootPath);
  let fileObservation,capabilityVerification;
  const observeChanges=async()=>{if(!hubMode)return {changes:changes(before,snapshot(task.rootPath))};try{return fileObservation?await fileObservation.finish():{changes:[],observation:{complete:false,warnings:["OBSERVATION_NOT_STARTED"]}};}catch{return {changes:[],observation:{complete:false,warnings:["OBSERVATION_UNAVAILABLE"]}};}};
  let observationStatus;
  let resultError = null;
  let safeDiagnostic = null;
  let hubOutcome = null;
  let finalizedChanges;
  let hubAssets = null;
  const nativeSnapshots = new Map();
  let captured = false;
  const chosenModel=await configGate(settingsRoot,async()=>{
    const chosen=await selectedModel();
    if(hubMode)requireConfiguredModel(await api('/provider'),chosen);
    if (!isGodot(binding)) fs.writeFileSync(EVIDENCE+'/result.json',JSON.stringify({...task,model:chosen,status:'running',changes:[]}));
    return chosen;
  },{task:true});
  const submissionBaseline=isGodot(binding)?submissionSnapshot(binding,chosenModel,
    JSON.parse(fs.readFileSync(EVIDENCE+'/opencode.json','utf8'))):null;
  const id = task.sessionId,
    turn =
      "msg_" + Date.now().toString(16) + crypto.randomBytes(8).toString("hex");
  const emit = o.appEmit || lifecycleEmit;
  const scope = { thread_id: id, turn_id: turn };
  const roles = new Map();
  const activeParts = new Map();
  const startedTools = new Set();
  let streamCount = 0;
  const stop = new AbortController();
  const send = (type, extra = {}) =>
    emit("agent_event", { agent: "opencode", type, ...scope, ...extra });
  const replies=replyProjection(send);
  const effectControlled=metroidvaniaConversation(binding);
  const observedParts=new Map();
  const onEvent = (e) => {
    const t = e.syncEvent?.type?.replace(/\.1$/, "") || e.type;
    const p = e.syncEvent?.data || e.properties || {};
    const session = p.sessionID || p.info?.sessionID || p.part?.sessionID;
    if (session !== id) return;

    if(hubMode&&t==="session.error"&&p.error&&running?.id===id)running.nativeError=p.error;
    if (t === "message.updated") {
      roles.set(p.info.id, p.info.role==='assistant'&&hubMode&&p.info.parentID!==turn?'other':p.info.role);
      if (p.info.error && !hubMode)
        send("item.completed", {
          item: { id: p.info.id, type: "error", message: taskFailureText({error:p.info.error.name}) },
        });
    }
    if (
      t === "message.part.delta" &&
      roles.get(p.messageID) === "assistant" &&
      p.field === "text"
    ) {
      streamCount++;
      if(!effectControlled)replies.text(p.partID,p.delta,true);
    }
    if (t === "message.part.updated") {
      const part = p.part;
      if (roles.get(part.messageID) !== "assistant") return;
      if(hubMode){
        const value=JSON.stringify(part);
        if(observedParts.get(part.id)===value)return;
        observedParts.set(part.id,value);
      }
      if (part.type === "text") {
        activeParts.set(part.id, part);
        if(!effectControlled)replies.text(part.id,part.text);
      }
      if (
        part.type === "tool" &&
        ["completed", "error"].includes(part.state.status)
      )
        send("item.completed", {
          item: {
            id: part.id,
            type: "command_execution",
            command: hubMode?part.tool+' '+JSON.stringify(part.state.input||{}):part.tool,
            cwd: o.cwd,
            status: part.state.status === "error" ? "failed" : "completed",
            aggregated_output: part.state.output || part.state.error || "",
            exit_code: part.state.status === "error" ? 1 : 0,
          },
        });
      else if (part.type === "tool" && !startedTools.has(part.id)) {
        startedTools.add(part.id);
        send("item.started", {
          item: {
            id: part.id,
            type: "command_execution",
            command: hubMode?part.tool+' '+JSON.stringify(part.state.input||{}):part.tool,
            cwd: o.cwd,
          },
        });
      }
    }
    if (t === "permission.asked") {
      approvals.set(p.id, { emit });
      emit("codex_approval", {
        requestId: p.id,
        method: "item/commandExecution/requestApproval",
        command: p.permission + " " + (p.patterns || []).join(", "),
        cwd: o.cwd,
        reason: ['read','glob','grep','list'].includes(p.permission) ? 'KOKORA 请求读取当前工作区文件' : 'KOKORA 请求执行工作区操作，请确认权限',
        ...scope,
      });
    }
  };
  try {
    if (o.skill)
      throw new Error("OpenCode skills are not exposed by this adapter");
    const providers = await api("/provider");
    const model = providers.all.find((p) => p.id === chosenModel.providerID)?.models[chosenModel.modelID];
    const images = attachmentParts(attachments, model);
    const c = connection(projectId);
    const canvas = await fetch(c.url + "/api/tools", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-canvas-agent-token": c.token,
      },
      body: JSON.stringify({ name: "canvas_get_state", input: {} }),
    }).then((r) => r.json());
    if (!canvas.ok || canvas.result.projectId !== task.canvasId)
      throw new Error("当前画布与工程绑定不一致，请通过工程节点打开项目");
    const selected = await fetch(c.url + "/api/tools", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-canvas-agent-token": c.token,
      },
      body: JSON.stringify({ name: "canvas_get_selection", input: {} }),
    }).then((r) => r.json());
    if (!selected.ok) throw new Error("Canvas selection capture failed");
    // Hub positions and asset references must belong to the same captured state.
    const context = normalizeSelection(hubMode?{nodes:(canvas.result.nodes||[]).filter(n=>(canvas.result.selectedNodeIds||[]).includes(n.id))}:selected.result);
    if(hubMode){
      // Freeze the existing snapshot's source preference for this task only.
      const p=canvas.result.hubAssets?.currentPackage;
      hubAssets={currentPackage:p?{packageId:p.packageId,version:p.version}:null,references:canvas.result.hubAssets?.references||[]};
      const file=EVIDENCE+'/result.json',receipt=JSON.parse(fs.readFileSync(file,'utf8'));
      fs.writeFileSync(file,JSON.stringify({...receipt,turn,hubAssets}));
      if(canvas.result.hubCapabilities)context.push({type:'hub_capabilities',title:'KOKORA Hub existing read-only pages and source evidence',metadata:canvas.result.hubCapabilities});
      context.push({type:'hub_resources',title:'Current package default; personal imports and game resources remain available',metadata:hubAssets});
    }
    const hierarchy=canvas.result.nodes?.find(n=>n.id==='workbench-hierarchy')?.metadata?.hierarchyState;
    if(hierarchy){
      if(context.some(n=>n.metadata?.hierarchyScope&&n.metadata.hierarchyScope.id!==hierarchy.active))throw Error('层级在提交期间变化，请核对当前目标后重新发送');
      context.push({type:'hierarchy_scope',id:'workbench-hierarchy',title:'Frozen navigation scope',metadata:{hierarchyScope:{id:hierarchy.active,profileHash:hierarchy.profileHash}}});
    }
    const worldContext=canvas.result.nodes?.find(n=>n.id==='workbench-world')?.metadata?.worldContext;
    if(worldContext)context.push({type:'world_scope',id:'workbench-world',title:worldContext.sceneLayout?'Frozen Scene Layout. Read scene_plan_context then scene_propose_plan only. No file/tscn writes; user applies later.':'Frozen world design scope. Read world_plan_context, then submit world_propose_plan only. No direct Canvas or Godot/file writes.',metadata:{worldContext}});
    if(!hubMode)captureTask(binding, context, EVIDENCE, turn, priorTaskVersion,{conversation:metroidvaniaConversation(binding)});
    captured = true;
    const arenaPlan=hubMode?null:freezeArenaPlan(binding,canvas.result,context,EVIDENCE,turn,chosenModel);
    const platformerPlan=hubMode?null:await freezePlatformerPlan(binding,canvas.result,context,EVIDENCE,turn,chosenModel,prompt);
    const metroidvaniaPlan=hubMode?null:await freezeMetroidvaniaPlan(binding,canvas.result,context,EVIDENCE,turn,chosenModel,prompt,continuity);
    if (isGodot(binding)) saveTaskResult(EVIDENCE+'/godot-task.json',{projectId:task.projectId,sessionId:id,turn},{...task,model:chosenModel,turn,status:'running',changes:[]});
    fs.writeFileSync(
      EVIDENCE + "/context-summary.json",
      JSON.stringify(
        context.map((x) => ({
          type: x.type,
          id: x.id,
          path: x.path,
          mime: x.mime,
          title: x.title,
        })),
        null,
        2,
      ),
    );
    const contextText = "Frozen Canvas selection: " + JSON.stringify(platformerPlan?{projectId:platformerPlan.projectId,canvasId:platformerPlan.canvasId,selectedInstanceIds:platformerPlan.selection}:context);
    const thread = await api("/session/" + id);
    if (thread.directory.replaceAll("\\", "/") !== o.cwd.replaceAll("\\", "/"))
      throw new Error("OpenCode session working directory mismatch");
    if(submissionBaseline)assertSubmissionReadback(submissionBaseline,
      submissionSnapshot(bindings.get(projectId),await selectedModel(),
        JSON.parse(fs.readFileSync(EVIDENCE+'/opencode.json','utf8'))));
    if(running.cancelled)throw Error('TASK_CANCELLED');
    if(hubMode)fileObservation=observeTaskFiles(task.rootPath);
    Object.assign(running,{id,turn});
    o.onStart?.();
    o.onThread?.(id);
    o.onTurn?.(turn);
    send("turn.started", { turn: { id: turn } });
    const events = subscribe(onEvent, stop.signal).catch(() => {});
    try {
      const nativeRequest = {
        messageID: turn,
        model: chosenModel,
        agent: "build",
        system: metroidvaniaPlan ? metroidvaniaInstruction : platformerPlan ? structuredPlanInstruction : arenaPlan ? arenaPlanInstruction :
          (matchesStarter(binding)?"KOKORA Survivor Starter task: first use native skill to load game-master and the relevant specialist Skills. Skill discovery alone is not use. Use one Agent/session; select and explain the existing owner before changing it. For optional installed dash in 0.2.0-dev.1 use survivor_set_dash on the frozen Player/config fingerprint. Other behavior changes may use survivor_update_player_script on the frozen Player script. For unavailable capabilities report a minimal plan. No direct edit/bash write bypass. " : "") +
          (isGodot(binding) ? "Godot task: use godot_read_scene and godot_set_property_and_save. The selected metadata.godot fixes project/scene/nodePath/sourceHash. Never bypass rejected or stale targets through file or shell edits. Stop and ask for refresh when invalid. Scene definitions differ from instances. Native editor save and independent disk read are required; game runtime is separate. " : "") +
          "You are OpenCode using the user-selected native Provider and model, not Codex. The project, working directory and Canvas context are frozen for this task. Prefer native read/edit/write tools for file work; do not use shell commands for ordinary file inspection or edits. For Canvas-related requests use the native Canvas MCP tools. Read/edit only the frozen project root. Never access credentials or unrelated projects. Dangerous actions, deletion, installs, external publishing and outside-root access require native permission approval. Patch deletion is blocked; use a separately approved native shell action for explicit deletion requests. Preserve unrelated content and styles.",
        parts: [{ type: "text", text: platformerPlan ? prompt : prompt + (metroidvaniaPlan ? "" : "\n" + contextText) }, ...images],
      };
      nativeRequest.system += "\n回复语言偏好：除非用户明确要求其他语言，面向用户的任务进度说明、操作解释和最终回复默认使用简体中文。文件路径、代码、命令、API 参数、JSON 字段及原始技术错误保留原文；无需翻译或改写工具的原始输出。";
      if(hubMode)nativeRequest.system += '\n面向用户的助手名称是 KOKORA AI。若本轮有值得继续的具体工作，在同一正式最终回复末尾使用“## 后续建议”小节，以列表给出通常2～3条可直接发送的自然语言需求，依据真实成果、未验证项和用户目标自主决定，也可以更少或不提供。运行中不要写完成建议；不要额外请求模型、编造完成项或强制固定步骤。';
      if(hubMode)nativeRequest.system += '\nKOKORA Godot resources: hub_assets reads the current compendium data. Its default package is the user selection frozen in this request, not a historical test package. scope project gives personal user imports; scope game gives existing Godot resources; scope installed or explicit package IDs allows other installed packs. Mix these sources freely within this authorized game. Historical test Skills/helpers are partial records, not current catalogs. Distinguish package availability, imported files, confirmed references and observed playback; do not infer missing artwork from local files alone. Use the controlled import for outside-project package resources, not outside-root read. Prefer real SpriteFrames for available character animations; body actions and VFX are separate. Preserve existing gameplay. hub_godot_check validates with the registered engine. Correct recoverable errors normally. Parsed/imported and headless smoke are distinct from graphical play. These are working facts, not a fixed workflow or capability whitelist. User-facing progress/results should be concise Chinese; raw output belongs to execution details.';
      if(hubMode)nativeRequest.system += capabilitySystemContext({project:task});
      if(hubMode){const requestContext=capabilityRequestContext({project:task,prompt,attachments,imageSupported:model?.capabilities?.input?.image===true});if(requestContext){if(platformerPlan||metroidvaniaPlan)nativeRequest.system+=requestContext;else nativeRequest.parts[0].text+=requestContext;}}
      const taskFile=EVIDENCE+'/godot-task.json';
      const readRecord=()=>JSON.parse(fs.readFileSync(taskFile)).metroidvaniaPlan;
      const response = metroidvaniaPlan?await runCreatorTask({request:nativeRequest,
        send:r=>api('/session/'+id+'/message','POST',r),history:()=>api('/session/'+id+'/message'),readRecord,
        updateRecord:change=>updateTaskState(taskFile,{projectId:task.projectId,sessionId:id,turn},t=>{if(t.cancelled)throw Error('TASK_CANCELLED');change(t.metroidvaniaPlan);})
      }):hubMode?await executor.sendAndObserve(id,nativeRequest,{
        isCancelled:()=>!!running?.cancelled,
        nativeError:()=>running?.nativeError,
        // Existing native history repairs missed SSE events without replaying work.
        onSnapshot:messages=>{for(const m of messages){
          if(m.info.parentID!==turn)continue;
          nativeSnapshots.set(m.info.id,m);
          onEvent({type:'message.updated',properties:{info:m.info}});
          for(const part of m.parts)onEvent({type:'message.part.updated',properties:{part}});
        }},
        onConnection:error=>{
          const code=error?.cause?.code||error?.code||error?.message||null;
          if(code===running.connectionError)return;
          running.connectionError=code;
          fs.appendFileSync(EVIDENCE+'/adapter-turns.jsonl',JSON.stringify({type:code?'transport.recovering':'transport.restored',id,turn,error:code,at:new Date().toISOString()})+'\n');
        },
      }):await api('/session/'+id+'/message','POST',nativeRequest);
      let all;
      try{all=await api("/session/" + id + "/message"+(hubMode?"?limit=20":""));}
      catch(error){
        if(!hubMode)throw error;
        // The observer already confirmed this native final reply and idle state.
        // A redundant history GET failing cannot turn that result into a failure.
        fs.appendFileSync(EVIDENCE+'/adapter-turns.jsonl',JSON.stringify({type:'history.read.unavailable',id,turn,error:error?.cause?.code||error.message,at:new Date().toISOString()})+'\n');
        all=[...nativeSnapshots.values()];
      }
      const after = hubMode?all.filter(m=>m.info.role==='assistant'&&m.info.parentID===turn):all
        .slice(all.findIndex((m) => m.info.id === turn) + 1)
        .filter((m) => m.info.role === "assistant");
      replies.flush();
      for (const m of effectControlled?after.slice(-1):after) {
        for (const p of m.parts.filter((p) => p.type === "text"))
          send("item.completed", {
            item: { id: effectControlled?turn+':progress':p.id, type: "agent_message", text: effectControlled?taskResult(p.text).text:p.text },
          });
      }
      const last = response.info || {};
      resultError = last.error?.name || (last.finish==='length'?'MODEL_OUTPUT_LIMIT':null);
      if(hubMode){const observed=await observeChanges();finalizedChanges=observed.changes;observationStatus=observed.observation;capabilityVerification=verifyCapabilityResult({project:task,prompt,changes:finalizedChanges});hubOutcome=hubTaskOutcome(after,{changes:finalizedChanges,capabilityVerification});if(!last.error)registerPurposes({root:task.rootPath,messages:after});}
      if(last.error)safeDiagnostic=nativeTaskDiagnostic(last);
      send("usage.updated", {
        usage: {
          input_tokens:
            (last.tokens?.input || 0) + (last.tokens?.cache?.read || 0),
          cached_input_tokens: last.tokens?.cache?.read || 0,
          output_tokens: last.tokens?.output || 0,
        },
      });
      fs.appendFileSync(
        EVIDENCE + "/adapter-turns.jsonl",
        JSON.stringify({
          id,
          turn,
          provider: last.providerID,
          model: last.modelID,
          streamDeltas: streamCount,
          error: last.error?.name,
          cancelled: running?.cancelled,
          projectId: task.projectId,
          rootPath: task.rootPath,
          sessionId: task.sessionId,
          usage: last.tokens,
          cost: last.cost,
          tools: after.flatMap((m) =>
            m.parts
              .filter((p) => p.type === "tool")
              .map((p) => ({
                tool: p.tool,
                status: p.state.status,
                filePath: p.state.input?.filePath || null,
                error: p.state.error || null,
              })),
          ),
          attachmentCount: images.length,
          contextCount: context.length,
        }) + "\n",
      );
      send("turn.completed", {
        status: running?.cancelled
          ? "interrupted"
          : resultError&&hubOutcome?.status!=='partial'
            ? "failed"
            : "completed",
        ...(hubMode&&resultError&&hubOutcome?.status!=='partial'?{error:{message:taskFailureText({error:resultError,safeDiagnostic})+'（诊断编号：'+diagnosticId+'）'}}:{}),
      });
    } finally {
      stop.abort();
      await events;
    }
  } catch (error) {
    resultError = error.nativeError?.name||error.message;
    safeDiagnostic=error.nativeError?nativeTaskDiagnostic({error:error.nativeError}):taskDiagnostic(error);
    if(effectControlled)send('item.completed',{item:{id:turn+':progress',type:'agent_message',text:taskFailureText({error:resultError,safeDiagnostic})}});
    if(!hubMode)lifecycleEmit("agent_error", { message: taskFailureText({error:resultError,safeDiagnostic}) });
    send("turn.completed", { status: running?.cancelled?"interrupted":"failed",...(hubMode?{error:{message:taskFailureText({error:resultError,safeDiagnostic})+'（诊断编号：'+diagnosticId+'）'}}:{}) });
  } finally {
    replies.flush();
    const observed=finalizedChanges?{changes:finalizedChanges,observation:observationStatus}:await observeChanges();
    const actualChanges = observed.changes;
    const result = {
          ...task,
          turn,
          ...(hubMode?{hubAssets,...(capabilityVerification?{capabilityVerification}:{})}:{}),
          status: running?.cancelled
            ? "cancelled"
            : hubOutcome?.status || (resultError
              ? "failed"
              : "completed"),
          error: resultError,
          ...(safeDiagnostic?{safeDiagnostic}:{}),
          diagnosticId,
          changes: actualChanges,
          ...(hubMode?{changeObservation:observed.observation}:{}),
          ...(isGodot(binding)?{godotOperation:operationFact(EVIDENCE,turn)}:{}),
          unfinished: resultError
            ? "Task interrupted or failed; review native conversation"
            : null,
        };
    try {
      if (isGodot(binding)) {
        if (captured) saveTaskResult(EVIDENCE+'/godot-task.json',{projectId:task.projectId,sessionId:id,turn},result);
      } else fs.writeFileSync(EVIDENCE+'/result.json',JSON.stringify(result,null,2));
    } finally {
      running = null;
      o.onFinish?.();
    }
  }
}
