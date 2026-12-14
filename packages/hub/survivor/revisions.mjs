// Exact reviewed package versions only; adding a candidate never changes .2.
import fs from 'node:fs';
export const revisions = JSON.parse(fs.readFileSync(new URL('./revisions.json',import.meta.url)));
export function basicRevision(p) {
  const key = p?.packageKey || p?.enabledToolkits?.find(k => revisions[k]);
  return revisions[key] ? {key,...revisions[key]} : null;
}
