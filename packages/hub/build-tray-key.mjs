// Identity of a build-tray source. Kept free of Node modules so the page can import it.
export function traySourceKey(s){
  if(!s)return '';
  if(s.kind==='package')return ['pkg',s.packageId,s.version,s.assetId].join('|');
  if(s.kind==='project')return ['prj',String(s.ref||'').replace(/^res:\/\//,'')].join('|');
  return '';
}
