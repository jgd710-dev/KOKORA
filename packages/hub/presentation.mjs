// Read-only projections of the existing package/binding records. No Hub database.
import {assetClassification} from './asset-categories.mjs';
export const hubBase='http://127.0.0.1:19351';
export const coverUrl=p=>hubBase+'/hub/media/package/'+encodeURIComponent(p.packageId)+'/'+encodeURIComponent(p.version);
export const assetUrl=(a,projectId)=>hubBase+'/hub/media/asset/'+encodeURIComponent(projectId)+'/'+encodeURIComponent(a.assetId);
export function homeState(data){
 const packages=(data.packages||[]).filter(p=>p.installed);
 const bound=!!(data.project?.godotProject||data.projects?.some(p=>p.projectId===data.project?.projectId&&p.godotProject));
 if(data.engine?.status!=='AVAILABLE'||data.engine.version!=='4.7.2')return 'ENGINE_REQUIRED';
 if(bound)return 'PROJECT_READY';
 // A compatible engine can create an independent blank game without any toolkit.
 return data.project?.godotProject||data.projects?.some(p=>p.projectId===data.project?.projectId&&p.godotProject)?'PROJECT_READY':'READY_NO_PROJECT';
}
export function packageAssets(data,key){return (data.assets?.installed||[]).filter(a=>a.source?.packageId+'@'+a.source?.version===key);}
const versionParts=v=>String(v||'').split(/[^0-9a-zA-Z]+/).filter(Boolean).map(x=>/^\d+$/.test(x)?Number(x):x);
export function compareVersions(a,b){const x=versionParts(a),y=versionParts(b);for(let i=0;i<Math.max(x.length,y.length);i++){const l=x[i],r=y[i];if(l===r)continue;if(l===undefined)return -1;if(r===undefined)return 1;if(typeof l===typeof r)return l<r?-1:1;return typeof l==='number'?-1:1;}return 0;}
// Newest reviewed (creatable) version; equal versions keep list order. Null when nothing can be created yet.
export function latestCreatable(list){return (list||[]).filter(p=>p.creatable).reduce((best,p)=>!best||compareVersions(p.version,best.version)>=0?p:best,null);}
export const notCreatableReason='该版本尚未通过创建审核，暂时不能新建或试玩；请选择其他版本。';
export const packageOptionLabel=p=>p.name+(p.version?' · '+p.version:'')+(p.creatable?'':'（尚未通过创建审核）');
export function currentPackage(data){const list=data.packages||[];return data.project?list.find(p=>data.project.enabledToolkits?.includes(p.key))||null:latestCreatable(list)||list[0]||null;}
export const categoryOf=a=>assetClassification(a).primary||'未分类';
export const mediaLabel=a=>a.custom?'自定义积木':a.prefab?'积木':a.format||/audio/i.test(a.mediaType||a.mediaKind||'')?'音频':a.animationStates?.length?'动画 · '+a.animationStates.length+' 动作':'静态素材';
export function creationModes(p){return [{id:'demo',label:'创建新游戏',available:!!p?.creatable,reason:'将完整可编辑 Demo 复制到新的独立目录，原 Demo 保留。'}];}
export const stateCopy={
 NO_TOOLKIT:{label:'创作，从一个起点开始',title:'开启你的第一个',accent:'游戏世界',body:'先选一个兼容的游戏工具包。你仍可浏览素材，并与 AI 自由讨论创意。'},
 ENGINE_REQUIRED:{label:'等待 Godot 引擎',title:'让你的创意',accent:'连接真实引擎',body:'配置 Godot 4.7.2 后，即可创建或打开独立空白游戏工程。'},
 INCOMPATIBLE:{label:'引擎与工具包版本不兼容',title:'为你的工程',accent:'准备兼容环境',body:'当前工具包与引擎版本不匹配。工程操作尚未开放，素材和聊天仍可使用。'},
 READY_NO_PROJECT:{label:'Godot 引擎已就绪',title:'从空白工程',accent:'开始你的作品',body:'创建独立 Godot 游戏，通过 AI 自由组合功能模块与素材。'},
 PROJECT_READY:{label:'真实工程 · 原生 AI 创作',title:'继续创造你的',accent:'游戏世界',body:'用自然语言讨论和制作，由原生 AI 在授权范围内修改真实 Godot 工程。Hub 只浏览与管理。'}
};
// Explicit choice wins; "create" never inherits the open project's own toolkit (the dialog then defaults to the latest creatable version).
export function entryPackageKey(kind,packageKey,packages,project){return packageKey||(kind==='create'?undefined:(packages||[]).find(p=>project?.enabledToolkits?.includes(p.key))?.key);}

// OPEN-ISSUES 132: the creation dialog while the Hub continues an import that ended abnormally (import-resume.mjs)
export const resumeText=r=>'Godot 导入异常退出（退出码 '+r.firstExit.code+'），正在自动继续导入（第 '+(r.attempt||2)+' 次）';
