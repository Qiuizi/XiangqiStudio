import { Chess, type Color } from 'chess.js';
import { applyUci } from './game';

export const STOCKFISH_WEB_DIR = 'engines/stockfish-19-lite-single/';
export const STOCKFISH_WEB_FILES = {
  loader: `${STOCKFISH_WEB_DIR}stockfish-19-lite-single.js`,
  notices: `${STOCKFISH_WEB_DIR}SOURCE.txt`,
};
const UCI_MOVE = /^[a-h][1-8][a-h][1-8][qrbn]?$/;

export interface AnalysisLine {
  depth: number;
  rank: number;
  score: { kind: 'cp' | 'mate'; value: number };
  moves: string[];
  wdl?: readonly [number, number, number];
}
export interface StockfishResult {
  bestMove: string | null;
  lines: AnalysisLine[];
}
interface SearchOptions {
  startFen?: string;
  moves: readonly string[];
  ms: number;
  skill?: number;
  variationCount?: number;
  signal?: AbortSignal;
}

export function parseUciAnalysis(line: string): AnalysisLine | null {
  if (!line.startsWith('info depth ')) return null;
  const depth = /\bdepth (\d+)\b/.exec(line);
  const rank = /\bmultipv (\d+)\b/.exec(line);
  const score = /\bscore (cp|mate) (-?\d+)\b/.exec(line);
  const wdl = /\bwdl (\d+) (\d+) (\d+)\b/.exec(line);
  const pvIndex = line.indexOf(' pv ');
  if (!depth || !score || pvIndex === -1 || /\b(?:lowerbound|upperbound)\b/.test(line)) return null;
  const moves = line.slice(pvIndex + 4).trim().split(/\s+/);
  if (!moves.length || moves.some(move => !UCI_MOVE.test(move))) return null;
  return {
    depth: Number(depth[1]), rank: rank ? Number(rank[1]) : 1,
    score: { kind: score[1] === 'mate' ? 'mate' : 'cp', value: Number(score[2]) },
    moves,
    ...(wdl ? { wdl: [Number(wdl[1]), Number(wdl[2]), Number(wdl[3])] as const } : {}),
  };
}

export function formatAnalysisScore(score: AnalysisLine['score'], sideToMove: Color): string {
  const value = sideToMove === 'w' ? score.value : -score.value;
  if (score.kind === 'mate') return `${value < 0 ? '黑方' : '白方'} ${Math.abs(value)} 步将杀`;
  return `${value > 0 ? '+' : ''}${(value / 100).toFixed(2)}`;
}

export function analysisSan(fen: string, moves: readonly string[], limit = 8): string[] {
  const chess = new Chess(fen);
  const notation: string[] = [];
  for (const move of moves.slice(0, limit)) {
    try { notation.push(applyUci(chess, move).san); }
    catch { break; }
  }
  return notation;
}

function cancelError() { return new DOMException('Cancelled', 'AbortError'); }

export function searchStockfish(options: SearchOptions): Promise<StockfishResult> {
  if (options.signal?.aborted) return Promise.reject(cancelError());
  if (options.moves.some(move => !UCI_MOVE.test(move))) return Promise.reject(new Error('棋谱含有无效的 UCI 走法。'));
  const workerUrl = new URL(`${import.meta.env.BASE_URL}${STOCKFISH_WEB_FILES.loader}`, window.location.href);
  return new Promise((resolve, reject) => {
    let worker: Worker;
    try { worker = new Worker(workerUrl, { name: 'Stockfish 19 Lite' }); }
    catch { reject(new Error('此浏览器不能启动 Stockfish，请升级浏览器或切换桌面端。')); return; }
    const time = Math.round(Math.min(5000, Math.max(150, options.ms)));
    const multiPv = Math.round(Math.min(4, Math.max(1, options.variationCount ?? 1)));
    let phase: 'uci' | 'ready' | 'search' | 'end' = 'uci';
    let timeout: number;
    const byDepth = new Map<number, Map<number, AnalysisLine>>();
    const abort = () => finish(cancelError());
    function finish(error: unknown, result?: StockfishResult) {
      if (phase === 'end') return;
      phase = 'end';
      window.clearTimeout(timeout);
      options.signal?.removeEventListener('abort', abort);
      worker.terminate();
      if (result) resolve(result);
      else reject(error);
    }
    function armTimeout(ms: number, reason: string) {
      window.clearTimeout(timeout);
      timeout = window.setTimeout(() => finish(new Error(reason)), ms);
    }
    worker.onerror = (event) => {
      event.preventDefault();
      finish(new Error('Stockfish 无法加载。请检查首次加载所需的网络，或升级浏览器。'));
    };
    worker.onmessageerror = () => finish(new Error('Stockfish 返回了无法识别的数据。'));
    worker.onmessage = ({data}: MessageEvent) => {
      if (typeof data !== 'string') return;
      for (const raw of data.split(/\r?\n/)) {
        const line = raw.trim();
        if (phase === 'uci' && line === 'uciok') {
          phase = 'ready';
          worker.postMessage('setoption name Hash value 16');
          worker.postMessage('setoption name UCI_ShowWDL value true');
          worker.postMessage(`setoption name MultiPV value ${multiPv}`);
          if (options.skill !== undefined) {
            worker.postMessage(`setoption name Skill Level value ${Math.round(Math.min(20, Math.max(0, options.skill)))}`);
          }
          worker.postMessage('isready');
        } else if (phase === 'ready' && line === 'readyok') {
          phase = 'search';
          armTimeout(time + 10000, 'Stockfish 本次搜索超时，请重试。');
          const start = options.startFen ? 'fen ' + options.startFen : 'startpos';
          worker.postMessage('position '+start+(options.moves.length ? ' moves '+options.moves.join(' ') : ''));
          worker.postMessage(`go movetime ${time}`);
        } else if (phase === 'search' && line.startsWith('bestmove ')) {
          const text = line.split(/\s+/)[1];
          const bestMove = UCI_MOVE.test(text) ? text : null;
          const batches = [...byDepth.entries()].sort(([a],[b])=>b-a);
          const complete = batches.find(([, values]) => values.size >= multiPv);
          const chosen = complete?.[1] ?? batches[0]?.[1];
          const lines = chosen ? [...chosen.values()].sort((a,b)=>a.rank-b.rank) : [];
          finish(null, { bestMove, lines });
        } else if (phase === 'search') {
          const info = parseUciAnalysis(line);
          if (!info || info.rank > multiPv) continue;
          const lines = byDepth.get(info.depth) ?? new Map<number, AnalysisLine>();
          lines.set(info.rank, info);
          byDepth.set(info.depth, lines);
        }
      }
    };
    armTimeout(30000, 'Stockfish 初始化超时。请检查网络后重试。');
    options.signal?.addEventListener('abort', abort, { once: true });
    worker.postMessage('uci');
  });
}
