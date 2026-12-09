// Run from a checkout with pnpm install: node tools/bench-game-over.cjs 7e9325d
const { execFileSync } = require('node:child_process');
const { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { performance } = require('node:perf_hooks');
const assert = require('node:assert/strict');
const ts = require('typescript');

const baseline = process.argv[2] || '7e9325d';
if (!/^[a-zA-Z0-9_./-]+$/.test(baseline) || baseline.startsWith('-')) {
  throw new Error('Pass a commit ID or ref');
}
const dir = join(__dirname, '..', 'src', 'core', 'chess');
const temp = mkdtempSync(join(tmpdir(), 'xiangqi-baseline-'));
require.extensions['.ts'] = (module, filename) => {
  const text = readFileSync(filename, 'utf8');
  module._compile(ts.transpileModule(text, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
};
try {
  for (const name of readdirSync(dir).filter(name => name.endsWith('.ts') && name !== 'boardGeometry.ts')) {
    writeFileSync(join(temp, name), execFileSync('git', ['show', `${baseline}:src/core/chess/${name}`]));
  }
  const { XiangqiBoard: Before } = require(join(temp, 'board.ts'));
  const { XiangqiBoard: After } = require(join(dir, 'board.ts'));
  const { getAllLegalMoves } = require(join(dir, 'rules.ts'));
  const seed = new After();
  const oldBoards = [], newBoards = [];
  for (let i = 0; i < 160; i++) {
    const fen = seed.getFen();
    oldBoards.push(new Before(fen));
    newBoards.push(new After(fen));
    assert.deepEqual(oldBoards[i].isGameOver(), newBoards[i].isGameOver());
    const moves = getAllLegalMoves(seed.grid, seed.activeColor);
    if (!moves.length) seed.reset();
    else {
      const m = moves[((i * 571 + 329) >>> 0) % moves.length];
      seed.makeMove(m.from, m.to);
    }
  }
  function sample(boards, loops) {
    let ended = 0;
    const start = performance.now();
    for (let i = 0; i < loops; i++) for (const board of boards) ended += Number(board.isGameOver().isOver);
    return { ms: performance.now() - start, ended };
  }
  for (let i = 0; i < 3; i++) { sample(oldBoards, 4); sample(newBoards, 4); }
  const oldTimes = [], newTimes = [];
  for (let i = 0; i < 7; i++) {
    let before, after;
    if (i % 2) { after = sample(newBoards, 35); before = sample(oldBoards, 35); }
    else { before = sample(oldBoards, 35); after = sample(newBoards, 35); }
    assert.equal(before.ended, after.ended);
    oldTimes.push(before.ms); newTimes.push(after.ms);
  }
  const median = values => values.sort((a, b) => a - b)[3];
  const beforeMs = median(oldTimes), afterMs = median(newTimes);
  console.log(JSON.stringify({ perSample: 5600, beforeMs, afterMs, speedup: beforeMs / afterMs }, null, 2));
} finally {
  rmSync(temp, { recursive: true, force: true });
}
