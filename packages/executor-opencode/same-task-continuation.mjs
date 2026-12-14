import {effectEvidence} from './task-effect.mjs';

// Current path: native OpenCode owns the tool loop. Text/metadata cannot certify
// a Creator result. No extra model format or post-final metadata repair turn.
export async function runCreatorTask({request,send,history,readRecord,updateRecord}){
 const response=await send(request),record=readRecord(),messages=await history();
 const evidence=effectEvidence(record,messages);
 if(evidence.proposalAccepted&&record.proposal?.status==='PREVIEW'&&!evidence.preview)throw Error('CREATOR_RECEIPT_MISMATCH');
 updateRecord(r=>{r.creatorResult={status:evidence.draftRevision?'DRAFT':evidence.preview?'PREVIEW':evidence.resolution||'NO_NEW_PREVIEW',source:'TOOL_AND_VALIDATOR_RECEIPTS',toolReceipts:evidence.toolReceipts,previewId:evidence.preview?.planId||null,previewRevision:evidence.preview?.version||null,draftWrites:evidence.draftRevision?1:0,engineWrites:0};});
 // The conversation may end normally without any tool. creatorResult separately
 // says NO_NEW_PREVIEW; no intent guessing, fake Creator success or blind retry.
 return response;
}
