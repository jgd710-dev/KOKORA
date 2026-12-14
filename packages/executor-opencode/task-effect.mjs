// Legacy history decoding and actual tool receipts only. No model effect contract.
import crypto from 'node:crypto';
const stable=v=>v&&typeof v==='object'?Array.isArray(v)?v.map(stable):Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
const hash=v=>crypto.createHash('sha256').update(JSON.stringify(stable(v))).digest('hex');
const effects=new Set(['NONE','CREATE_PREVIEW','REVISE_ACTIVE_PREVIEW','NO_PROJECT_MUTATION']);
export const resultStart='<kokora_task_result>',resultEnd='</kokora_task_result>';
export function taskResult(text){
 const at=text.lastIndexOf(resultStart),end=text.indexOf(resultEnd,at);
 if(at<0||end<at||text.slice(end+resultEnd.length).trim())return {text,contract:null};
 try{const c=JSON.parse(text.slice(at+resultStart.length,end));if(!effects.has(c.expectedEffect)||!['DONE','CLARIFY','UNSUPPORTED'].includes(c.outcome)||!(c.resolvedTargetRef===null||typeof c.resolvedTargetRef==='string')||c.expectedEffect==='NONE'&&(c.outcome!=='DONE'||c.resolvedTargetRef!==null))throw Error();return {text:text.slice(0,at).trimEnd(),contract:c};}catch{return {text:text.slice(0,at).trimEnd(),contract:null};}
}
export function effectEvidence(record,messages){
 const allowed=new Set([record.frozen.turn,...(record.continuations||[]).map(c=>c.nativeTurnId)]),p=record.proposal;
 const receipts=messages.filter(m=>m.info.role==='assistant'&&m.info.sessionID===record.frozen.sessionId&&allowed.has(m.info.parentID)).flatMap(m=>m.parts||[]).filter(p=>p.type==='tool'&&p.state?.status==='completed');
 const receipt=receipts.find(t=>t.tool==='godot_metroidvania_propose_plan'&&t.state.input?.plan&&hash(t.state.input.plan)===p?.rawHash&&(()=>{try{return JSON.parse(t.state.output).status===p.status;}catch{return false;}})());
 const accepted=record.stage==='READY'&&p?.plan&&hash(p.plan)===p.rawHash&&receipt&&record.attemptHistory?.some(a=>a.status===p.status&&hash(a.raw)===p.rawHash);
 return {proposalAccepted:!!accepted,preview:accepted&&p.status==='PREVIEW'?p.preview:null,draftRevision:accepted&&p.status==='ACCEPTED'?p.acceptedRevision:null,resolution:accepted&&p.plan.intent!=='SCENE_EDIT'?p.plan.intent:null,toolReceipts:receipt?[receipt.callID||receipt.id]:[],draftReceipts:accepted&&p.status==='ACCEPTED'?[p.acceptedRevision]:[],applyReceipts:[],engineReceipts:[]};
}
export const internalFeedback=p=>p?.synthetic===true&&p?.metadata?.kokora?.origin==='EXECUTOR_CONTINUATION';
