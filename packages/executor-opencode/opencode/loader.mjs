import { pathToFileURL } from "node:url";
const target = pathToFileURL(
  process.env.IC_AGENT_ROOT + "/dist/agent/codex.js",
).href;
const adapter = new URL("./canvas-facade.mjs", import.meta.url).href;
export async function resolve(specifier, context, next) {
  const r = await next(specifier, context);
  return r.url === target ? { url: adapter, shortCircuit: true } : r;
}
