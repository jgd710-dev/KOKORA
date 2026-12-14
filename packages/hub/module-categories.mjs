// One display taxonomy shared by the catalogue and UI; no resource database.
// Only the first level is shown and used for filtering (all / UI / mechanic). A module's optional `subcategory` is kept in module.json as internal information and is no longer used by the front end.
export const moduleCategories=[['all','全部模块'],['ui','游戏 UI 模块'],['mechanic','游戏机制模块']];
const known=new Set(moduleCategories.map(([id])=>id));
// Anything that is not a first-level category (for example a second-level selection a previous version may have remembered) is safely read as "all".
export const normalizeCategory=value=>known.has(value)?value:'all';
export const filterModules=(modules,category)=>{const c=normalizeCategory(category);return (modules||[]).filter(m=>c==='all'||m.category===c);};
