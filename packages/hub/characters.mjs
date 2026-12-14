// Read-only grouping by declared identity. Original asset records remain intact.
import {assetClassification} from './asset-categories.mjs';
export const actionNames={idle:'待机',run:'奔跑',walk:'行走',jump:'跳跃',fall:'下落',attack:'攻击',slide_pose:'滑铲姿态',hurt:'受击',death:'死亡'};
export const characterType=a=>assetClassification(a).secondary||'人物';
export function characterCards(assets){
 const groups=new Map(),out=[];
 for(const a of assets){
   const isCharacter=['角色','敌人'].includes(assetClassification(a).primary);
   if(!isCharacter&&!a.characterId){out.push(a);continue;}
   const owner=a.source?.kind==='INSTALLED_PACK'?a.source.packageId+'@'+a.source.version:'project';
   const registryIdentity=isCharacter&&a.classificationSource?.kind==='VERIFIED_PACKAGE_REGISTRY'?a.classificationSource.assetId:null;
   const key=owner+':'+(a.characterId||registryIdentity||a.assetId);
   if(!groups.has(key))groups.set(key,[]);groups.get(key).push(a);
 }
 for(const [id,resources] of groups){
   const runtime=resources.find(a=>a.resourceRole!=='PORTRAIT')||resources[0],portrait=resources.find(a=>a.resourceRole==='PORTRAIT'),animated=resources.find(a=>a.animationStates?.length),actions=[];
   for(const a of resources)for(const state of a.animationStates||[]){if(actions.some(c=>c.name===state.name))continue;
     const frames=state.frames||[],status=frames.length===0?'UNAVAILABLE':frames.length===1?'POSE':'SEQUENCE';
     actions.push({...state,frames,status,label:actionNames[state.name]||state.name,sourceAssetId:a.assetId});
   }
   if(!actions.length&&resources.filter(a=>a.resourceRole!=='PORTRAIT').length>1)for(const a of resources.filter(a=>a.resourceRole!=='PORTRAIT'))actions.push({name:a.assetId,label:'静态外观 '+(actions.length+1),status:'POSE',frames:[{previewAssetId:a.assetId,pivot:a.pivot}],loop:false});
   out.push({...runtime,displayName:runtime.characterName||(resources.length>1&&runtime.classificationSource?.kind==='VERIFIED_PACKAGE_REGISTRY'?characterType(runtime):runtime.displayName),animationStates:actions,character:{id,portrait,preview:portrait||runtime,resources,actions,animated:actions.filter(c=>c.status==='SEQUENCE').length,poses:actions.filter(c=>c.status==='POSE').length,identitySource:runtime.characterIdentitySource||runtime.classificationSource?.kind||'EXPLICIT_ASSET_ID',runtime:!!(animated||resources.some(a=>a.resourceRole!=='PORTRAIT'))}});
 }
 return out;
}
