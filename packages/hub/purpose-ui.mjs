import {traySourceOf} from './tray-ui.mjs';
// Pure: what the button says and whether it can be used.
export function purposeButtonState({asset,hasProject,busy}){
  if(!hasProject||!traySourceOf(asset))return {show:false};
  const p=asset.placement,st=asset.purpose;
  if(!st&&p&&p.placeable===false)return {show:false};
  const label=st?'修改用途':'自定义用途',note=!st?'':st.state==='done'?'自定义积木已生效：'+(st.summary||st.purpose):st.status==='failed'?'上次没有通过验证：'+(st.reason==='RUN_FAILED'?'运行没通过':st.reason||'')+'，可以改用途后重试。':'已提交，等 AI 做完并验证。';
  return {show:true,label,note,disabled:!!busy,reason:busy?'AI 正在执行，等它结束后再设置用途。':'',status:st?(st.state==='done'?'done':st.status):'none'};
}
