'use strict';
// R6: unsaved scene edits must never be dropped silently. Used when the Hub window is closed; the dialog is injected so it can be tested.
// Returns true when closing may go ahead.
function confirmDiscardEdits({dialog,win,dirty}){
  if(!(dirty>0))return true;
  const choice=dialog.showMessageBoxSync(win,{type:'warning',buttons:['继续编辑','不保存并退出'],defaultId:0,cancelId:0,noLink:true,title:'KOKORA',message:'画面里还有 '+dirty+' 处未保存的修改',detail:'现在退出，这些修改会丢失。回到巡览点“保存”可以把它们写入场景文件。'});
  return choice===1;
}
module.exports={confirmDiscardEdits};
