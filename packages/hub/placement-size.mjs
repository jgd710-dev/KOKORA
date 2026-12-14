// First-placement size, Hub side (OPEN-ISSUES 85). Pure. The Hub only says WHAT the picture is (category) and, when known, the recommended world size;
// Godot (which knows the camera and the hero) decides the final initial size, one function for the preview and the placement.
import fs from 'node:fs';
const table=JSON.parse(fs.readFileSync(new URL('./placement-sizes.json',import.meta.url),'utf8')).entries;
const norm=ref=>String(ref||'').replace(/^res:\/\//,'').replace(/\\/g,'/');
const box=v=>Array.isArray(v)&&v.length===2&&v.every(n=>Number.isFinite(n)&&n>=1&&n<=4096)?[Math.round(v[0]),Math.round(v[1])]:null;
// asset: the package manifest entry / project card; ref: its reference. A package's own `recommendedWorldSize` wins over the table.
export function recommendedWorldSize(asset,ref){
  const own=box(asset?.recommendedWorldSize);if(own)return own;
  const r=norm(ref||asset?.ref||asset?.resourceRef);if(!r)return null;
  const hit=table.find(e=>r===e.path||r.endsWith('/'+e.path));
  return hit?box(hit.size):null;
}
// 'decoration' | 'mechanism' | 'terrain' | 'block' (blocks arrive with M4a and are never rescaled).
export const placementCategory=placement=>placement?.category==='mechanism'||placement?.category==='terrain'||placement?.category==='block'?placement.category:'decoration';
