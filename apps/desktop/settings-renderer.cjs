(async()=>{
const api=window.kokoraDesktopSettings,s=await api.read();
const workspace=document.querySelector('#workspace'),godot=document.querySelector('#godot'),status=document.querySelector('#status');
const save=document.querySelector('#save'),skip=document.querySelector('#skip'),state=document.querySelector('#engine-state');
workspace.value=s.workspace;godot.value=s.godot||'';
state.textContent=s.godot?'已保存 Godot 配置':'尚未配置 Godot';
skip.hidden=!!s.godot;
document.querySelector('#folder').onclick=async()=>{try{const f=await api.folder();if(f)workspace.value=f;}catch(error){status.textContent=error.message;}};
document.querySelector('#engine').onclick=async()=>{try{const f=await api.engine();if(f){godot.value=f;state.textContent='已选择程序，保存时验证版本';}}catch(error){status.textContent=error.message;}};
for(const a of document.querySelectorAll('.official-link'))a.addEventListener('click',async event=>{event.preventDefault();try{await api.openExternal(a.href);}catch(error){status.textContent=error.message;}});
async function submit(withoutGodot){
 save.disabled=skip.disabled=true;status.textContent=withoutGodot?'正在保存工作空间，暂不配置 Godot…':'正在检查目录与引擎…';
 try{const r=await api.save({workspace:workspace.value,godot:withoutGodot?'':godot.value});status.textContent=r.message||'设置已保存。';}
 catch(error){status.textContent=error.message;}
 finally{save.disabled=skip.disabled=false;}
}
save.onclick=()=>submit(false);
skip.onclick=()=>submit(true);
})();
