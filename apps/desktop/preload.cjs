const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('kokoraDesktopSettings',{
  openExternal:url=>ipcRenderer.invoke('desktop:external',url),
  read:()=>ipcRenderer.invoke('desktop:read'),
  folder:()=>ipcRenderer.invoke('desktop:folder'),
  engine:()=>ipcRenderer.invoke('desktop:engine'),
  save:value=>ipcRenderer.invoke('desktop:save',value)
});

