// The existing native store owns the input. Only its prompt changes; nothing is submitted.
export function appendModuleReference(store,moduleId,{ready=true}={}){
 if(!ready)return {ok:false,code:'COMPOSER_UNAVAILABLE'};
 if(!/^[A-Z][A-Z0-9]*-\d{3}$/.test(moduleId))return {ok:false,code:'MODULE_ID_INVALID'};
 const state=store.getState(),before=String(state.prompt||''),token='@'+moduleId;
 if(before.split(/\s+/).includes(token))return {ok:true,duplicate:true};
 state.setAgentState({prompt:before+(before&&!before.endsWith('\n')?'\n':'')+token});
 return {ok:store.getState().prompt===before+(before&&!before.endsWith('\n')?'\n':'')+token};
}
