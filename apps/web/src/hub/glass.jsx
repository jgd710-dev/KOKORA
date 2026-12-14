import React,{useEffect,useLayoutEffect,useState,useRef} from 'react';
export function useDialogFocus(open,onClose){const close=useRef(onClose);close.current=onClose;useLayoutEffect(()=>{if(!open)return;const previous=document.activeElement,dialog=document.querySelector('.hub-dialog');if(!dialog)return;
 const frame=requestAnimationFrame(()=>dialog.querySelector('button')?.focus());
 const keys=e=>{if(e.key==='Escape'){e.preventDefault();close.current?.();}if(e.key==='Tab'){const items=[...dialog.querySelectorAll('button,input,select,a[href],summary')].filter(n=>!n.disabled);if(!items.length)return;const first=items[0],last=items.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};
 dialog.addEventListener('keydown',keys);return()=>{cancelAnimationFrame(frame);dialog.removeEventListener('keydown',keys);if(previous?.isConnected)previous.focus();};
 },[open]);}
// Native buttons provide keyboard activation. Navigation never waits for animation.
export function GlassCard({children,onClick,className='',label,as='button'}){
 const pointer=e=>{const r=e.currentTarget.getBoundingClientRect();e.currentTarget.style.setProperty('--pointer-x',((e.clientX-r.left)/r.width*100)+'%');e.currentTarget.style.setProperty('--pointer-y',((e.clientY-r.top)/r.height*100)+'%');};
 const click=e=>{const r=e.currentTarget.getBoundingClientRect();window.dispatchEvent(new CustomEvent('hub-card-reflection',{detail:{left:r.left,top:r.top,width:r.width,height:r.height}}));onClick?.(e);};
 if(as==='div')return <div className={'gilded-card '+className} role="group" aria-label={label} onPointerMove={pointer} onClick={click}>{children}</div>;   // cards with their own buttons inside (library action cards)
 return <button type="button" className={'gilded-card '+className} aria-label={label} onPointerMove={pointer} onClick={click}>{children}</button>;
}
export function GlassButton({children,onClick,className='',disabled=false,reason,busy=false,...props}){
 const click=e=>{const r=e.currentTarget.getBoundingClientRect();window.dispatchEvent(new CustomEvent('hub-card-reflection',{detail:{left:r.left,top:r.top,width:r.width,height:r.height}}));onClick?.(e);};
 return <button type="button" {...props} className={'glass-button '+className} disabled={disabled||busy} aria-busy={busy||undefined} title={reason||props.title} onClick={click}>{busy&&<span className="button-spinner" aria-hidden="true"/>}{children}</button>;
}
export function CardReflection(){const [frames,setFrames]=useState([]);useEffect(()=>{
 let timers=new Set(),id=0;const reflect=e=>{if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;const key=++id;setFrames(v=>[...v.slice(-3),{...e.detail,key}]);const timer=setTimeout(()=>{setFrames(v=>v.filter(v=>v.key!==key));timers.delete(timer);},650);timers.add(timer);};
 window.addEventListener('hub-card-reflection',reflect);return()=>{window.removeEventListener('hub-card-reflection',reflect);for(const t of timers)clearTimeout(t);};
 },[]);return <div className="reflection-layer" aria-hidden="true">{frames.map(({key,...style})=><div key={key} className="card-reflection" style={style}><i/></div>)}</div>;}
export function ResourceImage({src,alt,className=''}){const [failed,setFailed]=useState(false);useEffect(()=>setFailed(false),[src]);return src&&!failed?<img src={src} alt={alt} className={className} loading="lazy" decoding="async" onError={()=>setFailed(true)}/>:<div className={'resource-missing '+className}><span>◇</span><small>预览暂不可用</small></div>;}
