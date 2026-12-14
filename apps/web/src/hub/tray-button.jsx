import React from 'react';import {GlassButton} from './glass.jsx';import {trayButtonState} from '../../../../packages/hub/tray-ui.mjs';
// "放入建造栏" under an asset card (a sibling of the card, never inside it: the card itself is a button).
export function TrayButton({asset,tray,pending,onPut}){
 const s=trayButtonState({asset,tray});
 return <div className="tray-add" data-state={s.state}><GlassButton className="secondary-button" disabled={s.disabled||pending} busy={pending} reason={s.reason} onClick={()=>onPut(asset)}>{s.label}</GlassButton>{s.reason&&s.state!=='loading'&&<span className="tray-reason" role="note">{s.reason}</span>}</div>;
}
