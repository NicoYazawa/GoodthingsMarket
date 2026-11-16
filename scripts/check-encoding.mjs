#!/usr/bin/env node
// 编码守卫：禁止源码/文档中出现 UTF-8 被按 GBK 解码后写回的 mojibake，以及 U+FFFD。
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOTS = ['apps', 'packages', 'docs', 'deploy', 'scripts'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.js', '.mjs', '.md', '.json', '.prisma', '.sql', '.css', '.html', '.yml', '.yaml']);
const SKIP = /(node_modules|generated|coverage|dist|\.turbo|stryker|package-lock\.json|pnpm-lock\.yaml|check-encoding\.mjs)/;
// 常见 UTF-8→GBK 乱码字符（用码点定义，避免守卫脚本自身被误报）
const CODEPOINTS = [0xfffd, 0x951b, 0x9428, 0x6d93, 0x6d5c, 0x93c2, 0x7039, 0x9359, 0x93b4, 0x93c0, 0x93c4, 0x9422, 0x7487, 0x59dd, 0x935f, 0x95bf, 0x9352, 0x93c3, 0x6769, 0x6d60, 0x9427, 0x699b, 0x9350, 0x9354, 0x9357, 0x93b5, 0x95c7, 0x9286, 0x9241, 0x923c, 0x922b, 0x93b9];
const MARKERS = [...String.fromCodePoint(...CODEPOINTS)];

function walk(dir, hits) {
  for (const entry of readdirSync(dir)) {
    if (SKIP.test(entry)) continue;
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) walk(full, hits);
    else if (EXTENSIONS.has(entry.slice(entry.lastIndexOf('.')))) {
      const text = readFileSync(full, 'utf8');
      const found = MARKERS.filter((marker) => text.includes(marker));
      if (found.length > 0) hits.push(`${relative(process.cwd(), full)} <- ${found.join(',')}`);
    }
  }
}

const hits = [];
for (const root of ROOTS) {
  try { walk(root, hits); } catch { /* 目录不存在则跳过 */ }
}
if (hits.length > 0) {
  console.error('发现疑似编码损坏（mojibake）：');
  for (const hit of hits) console.error('  ' + hit);
  process.exit(1);
}
console.log('encoding check passed');