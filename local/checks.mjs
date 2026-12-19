import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { redact } from './project.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const checks = {
  test: ['node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2'],
  typecheck: ['node_modules/typescript/bin/tsc', '--noEmit', '--pretty', 'false'],
};

let running = false;
// Only the installed checkout's own test suite and compiler are available.
// Browser drafts, arguments, paths and credentials are never passed to these processes.
export async function runCheck(name, signal) {
  if (typeof name !== 'string' || !Object.hasOwn(checks, name)) throw Error('Unknown check');
  if (running) throw Object.assign(Error('Busy'), { publicMessage: 'A project check is already running.' });
  running = true;
  try {
    return await new Promise(resolve => {
      const { PATH, TMPDIR, LANG } = process.env;
      execFile(process.execPath, checks[name], {
        cwd: root, env: { PATH, TMPDIR, LANG, NO_COLOR: '1', CI: '1' },
        signal, timeout: 60000, maxBuffer: 256000, windowsHide: true,
      }, (failure, stdout, stderr) => {
        const text = redact([stdout,stderr].join('\n').replaceAll(root, '').trim()).slice(0,16000);
        resolve({ passed: !failure, output: text || (failure ? 'Check interrupted.' : 'Check passed.') });
      });
    });
  } finally { running = false; }
}
