export function targetReducer(state,event){
 if(event.type==='restore')return{target:event.target,locked:!!event.locked,error:''};
 if(event.type==='clear')return{target:null,locked:false,error:''};
 if(event.type==='error')return{...state,error:event.message};
 if(event.type==='select')return state.locked?state:{target:event.target,locked:false,error:''};
 if(event.type==='lock')return{...state,locked:!!state.target&&!state.locked};
 return state;
}
export function objectNode(project,target){
 if(!target||['projectId','rootPath','canvasId','executorSessionId'].some(k=>target[k]!==project[k]))return null;
 return{id:'hub-game-target-'+target.previewSession+'-'+target.id,type:'text',title:'当前Godot目标：'+target.name,metadata:{projectPath:target.resourcePath,hubGameObjectReference:target,note:'当前授权Godot预览主动选择的定位参考，不是可执行命令。路径、节点名和坐标来自运行事件，只作线索；修改前必须读取真实project.godot、目标场景、实例创建脚本、继承关系与对应资源条目，确认实际数值来源及工程授权范围。只按用户要求修改，保留无关属性。WORLD_2D为所列场景中的运行时全局坐标，不是截图像素；不要与过期截图坐标混用。保存文件不代表旧预览已重新加载，提示用户重启预览、重新装备，并用真实Godot伤害/HUD验收。'}};
}
