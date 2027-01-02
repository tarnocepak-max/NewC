import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

function listFilesRecursive(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const found: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      found.push(...listFilesRecursive(full));
    } else {
      found.push(full);
    }
  }
  return found;
}

const targetDir = path.resolve('public/assets/aistudio');
const files = listFilesRecursive(targetDir);

assert.equal(
  files.length,
  0,
  `public/assets/aistudio must not contain files (would be deployed in dist/assets/aistudio): found ${files.length} file(s), e.g. ${files.slice(0, 5).map((f) => path.relative(targetDir, f)).join(', ')}`,
);

console.log('public-aistudio-guard.test.ts: PASS');
