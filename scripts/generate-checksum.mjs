#!/usr/bin/env node
/**
 * Computes and writes a standard SHA-256 checksum file (<artifact>.sha256).
 * Usage: node scripts/generate-checksum.mjs <file-path>
 */
import { createHash } from 'node:crypto';
import { createReadStream, writeFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';

const targetArg = process.argv[2];
if (!targetArg) {
  console.error('Usage: node scripts/generate-checksum.mjs <file-path>');
  process.exit(1);
}

const targetPath = resolve(process.cwd(), targetArg);
const hash = createHash('sha256');
const stream = createReadStream(targetPath);

stream.on('data', (chunk) => hash.update(chunk));
stream.on('error', (err) => {
  console.error(`Failed to hash ${targetPath}:`, err.message);
  process.exit(1);
});
stream.on('end', () => {
  const digest = hash.digest('hex').toLowerCase();
  const outLine = `${digest}  ${basename(targetPath)}\n`;
  const outPath = `${targetPath}.sha256`;
  writeFileSync(outPath, outLine, 'utf8');
  console.log(`Generated ${outPath}: ${digest}`);
});
