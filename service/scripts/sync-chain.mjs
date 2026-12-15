import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const input = readFileSync('../chain/exports/client.ts', 'utf8');
const hash = createHash('sha256').update(input).digest('hex');
const output = `// Generated from chain/exports/client.ts (SHA256 ${hash}).\n${input}`;
const path = 'src/generated/chain-client.ts';
if (process.argv.includes('--check')) {
  if (readFileSync(path, 'utf8') !== output) throw new Error('Chain client export differs. Run npm run sync:chain.');
} else {
  mkdirSync('src/generated', { recursive: true });
  writeFileSync(path, output);
}
