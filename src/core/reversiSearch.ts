import { applyReversiMove, countReversi, reversiMoves, reversiOther, type ReversiBoard, type ReversiColor } from './reversi';

export type ReversiCandidate = {readonly move: number; readonly score: number};
export type ReversiSearchResult = {move: number | null; score: number | null; candidates?: readonly ReversiCandidate[]};
export type ReversiSearchRequest = {board: ReversiBoard; turn: ReversiColor; timeMs: number; candidateCount?: number};

const weights = [
  24,-7,4,2,2,4,-7,24,
  -7,-12,-1,-1,-1,-1,-12,-7,
  4,-1,2,1,1,2,-1,4,
  2,-1,1,0,0,1,-1,2,
  2,-1,1,0,0,1,-1,2,
  4,-1,2,1,1,2,-1,4,
  -7,-12,-1,-1,-1,-1,-12,-7,
  24,-7,4,2,2,4,-7,24,
];
const corner = [0,7,56,63];

function positionScore(board: ReversiBoard, blackMoves: number, whiteMoves: number) {
  const { difference, empty } = countReversi(board);
  let square = 0, corners = 0;
  for (let i=0; i<64; i++) square += weights[i] * (board[i] === 'black' ? 1 : board[i] === 'white' ? -1 : 0);
  for (const i of corner) corners += board[i] === 'black' ? 1 : board[i] === 'white' ? -1 : 0;
  const late = Math.max(0, (20 - empty) / 20);
  return Math.max(-63, Math.min(63, square * .28 + (blackMoves - whiteMoves) * 1.9 + corners * 6 + difference * late * .65));
}

export function searchReversi({board,turn,timeMs,candidateCount=1}: ReversiSearchRequest): ReversiSearchResult {
  const moves = reversiMoves(board, turn);
  if (!moves.length) return {move:null,score:null,candidates:[]};
  const count = Math.max(1, Math.min(3, Math.floor(candidateCount) || 1));
  const perspective = turn === 'black' ? 1 : -1;
  const end = performance.now() + Math.max(30,Math.min(1800,timeMs));
  const interrupted = Symbol();
  let nodes = 0;
  function search(position: ReversiBoard, side: ReversiColor, depth: number, alpha: number, beta: number): number {
    if ((++nodes & 31) === 0 && performance.now() >= end) throw interrupted;
    const other = reversiOther(side);
    const legal = reversiMoves(position, side);
    if (!legal.length) {
      if (reversiMoves(position, other).length) return -search(position, other, depth, -beta, -alpha);
      return countReversi(position).difference * (side === 'black' ? 1 : -1);
    }
    if (depth === 0) {
      const opponents = reversiMoves(position,other).length;
      return side === 'black' ? positionScore(position, legal.length, opponents) : -positionScore(position, opponents, legal.length);
    }
    legal.sort((a,b)=>weights[b.index]-weights[a.index]);
    let best = -Infinity;
    for (const move of legal) {
      best = Math.max(best, -search(applyReversiMove(position, move),other,depth-1,-beta,-alpha));
      alpha = Math.max(alpha,best);
      if (alpha >= beta) break;
    }
    return best;
  }
  let result: ReversiSearchResult = {move:moves[0].index,score:null};
  const maxDepth = Math.min(10,countReversi(board).empty);
  for (let depth=1; depth<=maxDepth; depth++) {
    let best = -Infinity, move = moves[0].index;
    const ranked: ReversiCandidate[] = [];
    const previous = result.move;
    moves.sort((a,b)=> a.index===previous ? -1 : b.index===previous ? 1 : weights[b.index]-weights[a.index]);
    try {
      for (const m of moves) {
        if (depth > 1 && performance.now() >= end) throw interrupted;
        // Cutoff bounds suffice for picking one move, but not for ranking alternatives.
        const value = -search(applyReversiMove(board,m),reversiOther(turn),depth-1,-Infinity,count===1?-best:Infinity);
        if (count>1) ranked.push({move:m.index,score:value*perspective});
        if (value > best) {best=value;move=m.index;}
      }
    } catch (error) {
      if (error !== interrupted) throw error;
      break;
    }
    const score = best * perspective;
    const candidates = count===1 ? [{move,score}] :
      ranked.sort((a,b)=>(b.score-a.score)*perspective).slice(0,count);
    // Only return completed iterations: candidates were compared at the same depth.
    result = {move,score,candidates};
  }
  return result;
}
