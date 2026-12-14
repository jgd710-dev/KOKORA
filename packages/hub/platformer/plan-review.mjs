// Read-only proof for a completed proposal followed solely by truncated narration.
// Native history and task failure are never rewritten by this projection.
import path from 'node:path';
import {contentHash} from './plan-contract.mjs';
import {capturedPlan} from './plan-dispatch.mjs';
const reject=()=>{throw Error('无法证明只有附加说明截断；方案不可采纳，原失败记录保留。');};
export async function readPlanningEvidence(p,location){
 const get=async route=>{const r=await fetch('http://127.0.0.1:'+location.executorPort+route,{signal:AbortSignal.timeout(2500)});if(!r.ok)reject();return r.json();};
 const history=await get('/session/'+encodeURIComponent(p.executorSessionId)+'/message');
 const status=await get('/session/status');
 return {history,status};
}
export function narrationCandidate(s){
 return !s.task.cancelled&&s.result.status==='failed'&&s.result.error==='MODEL_OUTPUT_LIMIT'&&s.record.stage==='READY'&&s.record.attempts===1&&s.record.proposal?.status==='PREVIEW';
}
export function verifyNarrationProof(s,{history,status}){
 const {p,record,task,result,state}=s,f=record.frozen;
 if(!narrationCandidate(s)||task.turn!==f.turn||task.projectId!==f.projectId||task.sessionId!==f.sessionId||
    ['projectId','rootPath','canvasId','sessionId','turn'].some(k=>result[k]!==f[k])||
    !Array.isArray(result.changes)||result.changes.length||result.godotOperation!==null||
    !status||Array.isArray(status)||typeof status!=='object'||Object.values(status).some(v=>v?.type!=='idle')||!Array.isArray(history))reject();
 const start=history.findIndex(m=>m.info.id===f.turn),tail=history.slice(start);
 if(start<0||tail.length!==3)reject();
 const [user,proposal,narration]=tail;
 if(user.info.role!=='user'||user.info.sessionID!==f.sessionId||user.info.model?.providerID!==f.model?.providerID||user.info.model?.modelID!==f.model?.modelID)reject();
 for(const m of [proposal,narration]){
  const i=m.info;
  if(i.role!=='assistant'||i.parentID!==f.turn||i.sessionID!==f.sessionId||i.error||!Number.isFinite(i.time?.completed)||
     i.providerID!==f.model?.providerID||i.modelID!==f.model?.modelID||path.resolve(i.path?.cwd||'')!==path.resolve(p.rootPath))reject();
 }
 const tools=proposal.parts.filter(v=>v.type==='tool');
 if(proposal.info.finish!=='tool-calls'||tools.length!==1||tools[0].tool!=='godot_platformer_propose_plan'||tools[0].state?.status!=='completed'||
    proposal.parts.some(v=>!['step-start','step-finish','text','tool'].includes(v.type))||
    narration.info.finish!=='length'||narration.parts.some(v=>!['step-start','step-finish','text'].includes(v.type))||!narration.parts.some(v=>v.type==='text'&&v.text)||
    narration.info.time.created<proposal.info.time.completed||!Number.isFinite(tools[0].state.time?.end)||tools[0].state.time.end>proposal.info.time.completed)reject();
 let output;try{output=JSON.parse(tools[0].state.output);}catch{reject();}
 if(output.status!=='PREVIEW'||output.draftWrites!==0||output.engineWrites!==0)reject();
 const raw=tools[0].state.input?.plan;
 // Only the original structured tool arguments may reconstruct the existing envelope.
 const mapped=capturedPlan(raw,record,state.draft);
 if(contentHash(mapped)!==contentHash(record.proposal.plan)||contentHash(output.summary)!==contentHash(record.proposal.summary))reject();
 return {status:'VALID_PREVIEW_WITH_NARRATION_WARNING',rawProposalHash:contentHash(raw),proposalHash:contentHash(record.proposal.plan),
  frozenHash:contentHash(f),resultHash:contentHash(result),nativeHistoryHash:contentHash(tail),toolMessageId:proposal.info.id,toolPartId:tools[0].id,narrationMessageId:narration.info.id};
}
export function reviewReceiptMatches(s){
 const r=s.record.review;
 return narrationCandidate(s)&&r?.status==='VALID_PREVIEW_WITH_NARRATION_WARNING'&&r.proposalHash===contentHash(s.record.proposal.plan)&&r.frozenHash===contentHash(s.record.frozen)&&r.resultHash===contentHash(s.result);
}
