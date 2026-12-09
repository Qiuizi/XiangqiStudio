const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { realpathSync, statSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const { createInterface } = require('node:readline');

// Works with the official Windows x86-64 or Linux release and its adjacent exact-version NNUE.
async function run() {
  assert(process.env.PIKAFISH_EXE, 'Set PIKAFISH_EXE to an official Pikafish executable');
  const exe = realpathSync(process.env.PIKAFISH_EXE);
  const cwd = dirname(exe);
  assert(statSync(resolve(cwd, 'pikafish.nnue')).size > 0, 'Use the model from the same official release');
  const processHandle = spawn(exe, [], { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  let stderr = '';
  processHandle.stderr.on('data', data => { stderr += data; });
  const out = createInterface({ input: processHandle.stdout });
  const logs = [];
  let pending;
  function command(commands, response, timeoutMs = 18000) {
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { pending = null; reject(new Error(`Timed out waiting for ${response}: ${stderr}`)); }, timeoutMs);
      pending = { response, done(line) { clearTimeout(t); pending = null; resolve(line); }, error(err) { clearTimeout(t); pending = null; reject(err); } };
      processHandle.stdin.write(commands.join('\n') + '\n', err => { if (err) pending?.error(err); });
    });
  }
  out.on('line', line => {
    logs.push(line);
    if (line.startsWith(pending?.response ?? '\0')) pending.done(line);
  });
  processHandle.on('error', err => pending?.error(err));
  processHandle.on('exit', (code, signal) => pending?.error(new Error(`Engine exited (${code ?? signal}): ${stderr}`)));
  try {
    await command(['uci'], 'uciok');
    const name = logs.find(line => line.startsWith('id name '));
    assert.match(name ?? '', /Pikafish 2026-09-06/i);
    assert(logs.some(line => line.startsWith('option name EvalFile ')));
    await command(['setoption name EvalFile value pikafish.nnue', 'setoption name Threads value 2', 'setoption name Hash value 128', 'setoption name MultiPV value 3', 'isready'], 'readyok');
    const probe = await command(['position startpos', 'go depth 1'], 'bestmove ');
    assert.match(probe, /^bestmove [a-i][0-9][a-i][0-9](?:\s|$)/);
    const start = logs.length;
    const best = await command(['position startpos', 'go depth 12'], 'bestmove ');
    assert.match(best, /^bestmove [a-i][0-9][a-i][0-9](?:\s|$)/);
    const finalLines = logs.slice(start).filter(line => line.startsWith('info depth 12 '));
    for (const k of [1, 2, 3]) {
      assert(finalLines.some(line => new RegExp(`multipv ${k} `).test(line) && /nodes [1-9]/.test(line) && /pv [a-i][0-9][a-i][0-9]/.test(line)), `missing real search line ${k}`);
    }
    console.log(`${name} · matching NNUE loaded · depth 12, 3 real MultiPV · ${best}`);
  } finally {
    out.close();
    processHandle.kill();
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
