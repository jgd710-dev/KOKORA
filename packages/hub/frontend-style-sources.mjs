import path from 'node:path';
// Build-time only: generate utilities from actual shipped UI sources, never the
// repository's unrelated evidence/build/archive trees. The pinned CSS stays read-only.
export function nativeStyleSources(code,{frontendRoot,applicationRoot}){
 const anchor='@import "tailwindcss";';if(!code.includes(anchor))throw Error('NATIVE_STYLE_SOURCE_ANCHOR_CHANGED');
 const source=p=>path.resolve(p).replaceAll('\\','/');
 return code.replace(anchor,'@import "tailwindcss" source(none);')+'\n@source "'+source(path.join(frontendRoot,'src'))+'";\n@source "'+source(path.join(applicationRoot,'integrations'))+'";\n';
}
