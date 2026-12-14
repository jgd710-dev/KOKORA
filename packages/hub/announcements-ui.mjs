// Pure helpers of the announcement UI (shared by the page and its tests; no Node modules).
export const TYPE_LABELS={update:'更新',toolkit:'工具包',assets:'素材',vfx:'特效',notice:'通知'};
export const typeLabel=t=>TYPE_LABELS[t]||'通知';
export const badgeText=n=>n>9?'9+':n>0?String(n):'';
export const bellLabel=view=>!view?.enabled?'公告':view.unread>0?'公告，'+view.unread+' 条未读':'公告';
// The connection note of the panel: only when the last attempt failed. Nothing is ever shown as an error elsewhere.
export const staleNote=view=>view?.refreshed&&view.refreshed.ok===false?(view.items.length?'暂时连不上公告服务器，显示的是上次读取的内容。':'暂时连不上公告服务器。'):'';
