import React,{useEffect,useState} from 'react';import {createPortal} from 'react-dom';
import {GlassButton,useDialogFocus} from './glass.jsx';import {Icon} from './components.jsx';
import {typeLabel,badgeText,bellLabel,staleNote} from '../../../../packages/hub/announcements-ui.mjs';
// 公告栏: a bell in the top bar (history + unread count) and one light popup for an important unread notice. Titles and bodies are rendered as plain text (React text nodes: never HTML or Markdown).
// The feed is read by the Hub in the background; this component only asks the Hub for what it already has, and says nothing when the feed cannot be reached (the panel notes it).
const openLink=url=>{try{return window.kokoraHubDesktop?.openAnnouncementLink?.(url);}catch{return null;}};
function Notice({item,fresh}){
  return <li className="announce-item" data-fresh={fresh?'true':undefined} data-type={item.type}>
    <div className="announce-meta"><span className="announce-type">{typeLabel(item.type)}</span><time>{item.date}</time>{fresh&&<i className="announce-new" aria-label="新">新</i>}</div>
    <h3>{item.title}</h3>{item.body&&<p>{item.body}</p>}
    {item.url&&<GlassButton className="text-button" onClick={()=>openLink(item.url)}>查看详情 ↗</GlassButton>}
  </li>;
}
export function AnnouncementBell({request,pollMs=30*60*1000}){
  const [view,setView]=useState(null),[open,setOpen]=useState(false),[fresh,setFresh]=useState([]),[popupClosed,setPopupClosed]=useState([]);
  const load=async()=>{try{const v=await request('/hub/announcements');if(v&&typeof v==='object'&&Array.isArray(v.items))setView(v);}catch{/* silent */}};
  useEffect(()=>{load();const a=setTimeout(load,8000);const b=setInterval(load,pollMs);return()=>{clearTimeout(a);clearInterval(b);};},[]);
  const markRead=async body=>{try{const v=await request('/hub/announcements/read',body);if(v&&Array.isArray(v.items))setView(v);}catch{/* silent */}};
  useDialogFocus(open,()=>setOpen(false));
  if(!view?.enabled)return null;
  const popup=view.popup&&!popupClosed.includes(view.popup.id)?view.popup:null;
  const toggle=()=>{if(open){setOpen(false);setFresh([]);return;}setFresh(view.items.filter(i=>!i.read).map(i=>i.id));setOpen(true);if(view.unread>0)void markRead({all:true});};
  const closePopup=()=>{setPopupClosed(c=>[...c,popup.id]);void markRead({ids:[popup.id]});};
  const note=staleNote(view);
  return <>
    <GlassButton className="header-control announce-bell" aria-label={bellLabel(view)} title="公告" aria-haspopup="dialog" aria-expanded={open} onClick={toggle}><Icon name="bell" size={18}/>{view.unread>0&&<b className="announce-badge" aria-hidden="true">{badgeText(view.unread)}</b>}</GlassButton>
    {open&&createPortal(<div className="announce-backdrop" onClick={e=>{if(e.target===e.currentTarget){setOpen(false);setFresh([]);}}}>
      <section className="announce-panel" role="dialog" aria-label="公告" aria-modal="false">
        <header><h2>公告</h2><GlassButton className="text-button" onClick={()=>{setOpen(false);setFresh([]);}}>关闭</GlassButton></header>
        {note&&<p className="announce-note" role="status">{note}</p>}
        {view.items.length?<ul>{view.items.map(i=><Notice key={i.id} item={i} fresh={fresh.includes(i.id)}/>)}</ul>:<p className="announce-empty">暂无公告。</p>}
      </section>
    </div>,document.body)}
    {popup&&!open&&createPortal(<div className="announce-backdrop announce-popup-backdrop">
      <section className="announce-popup" role="dialog" aria-modal="true" aria-label="公告提醒">
        <div className="announce-meta"><span className="announce-type">{typeLabel(popup.type)}</span><time>{popup.date}</time></div>
        <h2>{popup.title}</h2>{popup.body&&<p>{popup.body}</p>}
        <div className="announce-actions">{popup.url&&<GlassButton className="secondary-button" onClick={()=>openLink(popup.url)}>查看详情 ↗</GlassButton>}<GlassButton className="primary-button" onClick={closePopup}>知道了</GlassButton></div>
      </section>
    </div>,document.body)}
  </>;
}
