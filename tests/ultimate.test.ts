import {expect,it,describe} from 'vitest';
import {available,decodeRecord,globalStep,historyFrom,initial,legal,movesOf,play,recordVersion,scoresOf,undoStep} from '../src/core/ultimate/rules';
import {browserSearch} from '../src/core/ultimate/browser';
import cases from './ultimate-fixtures.json';

describe('Ultimate · first claim / full-only routing',()=>{
  it('routes by the cell, never by the last board, with immutable snapshots',()=>{
    const before=initial(),p=play(before,28)!;
    expect(available(before)).toHaveLength(81);
    expect(p.forced).toBe(1);
    expect(available(p)).toEqual([9,10,11,12,13,14,15,16,17]);
    expect(play(p,30)).toBeNull();
    expect(play(p,28)).toBeNull();
    expect(before.cells[28]).toBeNull();
    for(const m of [-1,NaN,Infinity,81,1.2])expect(legal(before,m)).toBe(false);
  });
  it('keeps claimed boards open and fixes ownership even on a second three in a row',()=>{
    const h=historyFrom(cases.replayed);
    expect(h[9].forced).toBe(3);
    expect(h[9].owners[3]).toBe('X');
    expect(h[10].owners[3]).toBe('X');
    const d=historyFrom(cases.doubled).at(-1)!;
    expect(d.owners[5]).toBe('O');
    expect([d.cells[45],d.cells[48],d.cells[51]]).toEqual(['X','X','X']);
    expect(d.forced).toBe(3);
  });
  it('releases only when full; validates terminal order on the last move',()=>{
    const h=historyFrom(cases.free).at(-1)!;
    expect(h.forced).toBeNull();expect(available(h)).toHaveLength(42);
    for(const k of ['X','O','draw'] as const){
      const p=historyFrom(cases[k]).at(-1)!;
      expect(p.result).toBe(k);
      expect(available(p)).toEqual([]);
      expect(play(p,1)).toBeNull();
      expect(()=>historyFrom([...cases[k],1])).toThrow();
    }
  });
  it('finds immediate macro wins and distinct playable candidates in browser mode',()=>{
    for(const k of ['X','O'] as const){
      const p=historyFrom(cases[k].slice(0,-1)).at(-1)!;
      const res=browserSearch(p,200,4,2);
      expect(play(p,res.candidates[0].square)?.result).toBe(k);
    }
    const p=historyFrom(cases.replayed).at(-1)!;
    const r=browserSearch(p,50,4,2);
    expect(new Set(r.candidates.map(c=>c.square)).size).toBe(4);
    expect(r.candidates.every(c=>legal(p,c.square))).toBe(true);
    expect(r.depth).toBeGreaterThan(0);
  });
  it('never rewinds into a computer turn',()=>{
    const h=historyFrom([40,36,2]);
    expect(undoStep(h,'computer','X')).toBe(2);
    expect(undoStep(h,'computer','O')).toBe(1);
    expect(undoStep(h.slice(0,2),'computer','O')).toBe(1);
    expect(undoStep(h,'local','O')).toBe(2);
  });
  it('reconstructs claims from serialized moves, ignoring forged metadata',()=>{
    const fixture={format:recordVersion,moves:cases.replayed,owners:Array(9).fill('O')};
    const restored=decodeRecord(JSON.stringify(fixture));
    expect(movesOf(restored)).toEqual(fixture.moves);
    expect(restored.at(-1)!.owners[3]).toBe('X');
    for(const m of [[1,1],['9'],[41,9],[-3],Array(82).fill(0),null]){
      expect(()=>decodeRecord(JSON.stringify({...fixture,moves:m}))).toThrow();
    }
    expect(()=>decodeRecord('x')).toThrow();
    expect(()=>decodeRecord('{}')).toThrow();
    expect(scoresOf({X:4,O:-3,draw:1.5})).toEqual({X:4,O:0,draw:0});
  });
  it('navigates across mini-board edges in physical order',()=>{
    expect(globalStep(2,1,0)).toBe(9);
    expect(globalStep(8,0,1)).toBe(29);
    expect(globalStep(0,-1,0)).toBe(0);
    expect(globalStep(80,0,1)).toBe(80);
  });
});
