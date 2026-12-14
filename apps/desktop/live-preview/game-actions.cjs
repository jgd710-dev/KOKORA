'use strict';
// Limits bound the bridge message, not the number of game systems a creator may build.
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const id=v=>typeof v==='string'&&/^[a-z][a-z0-9_.-]{0,63}$/.test(v);
function validateRoster(v,s){
 if(!plain(v)||Buffer.byteLength(JSON.stringify(v),'utf8')>8192||v.schemaVersion!==1||v.previewSession!==s.previewSession||v.scenePath!==s.scenePath||!Number.isSafeInteger(v.revision)||v.revision<1||v.revision<=(s.state.actionsRevision||0)||!Array.isArray(v.actions)||v.actions.length>32)throw Error('游戏操作清单来源、版本或格式无效。');
 const seen=new Set();
 const actions=v.actions.map(a=>{if(!plain(a)||!id(a.id)||seen.has(a.id)||typeof a.enabled!=='boolean'||typeof a.label!=='string'||!a.label.trim()||a.label.length>40||/[\u0000-\u001f\u007f]/.test(a.label)||Object.keys(a).some(k=>!['id','label','enabled'].includes(k)))throw Error('游戏操作条目无效。');seen.add(a.id);return{id:a.id,label:a.label,enabled:a.enabled};});
 return{gameActions:actions,actionsRevision:v.revision,previewSession:s.previewSession};
}
function validateInvocation(v,s,context,identity){
 if(!s||s.stopping||s.state.phase!=='window'||context!==identity(s.project)||identity(v.project||{})!==context||v.sceneId!==s.sceneId||v.previewSession!==s.previewSession||v.actionsRevision!==s.state.actionsRevision||!id(v.operationId)||Object.keys(v).some(k=>!['action','project','sceneId','operationId','previewSession','actionsRevision'].includes(k)))throw Error('游戏操作已过期或不属于当前授权预览。');
 const action=s.state.gameActions?.find(a=>a.id===v.operationId);
 if(!action?.enabled)throw Error('游戏未登记该操作，或当前不可用。');
 return{operationId:action.id,previewSession:s.previewSession,actionsRevision:s.state.actionsRevision};
}
module.exports={validateRoster,validateInvocation};
