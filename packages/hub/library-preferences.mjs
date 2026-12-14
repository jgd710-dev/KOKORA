// Browsing/default-source preference only. Never authorizes or imports resources.
export const libraryPreferenceKey='kokora-hub-library';
export const libraryPreferenceChanged='kokora-hub-library-changed';
const views=new Set(['all','pack','project']);
export function readLibraryPreference(storage){
 try{const p=JSON.parse(storage.getItem(libraryPreferenceKey)||'null');return {view:views.has(p?.view)?p.view:'all',...(typeof p?.packageId==='string'&&typeof p?.version==='string'?{packageId:p.packageId,version:p.version}:{})};}
 catch{return {view:'all'};}
}
export function resolveLibraryPreference(packs,preferred,fallback){
 const available=packs.filter(p=>p.installed!==false&&p.packageId&&p.version);
 const chosen=available.find(p=>p.packageId===preferred.packageId&&p.version===preferred.version);
 const pack=chosen||available.find(p=>p.packageId===fallback?.packageId&&p.version===fallback?.version)||(available.length===1?available[0]:null);
 const missing=!!preferred.packageId&&!chosen;
 return {view:views.has(preferred.view)?preferred.view:'all',pack,notice:missing?(pack?'上次选择的素材包已卸载或不可用，已切换到「'+pack.name+'」。':available.length?'上次选择的素材包已卸载或不可用，请重新选择素材包。':'上次选择的素材包已卸载或不可用，目前没有可浏览的已安装素材包。'):''};
}
export function saveLibraryPreference(storage,{view,pack}){
 storage.setItem(libraryPreferenceKey,JSON.stringify({view:views.has(view)?view:'all',...(pack?{packageId:pack.packageId,version:pack.version}:{})}));
}
