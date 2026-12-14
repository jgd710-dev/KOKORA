import fs from 'node:fs';
import path from 'node:path';
import {scenePresetFiles} from '../creator/block-presets.mjs';
// Exact existing source identities; no copied art, generated art or new registry.
const facts=[
 ['ee513ec7be1752021225600b299b09ae85898012d48cad6730fc445e6d210dfa',[0,40,1206,1220]],
 ['8de5cea992fc7531de3fc052b772648a77498560aa801506d7783a5bab6e1e29',[97,53,1208,1206]],
 ['2149f652d1123fc53214d71d5821ad20f5d5a5f09574dd465b4ae1661f5510d1',[0,37,1172,1214]],
 ['107b00ea06ac27ac5cc04717034b07c4038c1a46d7f00ecca121dce8dbe81044',[49,21,1199,1230]],
 ['c59e7f23de635808f9e858135aa16994cc1ab6d4e92299e466e89105b07cdc83',[0,21,1208,1214]],
 ['4c12e523637ebf656524bfa3c7a0b6e1bb1e56ddd664387ecd6883f38a3b02b1',[0,0,1254,1254]],
 ['65c1308791c62582b172411af7920fe6720251ecf52c3db381d4e82e61c2c7b4',[0,0,1254,1254]],
 ['c3cff7351262571769a5f4c453633b7e5ec4ee55368dccf0a841915e0e82e4f8',[0,0,1254,1254]]
];
export function sceneBlocks(){return scenePresetFiles.flatMap(([name,displayName,semanticCategory,kind],i)=>{
 const file=process.env.KOKORA_LEGACY_SCENE_ASSETS?path.join(process.env.KOKORA_LEGACY_SCENE_ASSETS,name):'';if(!fs.existsSync(file))return [];
 const [sha256,bbox]=facts[i];return [{assetId:'image:'+sha256.slice(0,24),displayName,file,sha256,size:[1254,1254],bbox,pivot:[(bbox[0]+bbox[2])/2,bbox[3]],anchor:'BOTTOM_CENTER',alpha:i<5,semanticType:'VISUAL',semanticCategory,tags:[name,'村庄积木'],source:{kind:'SHARED_LIBRARY',originalName:name},supportedTransforms:['scale','flip'],animationStates:[],style:'LOCAL_VILLAGE',placementSurface:'UNBOUND',provenance:{sourceType:'USER_IMPORTED',generationRecord:'NOT_PROVIDED',sha256},license:{status:'USER_CONFIRMATION_REQUIRED',redistribution:'HOLD'},...(kind?{creatorPreset:{kind,name:displayName,door:[650/1254*320,920/1254*320]}}:{})}];
});}
