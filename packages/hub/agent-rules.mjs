import path from 'node:path';import {fileURLToPath} from 'node:url';
// Rules every execution-agent session receives, for every project (new and existing), without touching project files:
// the Hub lists them in the native OpenCode config `instructions` when it launches the native server (hub/start.mjs).
const dir=path.join(path.dirname(fileURLToPath(import.meta.url)),'agent-rules');
export const agentRuleFiles=['shortcut-hint.md','kokora-work-guide.md'].map(f=>path.join(dir,f));
export const withAgentRules=native=>({...native,instructions:[...new Set([...(native.instructions||[]),...agentRuleFiles])]});
