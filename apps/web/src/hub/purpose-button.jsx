import React,{useState} from 'react';import {createPortal} from 'react-dom';
import {GlassButton,useDialogFocus} from './glass.jsx';import {purposeButtonState} from '../../../../packages/hub/purpose-ui.mjs';
// "自定义用途" under an asset card (a sibling of the card, like the tray button). The user writes the purpose in plain words; the Hub records it as pending and puts the task text into the composer
// (never sent from here). The AI builds the scene; the Hub marks the card "自定义积木" only after a real run verified it (asset-purposes.mjs).
export function PurposeButton({asset,hasProject,busy,onSubmit}){
  const s=purposeButtonState({asset,hasProject,busy}),[open,setOpen]=useState(false),[text,setText]=useState(''),[pending,setPending]=useState(false),[error,setError]=useState('');
  useDialogFocus(open,()=>{if(!pending)setOpen(false);});
  if(!s.show)return null;
  const submit=async()=>{setPending(true);setError('');try{const r=await onSubmit(asset,text.trim());if(r&&r.ok===false)setError(r.message||'没有提交。');else{setOpen(false);setText('');}}catch(e){setError(e.message||'没有提交。');}finally{setPending(false);}};
  return <div className="purpose-add" data-state={s.status}>
    <GlassButton className="text-button" disabled={s.disabled} reason={s.reason} aria-haspopup="dialog" onClick={()=>{setText(asset.purpose?.purpose||'');setError('');setOpen(true);}}>{s.label}</GlassButton>
    {s.note&&<span className="tray-reason" role="note">{s.note}</span>}
    {open&&createPortal(<div className="hub-modal-backdrop hub-purpose-backdrop" onClick={e=>{if(e.target===e.currentTarget&&!pending)setOpen(false);}}>
      <section className="hub-dialog hub-purpose-dialog" role="dialog" aria-modal="true" aria-label="自定义用途">
        <h2>自定义用途 · {asset.displayName}</h2>
        <p>用自己的话写这个素材要做什么，例如“踩上去弹起”“碰到就滚动起飞”。AI 做完并真实运行验证后，这个素材会变成“自定义积木”，之后每次放置都带这个用途。只影响之后新放置的，场景里已放好的不变。</p>
        <textarea aria-label="用途说明" maxLength={600} rows={4} value={text} placeholder="这个素材要做什么？" onChange={e=>setText(e.target.value)}/>
        {error&&<p role="alert" className="purpose-error">{error}</p>}
        <div className="hub-purpose-actions"><GlassButton className="secondary-button" disabled={pending} onClick={()=>setOpen(false)}>取消</GlassButton><GlassButton className="primary-button" disabled={!text.trim()||pending} busy={pending} onClick={submit}>交给 AI 制作</GlassButton></div>
        <small>只会把任务写进输入框，不会自动发送。</small>
      </section>
    </div>,document.body)}
  </div>;
}
