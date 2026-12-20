'use strict';

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');

if (process.argv[2] !== 'run' || !process.argv[3]) {
  console.error('Invalid service host invocation.');
  process.exit(1);
}
const root = path.resolve(process.argv[3]);
const pipeName = `HeadendStudio-${crypto.createHash('sha256').update(root.toLowerCase()).digest('hex')}`;
const controlPath = path.join(root, 'config', 'service', 'service-control.json');
const wrapperLog = path.join(root, 'logs', 'HeadendStudio.wrapper.log');
const token = crypto.randomBytes(32).toString('hex');
const sensitive = Object.entries(process.env)
  .filter(([name]) => /SECRET|PASSWORD|PASSPHRASE|PRIVATE_KEY|TOKEN|CREDENTIAL|AUTH/i.test(name))
  .flatMap(([, value]) => {
    const raw = value || '';
    return [raw, ...raw.replace(/\\n/g, '\n').split(/[\r\n]+/)];
  })
  .filter((value) => value.length >= 4)
  .sort((a, b) => b.length - a.length);

function sanitize(line) {
  for (const value of sensitive) line = line.split(value).join('[REDACTED]');
  return line
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+\/=-]+/gi, '$1 [REDACTED]')
    .replace(/((?:password|passphrase|token|secret|authorization|private[_-]?key)\s*["']?\s*[:=]\s*["']?)[^\s,"'}]+/gi, '$1[REDACTED]');
}

function forward(stream, output) {
  let pending = '';
  let oversized = false;
  let inPrivateKey = false;
  function writeLine(line) {
    if (/-----BEGIN [^-]*PRIVATE KEY-----/.test(line)) inPrivateKey = true;
    if (inPrivateKey) {
      if (/-----END [^-]*PRIVATE KEY-----/.test(line)) inPrivateKey = false;
      output.write('[REDACTED PRIVATE KEY]\n');
    } else {
      output.write(sanitize(line));
    }
  }
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    for (const part of chunk.split(/(?<=\n)/)) {
      if (!oversized) {
        pending += part;
        if (pending.length > 32768) {
          pending = '';
          oversized = true;
        }
      }
      if (part.endsWith('\n')) {
        if (oversized) output.write('[Oversized log line omitted]\n');
        else writeLine(pending);
        pending = '';
        oversized = false;
      }
    }
  });
  stream.on('end', () => {
    if (oversized) output.write('[Oversized log line omitted]\n');
    else if (pending) writeLine(pending + '\n');
  });
}

let stopping = false;
let child;
let timeout;
const server = net.createServer((socket) => {
  let input = '';
  socket.setTimeout(5000, () => socket.destroy());
  socket.on('error', () => socket.destroy());
  socket.on('data', (data) => {
    input += data.toString('utf8');
    if (input.length > 128) return socket.destroy();
    if (!input.includes('\n')) return;
    socket.end();
    if (input.trim() !== token || stopping || !child) return;
    stopping = true;
    console.log('Service shutdown requested.');
    child.send('headend-shutdown');
    timeout = setTimeout(() => {
      console.error('Graceful shutdown timed out.');
      child.kill();
    }, 30000);
  });
});
function rotateWrapperLog() {
  try {
    if (fs.statSync(wrapperLog).size < 10 * 1024 * 1024) return;
    for (let i = 4; i >= 1; i--) {
      const source = `${wrapperLog}.${i}`;
      if (fs.existsSync(source)) fs.renameSync(source, `${wrapperLog}.${i + 1}`);
    }
    fs.renameSync(wrapperLog, `${wrapperLog}.1`);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Wrapper log rotation failed; it will be retried.');
  }
}
const rotationTimer = setInterval(rotateWrapperLog, 30000);
rotationTimer.unref();
rotateWrapperLog();
server.on('error', () => {
  console.error('Service control channel failed.');
  if (child) child.kill();
  process.exitCode = 1;
});
server.listen(`\\\\.\\pipe\\${pipeName}`, () => {
  fs.writeFileSync(controlPath, JSON.stringify({ pipe: pipeName, token }), { mode: 0o600 });
  child = spawn(process.execPath, ['--require', path.join(__dirname, 'service-preload.cjs'), path.join(root, 'app', 'server.js')], {
    cwd: path.join(root, 'app'),
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    windowsHide: true,
  });
  forward(child.stdout, process.stdout);
  forward(child.stderr, process.stderr);
  child.on('error', () => {
    console.error('Service backend could not start.');
    process.exitCode = 1;
    server.close();
  });
  child.on('exit', (code) => {
    if (timeout) clearTimeout(timeout);
    if (!stopping || code !== 0) {
      console.error('Service backend exited unexpectedly or shutdown failed.');
      process.exitCode = 1;
    } else {
      console.log('Service backend stopped.');
    }
    server.close();
    try { fs.unlinkSync(controlPath); } catch (error) {
      if (error.code !== 'ENOENT') console.error('Service control record cleanup failed.');
    }
  });
});
