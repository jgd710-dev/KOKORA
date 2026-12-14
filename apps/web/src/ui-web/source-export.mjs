import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const allowedRoot = /^(?:index\.html?|README(?:\.[^.]*)?|package\.json|package-lock\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|(?:vite|next|astro|svelte|webpack|postcss|tailwind)\.config\.[cm]?[jt]s|tsconfig(?:\.[^.]*)?\.json|[a-z0-9_-]+\.(?:html?|css|[cm]?[jt]sx?|vue|svelte|json|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|txt|xml|webmanifest))$/i;
const allowedAsset = /\.(?:html?|css|[cm]?[jt]sx?|vue|svelte|json|svg|png|jpe?g|webp|gif|ico|woff2?|ttf|mp4|webm|avif|txt|xml|webmanifest)$/i;
const excluded = /^(?:\.git|\.openloaf|\.opencode|\.codex|node_modules|dist|build|coverage|cache|\.cache|tmp|temp|work|logs?|screenshots?|preview|artifacts?)$/i;
const sensitive = /(?:^\.|\.env(?:\.|$)|auth|credential|secret|api[-_]?key|token|session|private[-_]?key|\.pem$|\.p12$|\.pfx$)/i;
const secretContent = /(?:sk-[A-Za-z0-9_-]{20,}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|(?:DEEPSEEK|OPENAI|ANTHROPIC)_API_KEY\s*[:=]\s*['"]?[^\s'";]{8,})/i;

export function collectSourceFiles(rootPath, { maxFiles = 2000, maxBytes = 100 * 1024 * 1024 } = {}) {
  const root = fs.realpathSync(rootPath);
  const files = [];
  let bytes = 0;
  function visit(dir, relative = '') {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = relative ? relative + '/' + entry.name : entry.name;
      if (excluded.test(entry.name) || sensitive.test(entry.name) || entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (relative || /^(?:src|public|assets|static|styles|scripts|images|fonts)$/i.test(entry.name)) visit(path.join(dir, entry.name), rel);
        continue;
      }
      if (!entry.isFile() || !(relative ? allowedAsset : allowedRoot).test(entry.name)) continue;
      const absolute = path.join(dir, entry.name);
      const real = fs.realpathSync(absolute);
      if (!real.startsWith(root + path.sep)) throw Error('Source file outside project root');
      const stat = fs.statSync(real);
      bytes += stat.size;
      if (files.length >= maxFiles || bytes > maxBytes) throw Error('Source export exceeds safe size limit');
      const data = fs.readFileSync(real);
      if (/\.(?:html?|css|[cm]?[jt]sx?|json|svg|yaml|lock)$/i.test(entry.name) && secretContent.test(data.toString('utf8'))) throw Error('Source export contains possible credential content: ' + rel);
      files.push({ path: rel, data });
    }
  }
  visit(root);
  if (!files.some(f => f.path.toLowerCase() === 'index.html') && !files.some(f => f.path === 'package.json')) throw Error('No runnable website entry found');
  return files;
}

export function sourceZip(rootPath, frontendRoot) {
  const require = createRequire(path.join(frontendRoot, 'package.json'));
  const { zipSync } = require('fflate');
  const files = collectSourceFiles(rootPath);
  return { bytes: Buffer.from(zipSync(Object.fromEntries(files.map(f => [f.path, f.data])))), files: files.map(f => f.path) };
}
