/** Redact bearer tokens, sk- keys, and explicit credential assignments before a string is logged or sent to the browser. */
export declare function redactAgentLog(text: string): string;
/** Buffer stderr by line so credentials split across chunks are redacted as one value. */
export declare function createAgentLogWriter(emit: (text: string) => void, normalize?: (text: string) => string): {
    write(text: string): void;
    flush(): void;
    clear(): void;
};
