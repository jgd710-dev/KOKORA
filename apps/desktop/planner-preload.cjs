'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// Planner window only. fill() returns the main window's receipt; the window state calls change this window's own opacity / always-on-top.
contextBridge.exposeInMainWorld('kokoraPlannerDesktop',{fill:value=>ipcRenderer.invoke('planner:fill',value),windowState:value=>ipcRenderer.invoke('planner:window',value),screenshot:()=>ipcRenderer.invoke('planner:screenshot'),tour:()=>ipcRenderer.invoke('planner:tour-get'),onTour:listener=>{const f=(_e,v)=>listener(v);ipcRenderer.on('planner:tour-state',f);return()=>ipcRenderer.removeListener('planner:tour-state',f);}});
