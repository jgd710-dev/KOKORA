// Coalesce only visible reply text. Tool and lifecycle facts stay immediate;
// native history remains the complete source of truth.
export function replyProjection(send, schedule=setTimeout, cancel=clearTimeout) {
  const pending=new Map();
  let timer=null;
  function flush(){
    if(timer!==null)cancel(timer);
    timer=null;
    for(const item of pending.values())send('item.updated',{item});
    pending.clear();
  }
  function text(id,value,isDelta=false){
    const previous=pending.get(id);
    const item=previous||{id,type:'agent_message'};
    if(isDelta){
      if(item.text!==undefined)item.text+=value;
      else item.delta=(item.delta||'')+value;
    }else{item.text=value;delete item.delta;}
    pending.set(id,item);
    if(timer===null)timer=schedule(flush,200);
  }
  return {text,flush};
}
