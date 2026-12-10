import { describe,it,expect } from 'vitest';
import { countReversi, createReversi, placeReversi, reversiCoordinate, reversiFlips, reversiMoves, type ReversiCell, type ReversiState } from '../src/core/reversi';
import { searchReversi } from '../src/core/reversiSearch';

describe('Othello rules',()=>{
  it('starts with the official board and four black legal squares',()=>{
    const s=createReversi();
    expect(s.turn).toBe('black');
    expect(s.board[27]).toBe('white');expect(s.board[28]).toBe('black');
    expect(reversiMoves(s.board,s.turn).map(m=>reversiCoordinate(m.index))).toEqual(['D3','C4','F5','E6']);
    expect(placeReversi(s,0)).toBeNull();expect(placeReversi(s,27)).toBeNull();
    expect(placeReversi(s,64)).toBeNull();expect(placeReversi(s,-1)).toBeNull();
    const p=placeReversi(s,19)!;
    expect(p.move?.flips).toEqual([27]);expect(p.turn).toBe('white');
    expect(countReversi(p.board)).toEqual({black:4,white:1,empty:59,difference:3});
    expect(s.board[27]).toBe('white');
  });
  it('flips every bracketed line, never crossing board edges',()=>{
    const board=Array<ReversiCell>(64).fill(null);
    for(const [x,y] of [[-1,-1],[0,-1],[1,-1],[-1,0],[1,0],[-1,1],[0,1],[1,1]]){
      board[(3+y)*8+3+x]='white';
      board[(3+2*y)*8+3+2*x]='black';
    }
    expect(reversiFlips(board,'black',27)).toHaveLength(8);
    const edge=Array<ReversiCell>(64).fill(null);edge[8]='white';edge[9]='black';
    expect(reversiFlips(edge,'black',7)).toEqual([]);
  });
  it('passes automatically, then ends with actual disc counts even when empty squares remain',()=>{
    let s:ReversiState=createReversi();
    const passes:string[]=[];
    let plies=0;
    while(!s.finished&&plies++<64){
      const choice=reversiMoves(s.board,s.turn)[0];
      const next=placeReversi(s,choice.index)!;
      if(next.skipped){
        passes.push(next.skipped);
        expect(next.turn).toBe(s.turn);
        expect(reversiMoves(next.board,next.skipped)).toHaveLength(0);
      }
      s=next;
    }
    expect(passes.length).toBeGreaterThan(0);
    expect(s.finished).toBe(true);
    expect(reversiMoves(s.board,'black')).toHaveLength(0);expect(reversiMoves(s.board,'white')).toHaveLength(0);
    expect(countReversi(s.board).black+countReversi(s.board).white).toBe(plies+4);
    const t=Array<ReversiCell>(64).fill(null);t[0]='black';t[1]='white';
    const end=placeReversi({...createReversi(),board:t},2)!;
    expect(end.finished).toBe(true);
    expect(countReversi(end.board)).toEqual({black:3,white:0,empty:61,difference:3});
  });
  it('search returns a legal choice and a finite non-material evaluation',()=>{
    const s=placeReversi(createReversi(),19)!;
    const r=searchReversi({board:s.board,turn:s.turn,timeMs:50});
    expect(reversiMoves(s.board,s.turn).some(m=>m.index===r.move)).toBe(true);
    expect(Number.isFinite(r.score)).toBe(true);
    expect(r.score).not.toBe(countReversi(s.board).difference);
  });
  it('ranks three distinct, legal browser moves for either side',()=>{
    for(const s of [createReversi(),placeReversi(createReversi(),19)!]){
      const r=searchReversi({board:s.board,turn:s.turn,timeMs:60,candidateCount:3});
      const legal=new Set(reversiMoves(s.board,s.turn).map(m=>m.index));
      const candidates=r.candidates!;
      expect(candidates).toHaveLength(3);
      expect(candidates[0]).toEqual({move:r.move,score:r.score});
      expect(new Set(candidates.map(c=>c.move)).size).toBe(3);
      expect(candidates.every(c=>legal.has(c.move)&&Number.isFinite(c.score))).toBe(true);
      const scores=candidates.map(c=>c.score);
      expect(scores).toEqual([...scores].sort((a,b)=>s.turn==='black'?b-a:a-b));
    }
  });
  it('never pads unavailable alternatives to reach three',()=>{
    const board=Array<ReversiCell>(64).fill(null);board[0]='black';board[1]='white';
    expect(searchReversi({board,turn:'black',timeMs:30,candidateCount:3}).candidates)
      .toEqual([{move:2,score:3}]);
  });
});
