export const guideCategories=["游戏整体创作","剧情与交互","战斗与特效","修改与修复","游戏质量提升"];
export const inspirationCategories=['游戏开始','素材','场景','角色','战斗','VFX','敌人','交互','剧情','游戏系统','优化','导出'];
export function filterPrompts(items,{category='全部',query='',recommended=false,gameType}={}){
 const q=query.trim().toLocaleLowerCase(),result=items.filter(p=>(category==='全部'||p.category===category)&&(!recommended||!p.toolkits?.length||p.toolkits.includes(gameType))&&(!q||[p.title,p.description,p.body].join(' ').toLocaleLowerCase().includes(q)));
 return recommended?result.sort((a,b)=>Number(!!b.toolkits?.includes(gameType))-Number(!!a.toolkits?.includes(gameType))):result;
}
