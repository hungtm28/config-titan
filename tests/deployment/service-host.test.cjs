'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { test } = require('node:test');

const host = path.resolve(__dirname, '../../scripts/deployment/service-host.cjs');
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate) {
  for (let i = 0; i < 100; i++) {
    if (predicate()) return;
    await delay(50);
  }
  throw new Error('Timed out waiting for service host.');
}

test('service host rejects duplicates, redacts configured secrets and requests graceful shutdown', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'headend-service-test-'));
  fs.mkdirSync(path.join(root, 'config', 'service'), { recursive: true });
  fs.mkdirSync(path.join(root, 'app'));
  fs.mkdirSync(path.join(root, 'logs'));
  const wrapperLog = path.join(root, 'logs', 'HeadendStudio.wrapper.log');
  fs.closeSync(fs.openSync(wrapperLog, 'w'));
  fs.truncateSync(wrapperLog, 10 * 1024 * 1024);
  fs.writeFileSync(path.join(root, 'app', 'server.js'), `
process.on('SIGTERM', () => { console.log('backend graceful'); process.exit(0); });
console.log('started secret=' + process.env.HEADEND_TEST_SECRET);
setInterval(() => {}, 1000);
`);
  const options = { env: { ...process.env, HEADEND_TEST_SECRET: 'synthetic-sensitive-value' } };
  const child = spawn(process.execPath, [host, 'run', root], options);
  let output = '';
  child.stdout.on('data', (data) => { output += data; });
  child.stderr.on('data', (data) => { output += data; });
  try {
    const controlPath = path.join(root, 'config', 'service', 'service-control.json');
    await waitFor(() => fs.existsSync(controlPath) && output.includes('started'));
    assert.equal(fs.existsSync(`${wrapperLog}.1`), true);
    const duplicate = spawn(process.execPath, [host, 'run', root], options);
    const [duplicateCode] = await once(duplicate, 'exit');
    assert.equal(duplicateCode, 1);
    const childExit = once(child, 'exit');
    const stop = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
      '-File', path.resolve(__dirname, '../../scripts/deployment/service-stop-process.ps1'), '-Root', root], options);
    const [stopCode] = await once(stop, 'exit');
    assert.equal(stopCode, 0);
    const [code] = await childExit;
    assert.equal(code, 0);
    assert.match(output, /backend graceful/);
    assert.match(output, /\[REDACTED\]/);
    assert.doesNotMatch(output, /synthetic-sensitive-value/);
    assert.equal(fs.existsSync(controlPath), false);
  } finally {
    if (child.exitCode === null) {
      child.kill();
      await once(child, 'exit');
    }
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  }
});
