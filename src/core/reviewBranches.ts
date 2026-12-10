import { Chess } from 'chess.js';
import { XiangqiBoard } from './chess/board';
import { parseUciMove } from './chess/fen';

export type ReviewGame = 'xiangqi' | 'westernChess';
export type ReviewSource = { game: ReviewGame; fen: string; ply: number; following: readonly string[] };
export type ReviewLine = { id: string; source: ReviewSource; moves: string[]; name: string; updatedAt:number };
export type ReviewStep = { fen:string; move?:string; notation?:string };
export const reviewKey = 'cel.review.branches.v1';
export const maxReviewMoves = 512;
const maxBranches = 100;

export function buildReviewLine(game: ReviewGame, fen:string, moves:readonly string[]):ReviewStep[] {
  if (moves.length>maxReviewMoves) throw Error('分支超过步数限制。');
  if(game==='westernChess') {
    const board=new Chess(fen);
    return [{fen:board.fen()},...moves.map(move=>{
      if(!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move))throw Error('国际象棋走法无效。');
      const m=board.move({from:move.slice(0,2),to:move.slice(2,4),promotion:move[4]});
      return {fen:board.fen(),move:m.lan,notation:m.san};
    })];
  }
  const board=new XiangqiBoard(fen);
  return [{fen:board.getFen()},...moves.map(move=>{
    if(!/^[a-i][0-9][a-i][0-9]$/.test(move))throw Error('中国象棋走法无效。');
    const {from,to}=parseUciMove(move),m=board.makeMove(from,to);
    if(!m)throw Error('中国象棋走法不合法。');
    return {fen:board.getFen(),move:m.uci,notation:m.notation??m.uci};
  })];
}
export function cloneReviewSource(source:ReviewSource):ReviewSource {
  return {game:source.game,fen:source.fen,ply:source.ply,following:[...source.following].slice(0,maxReviewMoves)};
}
function isObject(x:unknown):x is Record<string,unknown>{return x!==null&&typeof x==='object'&&!Array.isArray(x);}
function movesAreStrings(x:unknown):x is string[]{return Array.isArray(x)&&x.length<=maxReviewMoves&&x.every(m=>typeof m==='string'&&m.length<=5);}
function parseLine(x:unknown):ReviewLine|null{
  if(!isObject(x)||!isObject(x.source))return null;
  const {id,name,moves,source,updatedAt}=x;
  if(typeof id!=='string'||!id||id.length>80||typeof name!=='string'||name.length>80||!movesAreStrings(moves)||!moves.length||
    (source.game!=='xiangqi'&&source.game!=='westernChess')||typeof source.fen!=='string'||source.fen.length>256||
    typeof source.ply!=='number'||!Number.isSafeInteger(source.ply)||source.ply<0||!movesAreStrings(source.following)||
    typeof updatedAt!=='number'||!Number.isFinite(updatedAt))return null;
  return {id,name,moves,updatedAt,source:{game:source.game,fen:source.fen,ply:source.ply,following:source.following}};
}
type StorageReader=Pick<Storage,'getItem'>;
type StorageWriter=Pick<Storage,'getItem'|'setItem'>;
function read(storage:StorageReader):unknown[]{
  const raw=storage.getItem(reviewKey);if(raw===null)return [];
  const rows:unknown=JSON.parse(raw);
  if(!Array.isArray(rows)) throw Error('本地分支格式无法读取。');
  return rows;
}
export function readReviewLines(storage:StorageReader):ReviewLine[]{
  return read(storage).map(parseLine).filter((row):row is ReviewLine=>row!==null).sort((a,b)=>b.updatedAt-a.updatedAt);
}
export function saveReviewLine(storage:StorageWriter,line:ReviewLine):ReviewLine[]{
  if(!parseLine(line))throw Error('分支没有可保存的走法。');
  buildReviewLine(line.source.game,line.source.fen,line.moves);
  const previous=read(storage),exists=previous.some(row=>parseLine(row)?.id===line.id);
  if(!exists&&previous.length>=maxBranches)throw Error('已保存 100 条分支，仍可续走并保存已有分支。');
  // Keep unreadable records so they can still be recovered later.
  const next=[line,...previous.filter(row=>parseLine(row)?.id!==line.id)];
  storage.setItem(reviewKey,JSON.stringify(next));
  return next.map(parseLine).filter((row):row is ReviewLine=>row!==null).sort((a,b)=>b.updatedAt-a.updatedAt);
}
