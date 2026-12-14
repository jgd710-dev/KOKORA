import React,{useEffect,useRef,useState} from 'react';
import {GlassButton,ResourceImage} from './glass.jsx';
import {assetUrl,hubBase} from '../../../../packages/hub/presentation.mjs';
import {actionNames,characterType} from '../../../../packages/hub/characters.mjs';
const frameUrl=(f,p)=>f.previewAssetId?assetUrl({assetId:f.previewAssetId},p):hubBase+'/hub/media/frame/'+encodeURIComponent(p)+'/'+encodeURIComponent(f.sha256);
function FrameStage({frames,index,clip,projectId,zoom,grid,onReady}){
 const canvas=useRef(null),[images,setImages]=useState([]),[error,setError]=useState('');
 useEffect(()=>{let live=true;setImages([]);setError('');onReady(false);
  Promise.all(frames.map(f=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('部分帧未能读取，播放已暂停。原资源保留。'));img.src=frameUrl(f,projectId);}))).then(v=>{if(live){setImages(v);onReady(v.length>0);}}).catch(e=>{if(live)setError(e.message);});
  return()=>{live=false;};
 },[frames,projectId]);
 useEffect(()=>{const target=canvas.current;if(!target||!images.length)return;
  const draw=()=>{const width=target.clientWidth,height=target.clientHeight,dpr=devicePixelRatio||1;target.width=width*dpr;target.height=height*dpr;const ctx=target.getContext('2d');ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);ctx.imageSmoothingEnabled=false;
   const f=frames[index]||frames[0],img=images[index]||images[0],pivot=f.pivot||clip.pivot||[img.width/2,img.height];
   const left=Math.max(...images.map((im,i)=>(frames[i].pivot||clip.pivot||[im.width/2,im.height])[0])),right=Math.max(...images.map((im,i)=>im.width-(frames[i].pivot||clip.pivot||[im.width/2,im.height])[0])),up=Math.max(...images.map((im,i)=>(frames[i].pivot||clip.pivot||[im.width/2,im.height])[1])),down=Math.max(0,...images.map((im,i)=>im.height-(frames[i].pivot||clip.pivot||[im.width/2,im.height])[1]));
   const scale=Math.min(width*.86/(left+right),height*.86/(up+down))*zoom,baseX=(width+(left-right)*scale)/2,baseY=(height+(up-down)*scale)/2;
   ctx.drawImage(img,baseX-pivot[0]*scale,baseY-pivot[1]*scale,img.width*scale,img.height*scale);
  };draw();const observer=new ResizeObserver(draw);observer.observe(target);return()=>observer.disconnect();
 },[images,index,clip,frames,zoom]);
 return <div className={'animation-stage '+(grid?'checkerboard':'')}><div className="animation-aura"/><canvas ref={canvas} aria-label="真实动画帧预览" data-frame={index} data-ready={!!images.length}/>{error?<p role="alert">{error}</p>:!images.length&&<p>{frames.length?'正在读取真实帧…':'尚无可播放的帧资源'}</p>}<span className="preview-watermark">真实资源 · 只读预览</span></div>;
}
export function CharacterDetail({asset,projectId,onClose}){
 const isCharacter=!!asset.character;
 const character=asset.character||{preview:asset,resources:[asset],actions:asset.animationStates||[]},actions=character.actions||[],[action,setAction]=useState(0),[frame,setFrame]=useState(0),[playing,setPlaying]=useState(false),[speed,setSpeed]=useState(1),[zoom,setZoom]=useState(1),[grid,setGrid]=useState(false),[loop,setLoop]=useState(actions[0]?.loop??true),[ready,setReady]=useState(false);
 const clip=actions[action],frames=clip?.frames||[],cursor=useRef(frame);cursor.current=frame;
 useEffect(()=>{if(!playing||!ready||frames.length<2)return;const timer=setTimeout(()=>{let next=cursor.current+1;if(next>=frames.length){if(!loop){setPlaying(false);return;}next=0;}cursor.current=next;setFrame(next);},1000*(frames[frame]?.duration||1)/((clip.fps||8)*speed));return()=>clearTimeout(timer);},[playing,ready,frames,frame,clip?.fps,speed,loop]);
 const select=i=>{setPlaying(false);setFrame(0);setLoop(actions[i]?.loop??true);setAction(i);};
 const step=delta=>{setPlaying(false);setFrame(v=>(v+delta+frames.length)%frames.length);};
 return <div className="hub-modal-backdrop" onClick={onClose}><section className="hub-dialog character-dialog" role="dialog" aria-modal="true" aria-label={isCharacter?"人物图鉴详情":"动画素材详情"} onClick={e=>e.stopPropagation()}>
  <GlassButton className="dialog-close" aria-label={isCharacter?"关闭人物详情":"关闭动画详情"} onClick={onClose}>×</GlassButton>
  <header className="character-heading"><div><span className="eyebrow">{isCharacter?'CHARACTER COMPENDIUM':'ANIMATION PREVIEW'}</span><h2>{asset.displayName}</h2></div><span className="read-only-tag">{isCharacter?characterType(asset):'动画素材'} · 只读预览</span></header>
  <div className="character-layout"><aside className="character-showcase"><div className={'character-portrait '+(character.portrait?'has-portrait':'sprite-fallback')}><div className="portrait-halo"/><ResourceImage src={assetUrl(character.preview,projectId)} alt={asset.displayName+(character.portrait?' · 图鉴立绘':' · 真实游戏 Sprite')}/></div><span className="status-tag">{character.portrait?'独立高清图鉴立绘':isCharacter?'真实游戏 Sprite · 降级展示':'真实素材首帧'}</span><p>{character.portrait?'此立绘用于人物展示，不代表已有游戏动画。':isCharacter?'本包未提供独立高清立绘，当前展示原游戏素材。':'独立动画资源；未推断角色、武器或玩法关联。'}</p><div className="character-facts"><span>{actions.length} 个已登记动作</span><span>{frames.length?frames.length+' 帧 · 当前动作':'无当前动作'}</span></div><details><summary>包含原素材 · {character.resources.length} 项</summary>{character.resources.map(a=><p key={a.assetId}>{a.displayName}</p>)}</details></aside>
  <div className="animation-deck">
   <div className="animation-tabs" role="group" aria-label="角色动作">{actions.map((c,i)=><GlassButton key={c.name} aria-pressed={action===i} onClick={()=>select(i)}>{c.label||actionNames[c.name]||c.name}<small>{!c.frames?.length?'待预览':c.frames.length===1?'静态姿势':c.name==='slide_pose'?'姿态序列':c.frames.length+' 帧'}</small></GlassButton>)}</div>
   {clip&&frames.length?<><FrameStage key={clip.name} frames={frames} index={frame} clip={clip} projectId={projectId} zoom={zoom} grid={grid} onReady={setReady}/>
    <div className="animation-meta"><strong>{clip.label||actionNames[clip.name]||clip.name}</strong><span aria-live="off" data-frame-counter>第 {frame+1} / {frames.length} 帧</span><span>{frames.length===1?'静态姿势':clip.fps+' FPS · '+(clip.playbackSource==='VERIFIED_GODOT_VISUAL_LAYER'?'Godot 已核对':'素材登记')}</span></div>
    <div className="animation-controls"><div><GlassButton aria-label="后退一帧" disabled={!ready||frames.length<2} onClick={()=>step(-1)}>‹</GlassButton><GlassButton className="primary-button" aria-label={playing?'暂停动画':'播放动画'} disabled={!ready||frames.length<2} reason={frames.length===1?'只有一张真实姿势图，不作为连续动画播放。':undefined} onClick={()=>{if(frame===frames.length-1)setFrame(0);setPlaying(!playing);}}>{playing?'暂停':frames.length===1?'静态姿势':'播放'}</GlassButton><GlassButton aria-label="前进一帧" disabled={!ready||frames.length<2} onClick={()=>step(1)}>›</GlassButton><GlassButton aria-pressed={loop} disabled={frames.length<2} onClick={()=>setLoop(!loop)}>循环{loop?'开':'关'}</GlassButton></div><div><label>速度<select aria-label="播放速度" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.25,.5,1,1.5,2].map(v=><option key={v} value={v}>{v}×</option>)}</select></label><label>缩放<select aria-label="预览缩放" value={zoom} onChange={e=>setZoom(Number(e.target.value))}>{[.5,.75,1].map(v=><option key={v} value={v}>{v*100}%</option>)}</select></label><GlassButton aria-pressed={grid} onClick={()=>setGrid(!grid)}>透明背景</GlassButton></div></div>
    <div className="filmstrip" aria-label="真实连续帧">{frames.map((f,i)=><button key={i} aria-label={'查看第 '+(i+1)+' 帧'} aria-pressed={frame===i} onClick={()=>{setPlaying(false);setFrame(i);}}><img src={frameUrl(f,projectId)} alt={(clip.label||actionNames[clip.name]||clip.name)+' 第 '+(i+1)+' 帧'}/><small>{String(i+1).padStart(2,'0')}</small></button>)}</div>
    {clip.name==='slide_pose'&&<p className="animation-note">{frames.length===1?'单张滑铲姿势，仅静态展示。':'本包登记为滑铲姿态序列；展示实际帧，不宣称完整滑铲动作质量。'}</p>}
   </>:<div className="animation-unavailable"><h3>{actions.length?'当前动作待预览':'尚未提供动画'}</h3><p>当前只展示已存在的外观。没有真实帧或引擎预览输出时，不模拟动画。</p></div>}
  </div></div>
 </section></div>;
}
