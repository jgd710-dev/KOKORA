import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
export function verifyRuntime(config) {
  const host = path.dirname(config.agentRoot);
  const commit = execFileSync("git", ["-C", host, "rev-parse", "HEAD"], {
    encoding: "utf8",
    windowsHide: true,
  }).trim();
  const dirty = execFileSync("git", ["-C", host, "diff", "HEAD", "--"], {
    encoding: "utf8",
    windowsHide: true,
  });
  const agentVersion = JSON.parse(
    fs.readFileSync(path.join(config.agentRoot, "package.json"), "utf8"),
  ).version;
  const executorVersion = execFileSync(config.opencode, ["--version"], {
    encoding: "utf8",
    windowsHide: true,
  }).trim();
  const hash = (file) =>
    crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
  if (
    commit !== "dab19adc0847e32e39b7fc8ff90cb392561fb826" ||
    dirty ||
    agentVersion !== "0.6.0" ||
    executorVersion !== "1.18.32" ||
    hash(config.opencode) !==
      "cf664aa1da32b788f9b2699b84a9bb9be30b7e025693b90f9b85829d5fe4e252" ||
    hash(path.join(config.agentRoot, "dist", "index.js")) !==
      "48cee7874f4efe5fdbe09b04254fe80663ef6e95dc0ffaf1f7bdcb43aa3a7123"
  )
    throw new Error(
      "Locked runtime verification failed; no upgrade or download performed",
    );
  return { commit, agentVersion, executorVersion };
}
