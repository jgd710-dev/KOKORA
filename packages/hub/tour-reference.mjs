// Text forms of a tour selection (R5). Pure functions: the Hub shows them, appends them to the composer and sends them to the planner.
export const SOURCE_LABEL={A:'场景文件里的节点（可精确定位）','A-nested':'来自预制体（只能整体处理）',B:'布局数据条目（按位置与素材推断，不是精确编号）',C:'代码运行时生成（不在场景文件里，只有位置和外观）'};
// The one place that words why a B or C object cannot be edited in the view: it reuses SOURCE_LABEL, so the target bar's source label and the
// "cannot edit" note can never describe the same object in two different ways.
// R6c: the short label shown in the one-line target bar (at most 6 characters); the full wording lives in sourceDetail.
export const SOURCE_SHORT={A:'场景文件','A-nested':'预制体',B:'布局数据',C:'代码生成'};
export const aiOnlyReason=cls=>'这个物体的来源是「'+(SOURCE_LABEL[cls]||cls)+'」，不在场景文件里，不能在画面里直接修改；可以交给 AI。';
// The note the target bar shows. An edit answer belongs to one target (id and class); one that was computed for another object is never shown.
export const editNotice=(t,edit)=>edit&&t&&edit.ok===false&&edit.reason&&edit.targetId===t.id&&edit.sourceClass===t.sourceClass?edit.reason:'';
// R6a: a saved object whose running value differs from the file is positioned by game code; a view edit would not take effect.
const KEYNAME={position:'位置',scale:'缩放'};
export const scriptNote=keys=>'这个物体的'+keys.map(k=>KEYNAME[k]).join('/')+'由脚本控制，画面修改不会生效。';
export function scriptControlText(t,script){
  const f=script.file||{},l=script.live||{},r=a=>a?'('+a.map(n=>Math.round(n*100)/100).join(', ')+')':'?';
  return referenceText(t)+'\n'+scriptNote(script.keys)+'场景文件里的值与运行时的值不同：'+script.keys.map(k=>KEYNAME[k]+' 文件 '+r(f[k])+'，运行时 '+r(l[k])).join('；')+'。请找到设置它的脚本，让这个值能从场景文件或布局数据里调整。';
}
const num=n=>Math.round(n*10)/10;
export function referenceText(t){
  if(!t)return '';
  const lines=['【游戏里选中的对象】'+t.name];
  lines.push('场景：'+t.scenePath);
  if(t.nodePath)lines.push('节点：'+t.nodePath+(t.nodeClass?'（'+t.nodeClass+'）':''));
  if(t.texture)lines.push('贴图：'+t.texture);
  if(t.worldPosition)lines.push('世界坐标：('+t.worldPosition.map(num).join(', ')+')');
  if(t.size)lines.push('大小：'+t.size.map(num).join(' × '));
  if(t.sourceClass)lines.push('来源：'+(SOURCE_LABEL[t.sourceClass]||t.sourceClass)+(t.sourceNote?'；'+t.sourceNote:''));
  if(t.resourcePath&&t.resourcePath!==t.scenePath)lines.push('相关文件：'+t.resourcePath+(t.resourcePointer?' #'+t.resourcePointer:''));
  return lines.join('\n');
}
// Appends after what is already typed; never replaces it. Returns null when the same reference is already the last block.
export function appendReference(current,text){
  const base=String(current||'');if(!text)return null;
  if(base.trimEnd().endsWith(text))return null;
  return base.trim()?base.replace(/\s+$/,'')+'\n\n'+text:text;
}

// A description of staged scene edits for the execution box, used when a save was refused (the file changed) and the user hands the edits to the AI.
const nm=n=>Math.round(n*100)/100;
const OPNAME={'flip_h':'水平翻转','flip_v':'垂直翻转'};
export function editsText(scene,ops){
  const lines=['【在画面里对场景做了这些修改，但没能直接保存（场景文件已被改动）。请在最新的场景文件上实现同样的结果】','场景：'+scene];
  for(const op of ops||[]){
    if(op.kind==='delete'){lines.push('- 删除节点 '+op.path);continue;}
    const parts=[],b=op.before||{},a=op.after||{};
    if(a.position&&b.position&&(a.position[0]!==b.position[0]||a.position[1]!==b.position[1]))parts.push('位置 ('+b.position.map(nm).join(', ')+') → ('+a.position.map(nm).join(', ')+')');
    if(a.scale&&b.scale&&(a.scale[0]!==b.scale[0]||a.scale[1]!==b.scale[1]))parts.push('缩放 ('+b.scale.map(nm).join(', ')+') → ('+a.scale.map(nm).join(', ')+')');
    for(const k of ['flip_h','flip_v'])if(a[k]!==undefined&&a[k]!==b[k])parts.push(OPNAME[k]+(a[k]?'：开':'：关'));
    if(a.z_index!==undefined&&a.z_index!==(b.z_index??0))parts.push('绘制顺序 z_index '+(b.z_index??0)+' → '+a.z_index+'（同一画布范围）');
    lines.push('- 节点 '+op.path+'：'+(parts.join('；')||'无变化'));
  }
  return lines.join('\n');
}

// R6c: ONE paragraph for the location details and the tooltip of the short label: the full source wording, why it cannot be edited (if so) and the
// script-control note. The cannot-edit reason of B/C already contains the full label, so it is not repeated.
export function sourceDetail(t,notice='',scriptNote=''){
  if(!t)return '';
  const full=SOURCE_LABEL[t.sourceClass]||t.sourceClass||'';
  const parts=[];
  if(notice&&full&&notice.includes(full))parts.push(notice);
  else{if(full)parts.push('来源：'+full+'。');if(notice)parts.push('不能直接修改：'+notice);}
  if(t.sourceNote&&!parts.join('').includes(t.sourceNote))parts.push(t.sourceNote+'。');
  if(scriptNote)parts.push(scriptNote);
  return parts.join(' ').replace(/。。/g,'。');
}
