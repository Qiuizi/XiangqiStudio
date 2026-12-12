import { pikafishFixture } from './pikafish-fixture';
import { describe, it, expect } from 'vitest';
import { spawn } from 'child_process';
import * as fs from 'fs';

describe.skipIf(!pikafishFixture)('Pikafish — official UCI options and search control', () => {
  const engineDir = pikafishFixture?.workdir ?? '';
  const engineExe = pikafishFixture?.executable ?? '';

  it('1. 验证真实引擎公布 CEL 所需的 UCI 选项', async () => {
    expect(fs.existsSync(engineExe)).toBe(true);

    const proc = spawn(engineExe, [], {
      cwd: engineDir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let output = '';
    proc.stdout.on('data', chunk => { output += chunk.toString(); });

    proc.stdin.write('uci\n');

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('UCI timeout')), 5000);
      const interval = setInterval(() => {
        if (output.includes('uciok')) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve();
        }
      }, 30);
    });

    proc.stdin.write('quit\n');

    // Verify key supported options
    expect(output).toContain('option name Threads type spin');
    expect(output).toContain('option name Hash type spin');
    expect(output).toMatch(/^id name Pikafish\b/m);
    expect(output).toMatch(/^option name MultiPV type spin default \d+ min \d+ max \d+/m);
    expect(output).toMatch(/^option name EvalFile type string/m);
    // Current full-strength builds don't expose Elo/Skill/Repetition Rule.
    // The application only writes optional options when the engine advertises them.
    if (output.includes('option name UCI_ShowWDL')) {
      expect(output).toMatch(/^option name UCI_ShowWDL type check default (false|true)/m);
    }
  });

  it('2. 验证下发 Threads, Hash, MultiPV 3 后多候选分支实时输出', async () => {
    const proc = spawn(engineExe, [], {
      cwd: engineDir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let output = '';
    proc.stdout.on('data', chunk => { output += chunk.toString(); });

    const sendAndWait = (cmd: string, expectStr: string): Promise<void> => {
      proc.stdin.write(`${cmd}\n`);
      return new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timeout waiting for ${expectStr}`)), 8000);
        const interval = setInterval(() => {
          if (output.includes(expectStr)) {
            clearTimeout(timeout);
            clearInterval(interval);
            output = '';
            resolve();
          }
        }, 20);
      });
    };

    await sendAndWait('uci', 'uciok');
    await sendAndWait('setoption name EvalFile value pikafish.nnue', '');
    await sendAndWait('setoption name Threads value 2', '');
    await sendAndWait('setoption name Hash value 32', '');
    await sendAndWait('setoption name MultiPV value 3', '');
    await sendAndWait('isready', 'readyok');

    // Start a search on initial position with MultiPV 3
    proc.stdin.write('position startpos\n');
    proc.stdin.write('go depth 8\n');

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Search timeout')), 8000);
      const interval = setInterval(() => {
        if (output.includes('bestmove')) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve();
        }
      }, 20);
    });

    proc.stdin.write('quit\n');

    // Verify multipv 1, multipv 2, multipv 3 are all produced in output!
    expect(output).toContain('multipv 1');
    expect(output).toContain('multipv 2');
    expect(output).toContain('multipv 3');
    expect(output).toContain('bestmove');
  });

  it('3. 验证固定节点搜索 (go nodes) 与 无限分析 (go infinite + stop)', async () => {
    const proc = spawn(engineExe, [], {
      cwd: engineDir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let output = '';
    proc.stdout.on('data', chunk => { output += chunk.toString(); });

    const sendAndWait = (cmd: string, expectStr: string): Promise<void> => {
      proc.stdin.write(`${cmd}\n`);
      return new Promise<void>((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error(`Timeout waiting for ${expectStr}`)), 8000);
        const interval = setInterval(() => {
          if (output.includes(expectStr)) {
            clearTimeout(timeout);
            clearInterval(interval);
            output = '';
            resolve();
          }
        }, 20);
      });
    };

    await sendAndWait('uci', 'uciok');
    await sendAndWait('isready', 'readyok');

    // Test A: go nodes 5000
    proc.stdin.write('position startpos\n');
    proc.stdin.write('go nodes 5000\n');
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('go nodes timeout')), 5000);
      const interval = setInterval(() => {
        if (output.includes('bestmove')) {
          clearTimeout(timeout);
          clearInterval(interval);
          output = '';
          resolve();
        }
      }, 20);
    });

    // Test B: go infinite + stop
    proc.stdin.write('position startpos\n');
    proc.stdin.write('go infinite\n');
    // Wait for at least one info line
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('go infinite timeout')), 5000);
      const interval = setInterval(() => {
        if (output.includes('info depth')) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve();
        }
      }, 20);
    });

    // Stop infinite search
    proc.stdin.write('stop\n');
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('stop timeout')), 5000);
      const interval = setInterval(() => {
        if (output.includes('bestmove')) {
          clearTimeout(timeout);
          clearInterval(interval);
          resolve();
        }
      }, 20);
    });

    proc.stdin.write('quit\n');
  });
});
