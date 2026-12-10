import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { INITIAL_FEN } from '../src/core/chess/fen';
import { buildReviewLine, cloneReviewSource, saveReviewLine, readReviewLines, reviewKey, type ReviewSource, type ReviewLine } from '../src/core/reviewBranches';
function memory(){
 const data=new Map<string,string>();
 return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>{data.set(k,v);}};
}
describe('review branches',()=>{
 it('forks a Western line from the historical snapshot without altering the real moves',()=>{
  const original=new Chess();original.move('e4');const base=original.fen();
  original.move('e5');const end=original.fen();
  const source:ReviewSource={game:'westernChess',fen:base,ply:1,following:['e7e5']};
  const main=buildReviewLine(source.game,source.fen,source.following);
  const branch=buildReviewLine(source.game,source.fen,['c7c5','g1f3']);
  expect(main[1].fen).toBe(end);expect(branch.slice(1).map(f=>f.notation)).toEqual(['c5','Nf3']);
  expect(original.fen()).toBe(end);expect(original.history()).toEqual(['e4','e5']);
 });
 it('can replay Xiangqi alternatives independently and rejects illegal moves',()=>{
  const main=buildReviewLine('xiangqi',INITIAL_FEN,['b2e2','b7e7']);
  const branch=buildReviewLine('xiangqi',main[1].fen,['h7e7']);
  expect(main[2].fen).not.toBe(branch[1].fen);expect(branch[1].move).toBe('h7e7');
  expect(()=>buildReviewLine('xiangqi',main[1].fen,['a0a9'])).toThrow();
 });
 it('keeps Western special moves in the saved sequence',()=>{
  const castles='r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
  expect(buildReviewLine('westernChess',castles,['e1g1'])[1].notation).toBe('O-O');
  const promotion='4k3/P7/8/8/8/8/8/4K3 w - - 0 1';
  expect(buildReviewLine('westernChess',promotion,['a7a8n'])[1].notation).toMatch('=N');
 });
 it('round trips, updates only the same branch and leaves the original storage alone',()=>{
  const store=memory();
  store.setItem('old-replay','original');
  const source:ReviewSource={game:'westernChess',fen:new Chess().fen(),ply:0,following:['e2e4']};
  const first:ReviewLine={id:'first',name:'Sicilian',moves:['d2d4'],source:cloneReviewSource(source),updatedAt:1};
  saveReviewLine(store,first);
  saveReviewLine(store,{...first,id:'second',name:'English',moves:['c2c4'],updatedAt:2});
  const more={...first,moves:['d2d4','d7d5'],updatedAt:3};
  saveReviewLine(store,more);
  expect(readReviewLines(store)).toEqual([more,{...first,id:'second',name:'English',moves:['c2c4'],updatedAt:2}]);
  expect(store.getItem('old-replay')).toBe('original');
 });
 it('does not overwrite saved content if a write or parse fails',()=>{
  const store=memory();store.setItem(reviewKey,'broken');
  const line:ReviewLine={id:'a',name:'a',moves:['e2e4'],source:{game:'westernChess',fen:new Chess().fen(),following:[],ply:0},updatedAt:1};
  expect(()=>saveReviewLine(store,line)).toThrow();
  expect(store.getItem(reviewKey)).toBe('broken');
  expect(()=>saveReviewLine({...memory(),setItem:()=>{throw Error('quota');}},line)).toThrow('quota');
 });
});

describe('recovery from one damaged saved row',()=>{
 it('retains unreadable rows when adding and updating a separate valid line',()=>{
  const store=memory();
  const damaged={id:'damaged',name:'unsalvaged',source:{game:'westernChess',fen:'old format'},moves:['e2e4']};
  store.setItem(reviewKey,JSON.stringify([damaged]));
  const line:ReviewLine={id:'a',name:'a',moves:['e2e4'],source:{game:'westernChess',fen:new Chess().fen(),following:[],ply:0},updatedAt:1};
  saveReviewLine(store,line);
  saveReviewLine(store,{...line,name:'revised',updatedAt:2});
  expect(readReviewLines(store).map(x=>x.name)).toEqual(['revised']);
  expect(JSON.parse(store.getItem(reviewKey)!)).toContainEqual(damaged);
 });
});
