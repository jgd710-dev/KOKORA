// Native OpenCode plugin hook. Deletion must use a separately approved native shell action.
import fs from 'node:fs';
import path from 'node:path';
import {nativePlanSystem,trimPlanningHistory,structuredPlanInstruction} from '../../hub/platformer/plan-dispatch.mjs';
import {atomicJson} from '../../settings/ownership.mjs';
import {planningToolAllowed,platformerPlanningToolAllowed} from './planning-facts.mjs';
import {nativePlanSystem as mvSystem,taskInstruction as mvInstruction} from '../../hub/metroidvania/plan-dispatch.mjs';
import {conversationHistory,planSignature,feedbackCodes} from '../../hub/metroidvania/agent-continuation.mjs';
import crypto from 'node:crypto';
const instruction=a=>a.family==='metroidvania'?mvInstruction(a.record):structuredPlanInstruction;
const proposalTool=a=>a.family==='metroidvania'?'godot_metroidvania_propose_plan':'godot_platformer_propose_plan';
const evidenceFile=a=>path.join(a.dir,(a.family||'platformer')+'-dispatch-evidence.json');
function planningRecord(){const dir=process.env.WORKBENCH_TASK_DIR;if(!dir)return null;const file=path.join(dir,'godot-task.json'),result=path.join(dir,'result.json');if(!fs.existsSync(file)||!fs.existsSync(result))return null;const task=JSON.parse(fs.readFileSync(file)),r=JSON.parse(fs.readFileSync(result)),record=task.metroidvaniaPlan||task.platformerPlan;return record?.dispatch&&!task.cancelled&&r.turn===task.turn&&r.status==='running'?{dir,record,family:task.metroidvaniaPlan?'metroidvania':'platformer'}:null;}
function dispatchEvidence(active,values){const file=evidenceFile(active);const previous=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{};atomicJson(file,{...(previous.turn===active.record.frozen.turn?previous:{}),turn:active.record.frozen.turn,contextBytes:Buffer.byteLength(JSON.stringify(active.record.dispatch)),...values});}
// The native loader invokes every exported function as a plugin. Export only this entry.
export default async (ctx) => {
  // The planner conversation runs in its own instance directory (<state>/planner-text). It uses the same model as the execution box, so it gets the same
  // per-request option the planning guard below applies to deepseek-flash: thinking off.
  const plannerTextOnly=/[\\/]planner-text$/.test(String(ctx?.directory||''));
  const dir=process.env.WORKBENCH_TASK_DIR;
  if(dir)atomicJson(path.join(dir,'planning-plugin-loaded.json'),{version:'native-creator-continuation/1',sourceHash:crypto.createHash('sha256').update(fs.readFileSync(new URL(import.meta.url))).digest('hex'),loadedAt:new Date().toISOString(),pid:process.pid});
  return {
  'experimental.chat.messages.transform':async(_,output)=>{
    const active=planningRecord();if(active){const before=output.messages.length;
      if(active.family==='metroidvania'&&active.record.agentLoop){const file=evidenceFile(active),e=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{},results=e.turn===active.record.frozen.turn?e.toolResults||[]:[],requests=e.turn===active.record.frozen.turn?e.toolRequests||[]:[];let fatal;
       for(const m of output.messages)if(m.info.sessionID===active.record.frozen.sessionId&&[active.record.frozen.turn,...(active.record.continuations||[]).map(c=>c.nativeTurnId)].includes(m.info.parentID))for(const part of m.parts)if(part.type==='tool'&&part.tool===proposalTool(active)&&part.state.status==='error'&&!results.some(r=>r.callID===part.callID)){
        let code;try{code=JSON.parse(part.state.error).error;}catch{code=/^[A-Z][A-Z_]+$/.test(part.state.error)?part.state.error:null;}const request=requests.find(r=>r.callID===part.callID),safe=feedbackCodes.has(code)||code==='CONFIG_BUSY'&&['status','context'].includes(request?.kind);
        results.push({callID:part.callID,signature:request?.signature,factsKey:request?.factsKey,code:code||'UNKNOWN_TOOL_FAILURE',outputHash:crypto.createHash('sha256').update(part.state.error).digest('hex'),at:new Date().toISOString(),source:'NATIVE_TERMINAL_TOOL_ERROR'});if(!safe)fatal='UNRECOVERABLE_TOOL_RESULT '+(code||'UNKNOWN_TOOL_FAILURE');
       }
       if(results.length)dispatchEvidence(active,{toolResults:results,...(fatal?{loopGuard:fatal}:{})});
      }
      const scoped=active.family==='metroidvania'&&active.record.agentLoop?conversationHistory(output.messages,active.record):trimPlanningHistory(output.messages,active.record);output.messages.splice(0,output.messages.length,...scoped);dispatchEvidence(active,{historicalMessagesOmitted:before-output.messages.length,dispatchedMessages:output.messages.length});}
  },
  'experimental.chat.system.transform':async(input,output)=>{
    const active=planningRecord();if(active&&input.sessionID===active.record.frozen.sessionId&&output.system.some(s=>s.includes(instruction(active)))){try{output.system.splice(0,output.system.length,(active.family==='metroidvania'?mvSystem:nativePlanSystem)(active.record));dispatchEvidence(active,{systemBytes:Buffer.byteLength(output.system[0])});}catch(e){if(e.contextBudget)dispatchEvidence(active,{contextBudget:e.contextBudget});throw e;}}
  },
  'chat.params':async(input,output)=>{
    if(plannerTextOnly&&input.model?.providerID==='deepseek'&&input.model?.id==='deepseek-flash')output.options={...(output.options||{}),thinking:{type:'disabled'}};
    const active=planningRecord();if(active?.family==='metroidvania'&&input.agent==='build'){
      const f=active.record.frozen;if(input.sessionID!==f.sessionId||input.message.id!==(active.record.nativeTurnId||f.turn)||f.model?.providerID&&input.model.providerID!==f.model.providerID||f.model?.modelID&&input.model.id!==f.model.modelID)throw Error('PLAN_IDENTITY_MISMATCH');
    }
    if(active&&input.sessionID===active.record.frozen.sessionId&&input.agent==='build'&&input.message.id===(active.record.nativeTurnId||active.record.frozen.turn)){
      const file=evidenceFile(active),previous=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{};
      const count=previous.turn===active.record.frozen.turn?previous.modelDispatches||0:0;
      if(active.family==='metroidvania'&&active.record.agentLoop){
        if(previous.turn===active.record.frozen.turn&&previous.loopGuard)throw Error('LOOP_GUARD '+previous.loopGuard);
        if(['BLOCKED','VALIDATION_FAILED'].includes(active.record.stage))throw Error(active.record.error||'CREATOR_EXECUTION_BLOCKED');
        const requests=previous.turn===active.record.frozen.turn?previous.toolRequests||[]:[];
        const results=previous.turn===active.record.frozen.turn?previous.toolResults||[]:[];
        if(input.model.providerID==='deepseek'&&input.model.id==='deepseek-flash')output.options.thinking={type:'disabled'};
        dispatchEvidence(active,{modelDispatches:count+1,nativeTurnId:input.message.id,toolCountAtDispatch:requests.length,maxOutputTokens:output.maxOutputTokens,summaryOnly:false,nonThinking:output.options.thinking?.type==='disabled'});
        return;
      }
      const lazyContext=active.family==='metroidvania'&&active.record.contextRequests===1;
      const afterContext=count===1&&lazyContext&&active.record.stage==='CONTEXT_READY'&&!active.record.attempts;
      const summaryOnly=count===(lazyContext?2:1)&&active.record.attempts===1&&['PREVIEW','NEEDS_CLARIFICATION',...(active.family==='metroidvania'&&active.record.stage==='READY'?['NOT_APPLIED']:[])].includes(active.record.proposal?.status);
      if(count&&!afterContext&&!summaryOnly)throw Error('本次模型请求已经派发；禁止自动重试。');
      // Request-local tools map; native resolveTools reads it after this hook. No session write.
      if(summaryOnly)input.message.tools={...input.message.tools,[proposalTool(active)]:false};
      output.maxOutputTokens=Math.min(output.maxOutputTokens||2048,summaryOnly?512:2048);
      if(input.model.providerID==='deepseek'&&input.model.id==='deepseek-flash')output.options.thinking={type:'disabled'};
      dispatchEvidence(active,{modelDispatches:count+1,maxOutputTokens:output.maxOutputTokens,summaryOnly,nonThinking:output.options.thinking?.type==='disabled'});
    }
  },
  'tool.execute.after':async(input,output)=>{
    const active=planningRecord();if(active?.family!=='metroidvania'||!active.record.agentLoop)return;
    if(input.sessionID!==active.record.frozen.sessionId||input.tool!==proposalTool(active))return;
    const previous=JSON.parse(fs.readFileSync(evidenceFile(active))),text=typeof output.output==='string'?output.output:(output.content||[]).filter(p=>p.type==='text').map(p=>p.text).join('\n');let value;
    try{value=JSON.parse(text);}catch{}
    const code=value?.error||value?.code||(/^[A-Z][A-Z_]+$/.test(text)?text:null);
    const fatal=code&&!feedbackCodes.has(code)&&value?.status!=='VALIDATION_REJECTED';
    const request=(previous.toolRequests||[]).find(r=>r.callID&&r.callID===input.callID)||(previous.toolRequests||[])[(previous.toolResults||[]).length];
    dispatchEvidence(active,{toolResults:[...(previous.toolResults||[]),{callID:input.callID,signature:request?.signature,factsKey:request?.factsKey,outputHash:crypto.createHash('sha256').update(text).digest('hex'),code:code||null,at:new Date().toISOString()}],...(fatal?{loopGuard:'UNRECOVERABLE_TOOL_RESULT '+code}:{})});
  },
  "tool.execute.before": async (input, output) => {
    const dir=process.env.WORKBENCH_TASK_DIR;
    if(dir){
      const f=path.join(dir,'godot-task.json'),r=path.join(dir,'result.json');
      if(fs.existsSync(f)&&fs.existsSync(r)){
        const task=JSON.parse(fs.readFileSync(f,'utf8')),result=JSON.parse(fs.readFileSync(r,'utf8'));
        if((task.arenaPlan||task.platformerPlan||task.metroidvaniaPlan)&&task.turn===result.turn&&result.status==='running'){
          if(task.cancelled)throw Error('Planning task stopped; no further tool execution.');
          if(task.metroidvaniaPlan?.agentLoop){
            const active={dir,record:task.metroidvaniaPlan,family:'metroidvania'},file=evidenceFile(active),previous=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{};
            const stop=reason=>{dispatchEvidence(active,{loopGuard:reason});throw Error('LOOP_GUARD '+reason);};
            if(input.tool!==proposalTool(active))stop('TOOL_SCOPE_VIOLATION');
            if(active.record.creatorContextError)stop(active.record.creatorContextError);
            // A premature proposal still fails in the original service/MCP contract. Return
            // its feedback to the native loop so the model can read the missing context.
            const factsKey=planSignature({contextRead:active.record.contextRead,dispatch:active.record.dispatch,revision:active.record.frozen.revision,fingerprint:active.record.frozen.fingerprint});
            const requests=previous.turn===task.turn?previous.toolRequests||[]:[],signature=output.args.runtime_status===true?'runtime_status':output.args.context===true?'context:'+planSignature(output.args):planSignature(output.args.plan);
            const repeated=requests.findIndex(r=>r.signature===signature);
            if(repeated>=0&&((previous.toolResults||[]).some(r=>r.signature===signature&&r.factsKey===factsKey&&r.code)||Object.hasOwn(output.args,'plan')&&active.record.attemptHistory?.some(a=>a.status==='REJECTED'&&a.signature===signature)))stop('UNCHANGED_REJECTED_REQUEST');
            dispatchEvidence(active,{toolRequests:[...requests,{callID:input.callID,signature,factsKey,kind:output.args.runtime_status===true?'status':output.args.context===true?'context':'proposal',at:new Date().toISOString()}]});
            return;
          }
          if(!(task.metroidvaniaPlan?input.tool==='godot_metroidvania_propose_plan':(task.platformerPlan?platformerPlanningToolAllowed:planningToolAllowed)(input.tool)))throw Error('ScenePlan is read-only. Use registered plan context/proposal tools; only the user can accept Draft and apply Godot changes.');
          if((task.metroidvaniaPlan||task.platformerPlan)?.attempts)throw Error('方案已提交；禁止重复工具执行。');
          if(task.metroidvaniaPlan?.contextRead===false&&output.args.context!==true)throw Error('CREATOR_CONTEXT_REQUIRED');
          if(task.metroidvaniaPlan?.contextRequests&&output.args.context===true)throw Error('CONTEXT_ALREADY_REQUESTED');
          if(task.metroidvaniaPlan?.contextRequests===1&&Object.hasOwn(output.args,'plan')){const e=JSON.parse(fs.readFileSync(path.join(dir,'metroidvania-dispatch-evidence.json')));if(e.turn!==task.turn||e.modelDispatches!==2)throw Error('CREATOR_CONTEXT_REQUIRED');}
        }
      }
    }
    if (
      input.tool === "apply_patch" &&
      /^\*\*\* (Delete File|Move to):/m.test(output.args.patchText || "")
    )
      throw new Error(
        "Deletion/move requires explicit approval; request a native shell permission instead of an automatic patch",
      );
  },
};};
