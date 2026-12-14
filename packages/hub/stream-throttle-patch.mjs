// Render-performance patch of the web app's chat message component (agent-chat-message.tsx), applied when the frontend is built (build.mjs) and by the replay tool.
// The locked sources on disk stay untouched; this is the one tracked place that says what is changed: the two Streamdown usages that show message text become
// ThrottledStreamdown (integrations/hub/stream-throttle.jsx), which renders exactly the same output but, while a LONG text is still streaming, re-renders it at most
// every few hundred ms (see that file). A missing anchor throws, so a different upstream source fails the build instead of silently losing the patch.
const IMPORT='import { Streamdown, type LinkSafetyModalProps } from "streamdown";';
const USAGES=[
  ['<Streamdown {...streamdownProps()} animated={streamdownAnimation} isAnimating={!!item.streamId}>{item.text}</Streamdown>','<ThrottledStreamdown {...streamdownProps()} animated={streamdownAnimation} streaming={!!item.streamId} text={item.text} />'],
  ['<Streamdown {...streamdownProps()} animated={streamdownAnimation} isAnimating={running}>{text}</Streamdown>','<ThrottledStreamdown {...streamdownProps()} animated={streamdownAnimation} streaming={running} text={text} />'],
];
export function patchAgentChatMessage(code,hubDir,{lazyDetails=true}={}){
  const count=(s,what)=>s.split(what).length-1;
  if(count(code,IMPORT)!==1)throw Object.assign(Error('STREAM_PATCH_ANCHOR_MISSING: streamdown import'),{code:'STREAM_PATCH_ANCHOR_MISSING'});
  let out=code.replace(IMPORT,IMPORT+'\nimport { ThrottledStreamdown } from "'+String(hubDir).replace(/\\/g,'/')+'/stream-throttle.jsx";');
  for(const [from,to] of USAGES){
    if(count(out,from)!==1)throw Object.assign(Error('STREAM_PATCH_ANCHOR_MISSING: '+from.slice(0,70)),{code:'STREAM_PATCH_ANCHOR_MISSING'});
    out=out.replace(from,to);
  }
  if(lazyDetails){
    out=out.replaceAll('\r\n','\n');
    for(const [start,end] of [['function AgentReasoningSummary','type AgentCommandItem'],['export function AgentCommandGroup','function AgentSingleCommand']]){
      const a=out.indexOf(start),b=out.indexOf(end,a);
      if(a<0||b<0)throw Error('STREAM_PATCH_ANCHOR_MISSING: detail section');
      let section=out.slice(a,b);
      const old='<details className="group min-w-0 text-left">';
      if(count(section,old)!==1)throw Error('STREAM_PATCH_ANCHOR_MISSING: details');
      // Keep mounted after the first opening, preserving selection and nested
      // expansion state. Closed, never-opened bodies have no visible geometry.
      section=section.replace('const { t } = useTranslation();','const { t } = useTranslation();\n    const [bodyMounted, setBodyMounted] = useState(false);');
      section=section.replace(old,'<details className="group min-w-0 text-left" onToggle={(event) => { if(event.target === event.currentTarget && event.currentTarget.open) setBodyMounted(true); }}>');
      const anchor='</summary>\n';
      if(count(section,anchor)!==1)throw Error('STREAM_PATCH_ANCHOR_MISSING: summary');
      section=section.replace(anchor,anchor+'            {bodyMounted && <>\n').replace('        </details>','            </>}\n        </details>');
      out=out.slice(0,a)+section+out.slice(b);
    }
  }
  return out;
}
