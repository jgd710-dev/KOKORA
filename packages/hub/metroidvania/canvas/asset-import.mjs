// Retain the Toolkit taxonomy at this compatibility entry; imports remain shared.
import {setAssetType as setType} from '../../assets/import.mjs';
import {useCategory} from './asset-catalog.mjs';
export {importAssets} from '../../assets/import.mjs';
export const setAssetType=(p,body)=>setType(p,{...body,category:body.category||useCategory[body.type]});
