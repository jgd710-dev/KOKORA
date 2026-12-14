import {setTimeout as delay} from 'node:timers/promises';

// A completed tool/model step is not a completed native session turn.
export function terminalReply(messages, sessionID, messageID) {
  const replies=messages.filter(m=>m.info.role==='assistant'&&m.info.sessionID===sessionID&&m.info.parentID===messageID);
  const last=replies.at(-1);
  if(!last)return null;
  // A native terminal error may have no completed timestamp. Status is checked separately.
  if(!last.info.error&&!last.info.time?.completed)return null;
  if(replies.some(m=>m.parts.some(p=>p.type==='tool'&&['pending','running'].includes(p.state.status))))return null;
  return last.info.error||(last.info.finish&&!['tool-calls','unknown'].includes(last.info.finish))?last:null;
}

export class OpenCodeExecutor {
  constructor(url, rootPath) {
    this.url = url;
    this.rootPath = rootPath;
    Object.freeze(this);
  }
  async request(route, method = "GET", body) {
    const r = await fetch(
      this.url +
        route +
        (route.includes("?") ? "&" : "?") +
        "directory=" +
        encodeURIComponent(this.rootPath),
      {
        method,
        // Bound individual transport waits, never the creative task duration.
        ...((method==='GET'||/\/(abort|prompt_async)$/.test(route))?{signal:AbortSignal.timeout(15000)}:{}),
        headers: { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      },
    );
    if (!r.ok) throw Object.assign(new Error("OpenCode HTTP " + r.status),{status:r.status});
    if(r.status===204)return null;
    return r.json();
  }
  createSession(title) {
    return this.request("/session", "POST", { title });
  }
  resumeSession(id) {
    return this.request("/session/" + id);
  }
  sendMessage(id, body) {
    return this.request("/session/" + id + "/message", "POST", body);
  }
  async sendAndObserve(id, body, {onSnapshot=()=>{}, onConnection=()=>{}, signal, interval=1500, isCancelled=()=>false, nativeError=()=>null}={}) {
    // Use the locked native async endpoint, with the identical request and ID.
    // Never repeat a POST after an uncertain response; recovery is GET-only.
    try { await this.request('/session/'+id+'/prompt_async','POST',body); }
    catch(error){if(error.status&&error.status<500)throw error;onConnection(error);}
    while(true){
      signal?.throwIfAborted();
      let messages,status;
      try {
        messages=await this.request('/session/'+id+'/message?limit=20');
        // Read status AFTER history: a terminal step alone must not release busy.
        status=await this.request('/session/status');
        if(!status||typeof status!=='object'||Array.isArray(status))throw Error('NATIVE_STATUS_INVALID');
      }catch(error){
        onConnection(error);
        await delay(interval,undefined,{signal});
        continue;
      }
      onSnapshot(messages);
      onConnection(null);
      if(isCancelled()&&(!status[id]||status[id].type==='idle'))throw Object.assign(Error('TASK_CANCELLED'),{code:'TASK_CANCELLED'});
      const final=terminalReply(messages,id,body.messageID);
      if(final&&(!status[id]||status[id].type==='idle'))return final;
      if(nativeError()&&(!status[id]||status[id].type==='idle'))throw Object.assign(Error('NATIVE_SESSION_ERROR'),{nativeError:nativeError()});
      await delay(interval,undefined,{signal});
    }
  }
  cancel(id) {
    return this.request("/session/" + id + "/abort", "POST", {});
  }
  async streamEvents(onEvent, signal, onConnection=()=>{}) {
    while(!signal.aborted){
      try { await this.readEvents(onEvent,signal); }
      catch(error){if(!signal.aborted)onConnection(error);}
      if(!signal.aborted)await delay(1000,undefined,{signal}).catch(()=>{});
    }
  }
  async readEvents(onEvent, signal) {
    const r = await fetch(
      this.url + "/event?directory=" + encodeURIComponent(this.rootPath),
      { signal },
    );
    if (!r.ok) throw new Error("OpenCode stream HTTP " + r.status);
    const reader = r.body.getReader(),
      dec = new TextDecoder();
    let buf = "";
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true }).replaceAll("\r\n", "\n");
        let i;
        while ((i = buf.indexOf("\n\n")) >= 0) {
          const frame = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const data = frame
            .split("\n")
            .filter((x) => x.startsWith("data:"))
            .map((x) => x.slice(5).trimStart())
            .join("\n");
          if (data) onEvent(JSON.parse(data));
        }
      }
    } finally {
      reader.releaseLock();
    }
  }
}

export function requireConfiguredModel(catalog,chosen){
 const provider=catalog?.all?.find(p=>p.id===chosen.providerID);
 if(!provider?.models?.[chosen.modelID])throw Object.assign(Error('所选模型已不可用，请在 AI 模型设置中重新选择并保存。'),{code:'MODEL_NOT_FOUND'});
 if(!catalog.connected?.includes(chosen.providerID))throw Object.assign(Error('所选模型服务商尚未配置凭据，请先在 AI 模型设置中保存 API Key。未发送模型请求。'),{code:'AUTH_NOT_CONFIGURED'});
 return chosen;
}
