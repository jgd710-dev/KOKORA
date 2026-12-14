// Shared Draft history/diff primitives; no gameplay, engine or Toolkit dependency.
const stable=v=>v&&typeof v==='object'?Array.isArray(v)?v.map(stable):Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
export const same=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
export function pending(d){const a=new Map(d.applied.map(m=>[m.instance_id,m])),b=new Map(d.modules.map(m=>[m.instance_id,m]));return [...new Set([...a.keys(),...b.keys()])].filter(id=>!same(a.get(id),b.get(id)));}
export function recordEdit(d,next){const result=structuredClone(d);result.undo=[...(d.undo||[]),structuredClone(d.modules)].slice(-40);result.redo=[];result.modules=structuredClone(next);return result;}
export function historyEdit(d,operation){const next=structuredClone(d),from=operation==='UNDO'?next.undo:next.redo,to=operation==='UNDO'?next.redo:next.undo;if(!from.length)throw Error('没有可撤销或重做的草稿编辑');to.push(next.modules);next.modules=from.pop();return next;}
export function fitViewport(rect,bounds){if(!(rect.width>0&&rect.height>0)||!bounds)throw Error('画布可用区域无效');const scale=Math.max(.05,Math.min((rect.width-32)/bounds.width,(rect.height-32)/bounds.height,1.5));return{x:rect.left+(rect.width-bounds.width*scale)/2-(bounds.x||0)*scale,y:rect.top+(rect.height-bounds.height*scale)/2-(bounds.y||0)*scale,k:scale};}
