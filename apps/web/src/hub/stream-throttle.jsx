import React,{useEffect,useRef,useState} from 'react';import {Streamdown} from 'streamdown';
import {THROTTLE_MIN_CHARS,streamThrottleDelay} from '../../../../packages/hub/stream-throttle-rule.mjs';
// Render-performance only. While a LONG message is still streaming, every update re-parses and re-renders the whole text (cost grows with its length, so the total is quadratic: a ~94k-character
// reply kept the window busy for minutes, 2026-11-03). Streamed text now re-renders at most every few hundred ms once it is long; a short text, and every finished text, renders at once and
// is byte-for-byte what it was before. The wait follows the measured cost of the last render (4x, between 200 ms and 2 s), so a slow machine yields more idle time, a fast one hardly notices.
export function useThrottledStreamText(text,streaming){
  const [,force]=useState(0),shown=useRef(text),latest=useRef(text),timer=useRef(0),startedAt=useRef(0),lastAt=useRef(0),cost=useRef(0);
  latest.current=text;
  const throttle=!!streaming&&text.length>=THROTTLE_MIN_CHARS;
  // short, finished or unrelated (reset) text: always the real text, no lag
  if(!throttle||!text.startsWith(shown.current.slice(0,Math.min(shown.current.length,200))))shown.current=text;
  useEffect(()=>{
    if(startedAt.current){cost.current=performance.now()-startedAt.current;lastAt.current=performance.now();startedAt.current=0;}   // the scheduled render has been committed: its cost sets the next wait
    if(!throttle||shown.current===text||timer.current)return;
    const wait=Math.max(0,lastAt.current+streamThrottleDelay(cost.current)-performance.now());
    timer.current=setTimeout(()=>{timer.current=0;startedAt.current=performance.now();shown.current=latest.current;force(n=>n+1);},wait);
  });
  useEffect(()=>()=>{if(timer.current)clearTimeout(timer.current);},[]);
  return throttle?shown.current:text;
}
// Same element, same props, same output as <Streamdown isAnimating={streaming}>{text}</Streamdown>.
export function ThrottledStreamdown({text,streaming,...rest}){
  const shown=useThrottledStreamText(text,streaming);
  return <Streamdown {...rest} isAnimating={streaming}>{shown}</Streamdown>;
}
