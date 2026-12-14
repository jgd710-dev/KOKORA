// P4a S2: what the "放入建造栏" button on an asset card says and whether it can be pressed. Pure, shared by the page and its render tests.
import {traySourceKey} from './build-tray-key.mjs';

// The tray identity of a card shown in the library (package asset or project asset); null when it has none.
export function traySourceOf(asset){
  const s=asset?.source;if(!s)return null;
  if(s.kind==='INSTALLED_PACK'&&s.packageId&&s.version&&s.assetKey)return {kind:'package',packageId:s.packageId,version:s.version,assetId:asset.prefab?.cardKey||asset.prefab?.sceneKey||s.assetKey};
  if(s.kind==='PROJECT'&&asset.ref)return {kind:'project',ref:String(asset.ref).replace(/^res:\/\//,''),assetId:asset.assetId,...(asset.sha256?{sha256:asset.sha256}:{})};
  return null;
}
// tray: the /hub/build-tray view ({items,used,max,aiActive}) or null while it is loading.
// Putting an item into the tray only edits the Hub's own tray file, so it stays available while the AI works (placing into a scene does not).
export function trayButtonState({asset,tray}){
  const source=traySourceOf(asset);
  if(!tray)return {label:'放入建造栏',disabled:true,reason:'正在读取建造栏…',state:'loading'};
  if(source&&tray.items?.some(i=>i&&i.key===traySourceKey(source)))return {label:'已在栏中',disabled:true,reason:'',state:'in-tray'};
  if(!source)return {label:'放入建造栏',disabled:true,reason:'这个素材没有可记录的来源。',state:'no-source'};
  const p=asset.placement;
  if(p&&p.placeable===false)return {label:'放入建造栏',disabled:true,reason:p.reason||'这个素材暂不支持放入建造栏。',state:'not-placeable'};
  if((tray.used??0)>=(tray.max??30))return {label:'建造栏已满',disabled:true,reason:'建造栏已满（30 格），先清空一格再放入。',state:'full'};
  return {label:'放入建造栏',disabled:false,reason:'',state:'ready'};
}
export function traySummary(tray){
  if(!tray)return '';
  const parts=['建造栏：已放入 '+(tray.used??0)+' / '+(tray.max??30)+' 格'];
  if(tray.unavailable>0)parts.push(tray.unavailable+' 项来源不可用（素材包已卸载或文件已变化），放置时会被跳过');
  if(tray.damaged)parts.push('栏文件无法读取，已按空栏显示；下次放入时会保留一份原文件副本');
  return parts.join('；')+'。';
}
