// Task text of "让 AI 接线": put the caret on the first editable "用途说明" of the NEWEST task block and select its sentence, so the user can type over it at once.
// The input box may already hold an earlier draft (the task is appended, never replacing what is typed), so the search starts at the last task header.
// Works on whatever DOM the (locked) native composer renders: it only looks for text nodes holding the header / the label and selects the rest of that line.
export const PURPOSE_LABEL='用途说明：';
export const TASK_HEADER='刚从建造栏放置';
// Returns true when a "用途说明" was found and selected.
export function selectFirstPurpose(field,doc=field.ownerDocument){
  const walker=doc.createTreeWalker(field,4/* NodeFilter.SHOW_TEXT */),nodes=[];
  for(let node=walker.nextNode();node;node=walker.nextNode())nodes.push(node);
  let headerNode=-1,headerAt=0;
  nodes.forEach((node,i)=>{const at=(node.nodeValue||'').lastIndexOf(TASK_HEADER);if(at>=0){headerNode=i;headerAt=at;}});
  for(let i=Math.max(headerNode,0);i<nodes.length;i++){
    const node=nodes[i],text=node.nodeValue||'',at=text.indexOf(PURPOSE_LABEL,i===headerNode?headerAt:0);
    if(at<0)continue;
    const start=at+PURPOSE_LABEL.length,nl=text.indexOf('\n',start),end=nl<0?text.length:nl;
    if(end<=start)continue;
    const range=doc.createRange();range.setStart(node,start);range.setEnd(node,end);
    const sel=doc.defaultView.getSelection();sel.removeAllRanges();sel.addRange(range);
    try{node.parentElement?.scrollIntoView({block:'nearest'});}catch{}
    return true;
  }
  return false;
}
// Focus the field, then try for up to ~1 s (the editor renders the new text a moment after the store changes).
export function focusFirstPurpose(doc=document,{tries=20,delay=50}={}){
  let n=0;const go=()=>{
    const field=doc.querySelector('.hub-native [role="textbox"][contenteditable]');
    if(field){field.focus();if(selectFirstPurpose(field,doc))return;}
    if(++n<tries)setTimeout(go,delay);};
  requestAnimationFrame(go);
}
