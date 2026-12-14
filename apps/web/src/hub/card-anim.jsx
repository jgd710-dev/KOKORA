import React,{useEffect,useRef,useState,useLayoutEffect} from 'react';
import {createPortal} from 'react-dom';
import {assetUrl,hubBase} from '../../../../packages/hub/presentation.mjs';
import {frameLayout,frameDelayMs,clipFps,planOf,keepIndexes,switchesAfterLoops,createPlaybackManager,alphaBounds,unionBounds,createGeometryStore,sharedLayout,staticFit} from '../../../../packages/hub/card-anim.mjs';
import {cardButtons,splitSides,DIRECTION_LABEL} from '../../../../packages/hub/card-actions.mjs';
// Library card: Chinese action buttons inside the card and click-to-play preview (see card-anim.mjs / card-actions.mjs for the rules). Nothing runs and nothing is loaded until a button is clicked:
// no timers, no observers, no frame requests for the other cards. Cards without a real frame sequence get no buttons and look exactly as before.
const manager=createPlaybackManager(),geometry=createGeometryStore();
const frameUrl=(f,p)=>f.previewAssetId?assetUrl({assetId:f.previewAssetId},p):hubBase+'/hub/media/frame/'+encodeURIComponent(p)+'/'+encodeURIComponent(f.sha256);
const reduced=()=>typeof matchMedia==='function'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
if(typeof document!=='undefined'){document.addEventListener('visibilitychange',()=>{if(document.hidden)manager.stopAll();});window.addEventListener('blur',()=>manager.stopAll());}
// Frames are loaded with CORS so their opaque pixel range can be measured; if the server refuses that, they are loaded plainly (drawn the old way, without measuring).
const loadImage=(url,cors)=>new Promise((resolve,reject)=>{const img=new Image();if(cors)img.crossOrigin='anonymous';img.onload=()=>resolve(img);img.onerror=()=>reject(Error('frame'));img.src=url;});
const loadClip=(clip,projectId)=>Promise.all(clip.frames.map(f=>loadImage(frameUrl(f,projectId),true).catch(()=>loadImage(frameUrl(f,projectId),false))));
// Bounds of the non-transparent pixels of an image (measured on a reduced copy), relative to `pivot`; null when the picture cannot be read.
const measure=(img,pivot=[0,0])=>{try{const n=Math.max(img.width,img.height),k=Math.min(1,160/n),w=Math.max(1,Math.round(img.width*k)),h=Math.max(1,Math.round(img.height*k)),cv=document.createElement('canvas');cv.width=w;cv.height=h;const x=cv.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,w,h);const b=alphaBounds(x.getImageData(0,0,w,h).data,w,h);return b&&{minX:b.minX/k-pivot[0],minY:b.minY/k-pivot[1],maxX:b.maxX/k-pivot[0],maxY:b.maxY/k-pivot[1]};}catch{return null;}};
function CardPlayer({button,projectId,cell,stage,id,onStop}){
  const canvas=useRef(null),label=useRef(null),latest=useRef(button);latest.current=button;
  // the effect depends on the button KEY only: the library re-creates its asset objects on every render, and a new object must not restart the rotation
  useEffect(()=>{
    let live=true,timer=0;const plan=planOf(latest.current),loaded=new Map();   // direction index -> Promise<images>; only the current and the next direction stay in here
    const stop=()=>{if(live){live=false;clearTimeout(timer);onStop();}};
    const release=manager.acquire(id,stop);
    stage.classList.add('anim-on');
    const need=i=>{if(!loaded.has(i))loaded.set(i,loadClip(plan[i].clip,projectId));return loaded.get(i);};
    const trim=i=>{const keep=new Set(keepIndexes(plan.length,i));for(const k of [...loaded.keys()])if(!keep.has(k))loaded.delete(k);};
    const covered=()=>{const r=cell.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)return true;const top=document.elementFromPoint(Math.min(Math.max(r.left+r.width/2,0),innerWidth-1),Math.min(Math.max(r.top+r.height/2,0),innerHeight-1));return !(top&&cell.contains(top));};
    const run=async()=>{
      let index=0;
      try{
        const target=canvas.current;if(!target)return;
        const width=Math.max(1,stage.clientWidth),height=Math.max(1,stage.clientHeight),dpr=Math.min(devicePixelRatio||1,2);target.width=width*dpr;target.height=height*dpr;
        const ctx=target.getContext('2d');
        while(live){
          const clip=plan[index].clip,images=await need(index);if(!live)return;
          if(plan.length>1)need((index+1)%plan.length);   // start loading the next direction while this one plays
          const sizes=images.map(i=>[i.width,i.height]),pivots=clip.frames.map((f,i)=>f.pivot||clip.pivot||[images[i].width/2,images[i].height]),fps=clipFps(clip);
          // one shared scale per asset: the union of the content bounds of every frame seen so far (only grows), so actions and directions do not change the character's size
          let rel=null;for(let i=0;i<images.length;i++)rel=unionBounds(rel,measure(images[i],pivots[i]));
          const u=rel?geometry.update(id,rel):geometry.get(id),lay=u?sharedLayout(u,width,height):frameLayout(sizes,pivots,width,height);
          if(label.current)label.current.textContent=plan[index].dir?DIRECTION_LABEL[plan[index].dir]:'';
          const draw=f=>{ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);ctx.imageSmoothingEnabled=false;const img=images[f],p=pivots[f];ctx.drawImage(img,lay.baseX-p[0]*lay.scale,lay.baseY-p[1]*lay.scale,img.width*lay.scale,img.height*lay.scale);};
          if(reduced()){draw(0);return;}   // reduced motion: show the first frame, no loop
          let frame=0,loops=0;const limit=switchesAfterLoops(plan);
          await new Promise(resolve=>{
            const tick=()=>{
              if(!live){resolve();return;}
              if(document.hidden||covered()){stop();resolve();return;}
              draw(frame);
              const delay=frameDelayMs(clip.frames[frame],fps);frame+=1;
              if(frame>=images.length){frame=0;loops+=1;if(loops>=limit){timer=setTimeout(resolve,delay);return;}}
              timer=setTimeout(tick,delay);
            };
            tick();
          });
          if(!live)return;
          index=(index+1)%plan.length;trim(index);
        }
      }catch{stop();}   // frames not readable: back to the static picture, no error box
    };
    run();
    return()=>{live=false;clearTimeout(timer);release();loaded.clear();stage.classList.remove('anim-on');};
  },[button.key,projectId,id]);
  return <><canvas ref={canvas} className="asset-anim" aria-hidden="true"/><span ref={label} className="asset-anim-dir" aria-live="off"/></>;
}
function Column({side,buttons,active,onToggle}){
  if(!buttons.length)return null;
  return <div className={'anim-actions '+side}>{buttons.map(b=><button type="button" key={b.key} className={'anim-action'+(active===b.key?' on':'')} aria-pressed={active===b.key} title={(b.directions?b.label+'（'+b.directions.length+' 个方向轮流播放）':b.label)+(b.translated?'':' · 原名')} onClick={e=>{e.stopPropagation();onToggle(b.key);}}>{b.label}</button>)}</div>;
}
// Replaces the plain `<div className="asset-cell">`: same element; for cards with real frame sequences it adds the action buttons (portal into the card's picture area) and the click-to-play canvas.
export function AnimCell({asset,projectId,children}){
  const buttons=cardButtons(asset),cell=useRef(null),[stage,setStage]=useState(null),[active,setActive]=useState(null);
  useLayoutEffect(()=>{if(buttons.length&&cell.current)setStage(cell.current.querySelector('.asset-stage'));},[buttons.length]);
  // the still picture is centred and scaled by its own opaque pixels (same fill as the animation), not by its 512x512 canvas
  useEffect(()=>{
    if(!stage||!buttons.length)return;const img=stage.querySelector('.asset-sprite');if(!img)return;let live=true;
    const apply=()=>{const src=img.currentSrc||img.src;if(!src)return;loadImage(src,true).then(natural=>{if(!live)return;const b=measure(natural);if(!b)return;const w=Math.max(1,stage.clientWidth),h=Math.max(1,stage.clientHeight),f=staticFit(b,natural.width,natural.height,w,h);img.style.transform='translate('+(f.tx/w*100)+'%,'+(f.ty/h*100)+'%) scale('+f.k+')';}).catch(()=>{});};
    if(img.complete)apply();else img.addEventListener('load',apply,{once:true});
    return()=>{live=false;img.removeEventListener('load',apply);img.style.transform='';};
  },[stage,buttons.length,asset.assetId]);
  const toggle=key=>setActive(a=>a===key?null:key);
  const sides=splitSides(buttons),playing=buttons.find(b=>b.key===active);
  return <div className="asset-cell" ref={cell}>{children}
    {stage&&buttons.length>0&&createPortal(<><Column side="left" buttons={sides.left} active={active} onToggle={toggle}/><Column side="right" buttons={sides.right} active={active} onToggle={toggle}/></>,stage)}
    {stage&&playing&&createPortal(<CardPlayer key={playing.key} button={playing} projectId={projectId} cell={cell.current} stage={stage} id={asset.assetId} onStop={()=>setActive(null)}/>,stage)}
  </div>;
}
