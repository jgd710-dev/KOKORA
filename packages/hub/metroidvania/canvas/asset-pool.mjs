// Compatibility entry: the existing asset records/imports are shared, not gameplay-owned.
export * from '../../assets/pool.mjs';
import * as core from '../../assets/pool.mjs';
// Legacy Toolkit projection only. Never grant these capabilities in Generic Core.
const legacy=a=>{const {mediaKind,semanticCategory,legacyToolkitSemantic,...old}=a;return {...old,recommendedCapability:a.recommendedCapability??({enemy:'ENEMY',platform:'PLATFORM',reward:'ONE_TIME_REWARD',future_chest:'DECORATION'})[a.source.assetKey]??(a.source.kind==='INSTALLED_PACK'&&a.source.assetKey!=='player_animation'?'DECORATION':null)};};
export const packedAssets=()=>core.packedAssets().map(legacy);
export const projectAssets=p=>core.projectAssets(p).map(legacy);
export const assetPool=p=>core.assetPool(p).map(legacy);
export const boundAsset=(p,id)=>legacy(core.boundAsset(p,id));
