// Project design lives in the existing Draft and its Undo/Redo history.
export const briefType='PROJECT_BRIEF';
export const projectBrief=modules=>modules.find(m=>m.module_type===briefType)?.properties||null;
export function validateBrief(modules){
 const rows=modules.filter(m=>m.module_type===briefType);if(rows.length>1)throw Error('PROJECT_BRIEF_DUPLICATE');
 for(const m of rows){const p=m.properties;if(p.parentId!=='WORLD'||typeof p.title!=='string'||!p.title.trim()||p.title.length>80||typeof p.direction!=='string'||p.direction.length>3000||!['DISCUSSING','DESIGN'].includes(p.status))throw Error('PROJECT_BRIEF_INVALID');}
 return modules;
}
export function editBrief(modules,i){
 if(i.type!=='UPDATE_PROJECT_BRIEF')return null;
 const next=structuredClone(modules),m=next.find(m=>m.module_type===briefType),old=m?.properties||{parentId:'WORLD',title:'我的游戏',direction:'',status:'DISCUSSING'};
 const p={...old,...Object.fromEntries(Object.entries(i.values||{}).filter(([k])=>['title','direction','status'].includes(k)))};
 if(m)m.properties=p;else next.push({instance_id:'project:brief',module_type:briefType,position:null,properties:p});return validateBrief(next);
}
