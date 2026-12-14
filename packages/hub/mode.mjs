import {objectNode} from './game-target.mjs';
import {scenePoints} from './scene-points.mjs';
// A presentation/registration mode, not a second project or conversation model.
export const isHubLocation = value => new URL(value, 'http://127.0.0.1').pathname.startsWith('/hub/');
export const hubPages = ['我的工程', '素材库', '世界浏览', '剧情总览', '游戏功能模块'];
export function readOnlyContext(project,currentPackage=null,sceneReference=null,assetReferences=[],gameTarget=null) {
  const references=scenePoints(sceneReference).filter(r=>r.projectId===project.projectId);
  const nodes=references.map(reference=>({id:'hub-scene-reference-'+(reference.number||1),type:'text',title:'用户选中的场景位置 '+(reference.label||reference.number||1)+'（只读参考）',metadata:{hubSceneReference:reference}}));
  const targetNode=objectNode(project,gameTarget);if(targetNode)nodes.push(targetNode);
  return {snapshot:{projectId:project.canvasId,title:project.name,nodes,connections:[],selectedNodeIds:nodes.map(n=>n.id),viewport:{x:0,y:0,zoom:1},hubCapabilities:{pages:{'我的工程':'当前绑定游戏的创建、切换和管理','素材库':'已安装包、图鉴、当前包及用户独立素材查询和按需导入','世界浏览':'Godot真实关卡截图和可选位置参考，不是地图编辑器','剧情总览':'当前工程场景/已连接脚本中的剧情与故事Markdown的只读展示；设定为DRAFT，源码接线为SOURCE_CONNECTED，只有实际输入证据才是PLAY_VERIFIED','游戏功能模块':'已验收Godot模块的真实预览与编号引用；按精确身份查询真实文件及README-AI'},sources:'project.godot, referenced scenes/scripts, story/lore Markdown; derived read-only index, not a second game database',note:'Use normal project file tools freely. These are display capabilities, not a mandatory creation workflow.'},hubAssets:{currentPackage:currentPackage?{packageId:currentPackage.packageId,version:currentPackage.version}:null,references:assetReferences.filter(r=>r.projectId===project.projectId)}},canUndo:false,
    applyOps:()=>{throw Error('HUB_VIEW_IS_READ_ONLY');},undoOps:()=>{throw Error('HUB_VIEW_IS_READ_ONLY');}};
}
