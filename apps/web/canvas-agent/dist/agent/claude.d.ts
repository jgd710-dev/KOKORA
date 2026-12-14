import type { AgentEmit } from "./types.js";
/** 使用 Claude CLI 执行一次带 Canvas Agent 工具的任务。 */
export declare function runClaudeTurn(prompt: string, emit: AgentEmit): void;
