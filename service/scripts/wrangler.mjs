import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

mkdirSync('.cache/wrangler/logs', { recursive: true });
const result = spawnSync(process.execPath, ['node_modules/wrangler/bin/wrangler.js', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: { ...process.env, XDG_CONFIG_HOME: resolve('.cache/wrangler/config'), WRANGLER_LOG_PATH: resolve('.cache/wrangler/logs'),
    WRANGLER_SEND_METRICS: 'false', WRANGLER_HIDE_BANNER: 'true' },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
