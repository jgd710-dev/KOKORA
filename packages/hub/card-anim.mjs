// Library card animation: pure helpers (no DOM, no React) so they can be unit tested.
// Rules: nothing plays until the user clicks an action button on a card; the same button again stops it, another button switches. The whole page plays ONE card at a time (MAX_PLAYING = 1).
// Playback also stops when the card leaves the viewport, the page is hidden, the window loses focus, something covers the card (dialog, right-hand window) or the user asked the system for reduced motion.
// Directional actions (several compass variants of one action) play each direction for DIRECTION_LOOPS full loops, then the next one in DIRECTION_ORDER, round and round; only the current and the next direction are kept loaded.
export const MAX_PLAYING=1;
export const MAX_FPS=12;
export const DEFAULT_FPS=8;
export const DIRECTION_LOOPS=2;
export const clipFps=clip=>Number(clip?.fps)>0?Math.min(Number(clip.fps),MAX_FPS):DEFAULT_FPS;
// Where each frame is drawn so that the pivots line up (same rule as the old detail view): returns {scale,baseX,baseY} for a drawing area of width x height.
export function frameLayout(sizes,pivots,width,height,fill=0.86){
  const left=Math.max(...sizes.map((s,i)=>pivots[i][0])),right=Math.max(...sizes.map((s,i)=>s[0]-pivots[i][0])),up=Math.max(...sizes.map((s,i)=>pivots[i][1])),down=Math.max(0,...sizes.map((s,i)=>s[1]-pivots[i][1]));
  const scale=Math.min(width*fill/(left+right),height*fill/(up+down));
  return {scale,baseX:(width+(left-right)*scale)/2,baseY:(height+(up-down)*scale)/2};
}
export const frameDelayMs=(frame,fps)=>1000*(frame?.duration||1)/fps;
// The playback plan of one button: a list of {dir, clip}. A plain action is a single entry with dir null (looped forever, no direction text).
export const planOf=button=>button?.directions&&button.directions.length>=2?button.directions.map(d=>({dir:d.dir,clip:d.clip})):[{dir:null,clip:button?.clip}];
// Which directions have to be in memory while direction `index` plays: that one and the next one (nothing else).
export function keepIndexes(count,index){
  if(count<=1)return [0];
  return [index,(index+1)%count];
}
// After how many finished loops the next direction starts. Plain actions never switch.
export const switchesAfterLoops=plan=>plan.length>1?DIRECTION_LOOPS:Infinity;
// At most `max` players at once. acquire(id, stop) returns a release function; when the limit is reached the longest running player is told to stop.
export function createPlaybackManager({max=MAX_PLAYING}={}){
  const active=[];
  return {
    acquire(id,stop){
      const at=active.findIndex(a=>a.id===id);if(at>=0)active.splice(at,1);
      while(active.length>=max){const old=active.shift();old.stop();}
      const entry={id,stop};active.push(entry);
      return ()=>{const i=active.indexOf(entry);if(i>=0)active.splice(i,1);};
    },
    stopAll(){while(active.length)active.shift().stop();},
    get size(){return active.length;},
    ids(){return active.map(a=>a.id);}
  };
}
// ---- picture geometry: content bounds (non-transparent pixels), one shared scale per asset ----
export const FILL={heightFill:0.68,widthFill:0.5};   // the character fills about 68% of the picture height, at most half of its width (the action buttons sit left and right)
// Bounding box of the pixels whose alpha is above the threshold (RGBA data, w x h). null for an empty picture.
export function alphaBounds(data,w,h,threshold=10){
  let minX=w,minY=h,maxX=-1,maxY=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>threshold){if(x<minX)minX=x;if(x>maxX)maxX=x;if(y<minY)minY=y;if(y>maxY)maxY=y;}
  return maxX<0?null:{minX,minY,maxX:maxX+1,maxY:maxY+1};
}
export const unionBounds=(a,b)=>!a?b||null:!b?a:{minX:Math.min(a.minX,b.minX),minY:Math.min(a.minY,b.minY),maxX:Math.max(a.maxX,b.maxX),maxY:Math.max(a.maxY,b.maxY)};
// One bounds record per asset (all its actions share it): it only ever grows, so the shared scale only ever shrinks - no jumping between actions or directions.
export function createGeometryStore(){
  const m=new Map();
  return {update(id,b){const u=unionBounds(m.get(id),b);if(u)m.set(id,u);return u||null;},get:id=>m.get(id)||null,get size(){return m.size;}};
}
// Layout of animated frames: bounds are relative to the pivot (the point every frame is drawn from). Centres the bounds box in the width x height area at the shared scale.
export function sharedLayout(b,width,height,fill=FILL){
  const bw=Math.max(1,b.maxX-b.minX),bh=Math.max(1,b.maxY-b.minY),scale=Math.min(width*fill.widthFill/bw,height*fill.heightFill/bh);
  return {scale,baseX:width/2-((b.minX+b.maxX)/2)*scale,baseY:height/2-((b.minY+b.maxY)/2)*scale};
}
// Static picture shown contain-fitted in the whole stage: the CSS transform (about the stage centre) that scales the content box to the same fill and centres it.
export function staticFit(b,naturalW,naturalH,stageW,stageH,fill=FILL){
  const s0=Math.min(stageW/naturalW,stageH/naturalH),bw=Math.max(1,b.maxX-b.minX)*s0,bh=Math.max(1,b.maxY-b.minY)*s0,k=Math.min(stageW*fill.widthFill/bw,stageH*fill.heightFill/bh);
  const ox=((b.minX+b.maxX)/2-naturalW/2)*s0,oy=((b.minY+b.maxY)/2-naturalH/2)*s0;
  return {k,tx:-k*ox,ty:-k*oy};
}
