// R6b: the "picture first" layout of the live view. A tiny external store shared by the scene viewer (which knows when the live view is
// open), the Hub shell (which hides the top bar) and the live toolbar (which toggles it). The choice is remembered per machine.
const KEY='kokora.liveFocusLayout';
// Only the toolbar button stores a choice. Esc switches the layout for the current live view only (override), so a stray Esc never changes how the
// live view opens next time; leaving the live view drops the override.
let preferred=true,live=false,override=null,composerOpen=false;const subs=new Set();
try{preferred=localStorage.getItem(KEY)!=='0';}catch{}
const emit=()=>subs.forEach(f=>f());
const toastSubs=new Set();
const current=()=>override===null?preferred:override;
export const liveLayout={
 subscribe:f=>{subs.add(f);return()=>subs.delete(f);},
 // True while the picture-first layout is in effect: the live view is open and picture-first is the current choice.
 active:()=>current()&&live,
 preferred:current,
 stored:()=>preferred,
 setLive(value){value=!!value;if(live!==value){live=value;if(!value){override=null;composerOpen=false;}emit();}},
 // The task text of "让 AI 接线" opens the one-row composer upward over the page (nothing moves; the game window hides while it is open).
 composerExpanded:()=>composerOpen,
 setComposerExpanded(value){value=!!value;if(composerOpen!==value){composerOpen=value;emit();}},
 setPreferred(value){value=!!value;const had=override!==null;override=null;if(preferred===value){if(had)emit();return;}preferred=value;try{localStorage.setItem(KEY,value?'1':'0');}catch{}emit();},
 // True while the live view is open (the Hub then shows short notices in the live view's reserved lane instead of in the page flow).
 isLive:()=>live,
 toast(text){const t=String(text||'');if(!t||!toastSubs.size)return false;toastSubs.forEach(f=>f(t));return true;},
 onToast:f=>{toastSubs.add(f);return()=>toastSubs.delete(f);},
 setTemporary(value){value=!!value;if(current()===value)return;override=value;emit();},
};
// The text is empty and nothing in the native composer has focus: the composer shows a single row.
export const composerCompact=({active,focused,hasText})=>!!active&&!focused&&!hasText;
// When a new native-window placement should be sent. 'now': hiding/showing, the first placement, or a change when none went out in the last 80 ms;
// 'grow': the region only gets bigger (nothing can be covered), so wait until the layout has been still for 100 ms; 'soon': another change right
// after one was sent, so only the latest one is sent after 80 ms. The native window is resized once per layout change, not once per frame.
export function resizePlan(prev,value,now,sentAt){
  if(!prev||value.visible!==prev.visible)return 'now';
  const grows=value.insetsCss.every((n,i)=>n<=prev.insetsCss[i]+0.5)&&value.insetsCss.some((n,i)=>n<prev.insetsCss[i]-0.5);
  if(grows)return 'grow';
  return now-sentAt>=80?'now':'soon';
}
// "画面稳定原则": creating (drag, flip, order, undo, save ...) never changes the picture rectangle; talking (the right execution box, the task editor) may scale it ONCE, proportionally.
// region = the page's picture region [left, top, width, height] after layout; mainRight = how far the execution box pushed the page's right edge in (0 when closed);
// coverTop = top edge of something that covers the bottom of the region (the task editor), or null. The creating-state rectangle is region widened by mainRight, so its
// aspect ratio is the one the picture keeps; the picture is scaled to fit the free space, centred, never stretched. No panel open: returns the region itself, unchanged.
export function fitPicture({region,mainRight=0,coverTop=null}){
  const [l,t,w,h]=region,baseW=w+Math.max(0,mainRight),baseH=h;
  const availH=coverTop===null?h:Math.max(0,Math.min(t+h,coverTop)-t);
  const s=Math.min(1,w/baseW,availH/baseH);
  if(!(s<0.9999))return [l,t,w,h];
  const fw=baseW*s,fh=baseH*s,r=n=>Math.round(n*100)/100;
  return [r(l+(w-fw)/2),r(t+(availH-fh)/2),r(fw),r(fh)];
}
// The creating-state size of the picture (CSS px): the region widened by what the execution box took. The native game window is told this size so that, whenever it is
// shown smaller at the same aspect ratio (a communication panel is open), the game scales its whole picture by the same factor instead of showing less of the world.
export const basePicture=(region,mainRight=0)=>[region[2]+Math.max(0,mainRight),region[3]];
