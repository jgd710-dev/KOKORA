import {createCanonicalStorage} from './canonical-storage.mjs';

async function start() {
  // Read-only preservation mode mounts no app, plugin, project, session or store.
  if (new URL(location.href).searchParams.has('kokora-preserve-readonly')) return;
  if (location.pathname.startsWith('/hub/')) {
    // A bookmarked/reloaded Hub URL must reconnect its canonical project,
    // rather than the last endpoint remembered by the native panel.
    const params=new URLSearchParams(location.hash.slice(1));
    if(!params.has('agentUrl')||!params.has('agentToken')){
      location.replace('http://127.0.0.1:19351/hub/open/'+location.pathname.split('/')[2]);
      return;
    }
    await import('../hub/main.jsx');
    return;
  }
  const [{useCanvasStore},{localForageStorage}]=await Promise.all([
    import('/src/stores/canvas/use-canvas-store.ts'),import('/src/lib/localforage-storage.ts')]);
  if (!useCanvasStore.persist.hasHydrated()) await new Promise(resolve=>{
    const unsub=useCanvasStore.persist.onFinishHydration(()=>{unsub();resolve();});
  });
  const request=async(route,options)=>{
    const r=await fetch('http://127.0.0.1:19350/canonical-canvas'+route,options);
    const v=await r.json();if(!r.ok)throw Error(v.error||'CANVAS_UNAVAILABLE');return v;
  };
  const storage=createCanonicalStorage({local:localForageStorage,remote:{
    list:()=>request(''),save:(id,value)=>request('/'+encodeURIComponent(id),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(value)})
  },onError:()=>{
    if(document.querySelector('#kokora-canvas-save-error'))return;
    const notice=document.createElement('div');notice.id='kokora-canvas-save-error';notice.setAttribute('role','alert');
    notice.textContent='画布保存未完成，当前修改已保留在窗口中。请勿关闭窗口或切换项目；重新读取前请核对工程画布文件。';
    const retry=document.createElement('button');retry.textContent='重新核对并保存';retry.type='button';retry.onclick=async()=>{retry.disabled=true;try{await window.kokoraCanonicalCanvas.recover();notice.remove();}catch{retry.textContent='尚未恢复，窗口内容已保留';}finally{retry.disabled=false;}};notice.append(retry);
    Object.assign(notice.style,{position:'fixed',top:'64px',left:'24px',right:'24px',zIndex:1000,padding:'12px',background:'#3a2926',color:'#fff'});document.body.append(notice);
  }});
  useCanvasStore.persist.setOptions({storage});
  await useCanvasStore.persist.rehydrate();
  if(!useCanvasStore.persist.hasHydrated())throw Error('CANVAS_HYDRATION_FAILED');
  await storage.flush();
  window.kokoraCanonicalCanvas={flush:()=>storage.flush(),identities:()=>storage.identities(),recover:()=>storage.recover({state:useCanvasStore.getState(),version:useCanvasStore.persist.getOptions().version??0})};
  addEventListener('beforeunload',e=>{if(storage.pending()){e.preventDefault();e.returnValue='';}});
  await import('/src/main.tsx');
}
start().catch(()=>{
  document.querySelector('#root').textContent='工程画布读取未完成。请确认工作台连接服务和工程文件可用后重新打开；没有创建替代画布。';
});
