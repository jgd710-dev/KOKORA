import {useState} from 'react';
// Session-only presentation state, owned by the current Hub/project instance.
export function usePageState(cache,key,initial){
 const [value,setValue]=useState(()=>Object.hasOwn(cache,key)?cache[key]:(typeof initial==='function'?initial():initial));
 const update=next=>setValue(old=>{const value=typeof next==='function'?next(old):next;cache[key]=value;return value;});
 return [value,update];
}
