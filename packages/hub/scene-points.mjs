export const pointLabels=['①','②','③','④','⑤','⑥','⑦','⑧','⑨','⑩'];
export function scenePoints(value){return Array.isArray(value)?value:value?[value]:[];}
export function addScenePoint(value,reference){
 const old=scenePoints(value).filter(p=>p.projectId===reference.projectId&&p.sceneId===reference.sceneId&&p.imageVersion===reference.imageVersion&&p.sourceVersion===reference.sourceVersion);
 const number=pointLabels.map((_,i)=>i+1).find(n=>!old.some(p=>p.number===n));
 return number?[...old,{...reference,number,label:pointLabels[number-1]}]:old;
}
