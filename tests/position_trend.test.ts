import { describe, expect, it } from 'vitest';
import { chartPosition, trendStrokes, xiangqiTrendScore } from '../src/core/positionTrend';
import { INITIAL_FEN } from '../src/core/chess/fen';

describe('position trend',()=>{
  it('normalizes both sides to the same fixed perspective',()=>{
    expect(xiangqiTrendScore(INITIAL_FEN,150,null,14,'engine')).toMatchObject({value:1.5,label:'红优 +1.50'});
    expect(xiangqiTrendScore(INITIAL_FEN.replace(' w ',' b '),150,null,14,'engine')).toMatchObject({value:-1.5,label:'黑优 +1.50'});
    expect(xiangqiTrendScore(INITIAL_FEN.replace(' w ',' b '),null,-3,14,'engine')?.label).toBe('红方有杀 · 3 步');
    expect(xiangqiTrendScore(INITIAL_FEN,null,null,14,'engine')).toBeNull();
  });
  it('does not fabricate points for positions the engine did not evaluate',()=>{
    expect(trendStrokes([{step:0,x:3,y:50},{step:2,x:20,y:40},{step:3,x:27,y:35}]))
      .toEqual({solid:'M20,40L27,35',gaps:'M3,50L20,40'});
  });
  it('keeps very large and very small values within plot margins',()=>{
    expect(chartPosition(0,1e9,8,-6,6)).toEqual({x:3,y:7});
    expect(chartPosition(8,-1e9,8,-6,6)).toEqual({x:97,y:93});
    expect(chartPosition(4,50,8,0,100)).toEqual({x:50,y:50});
  });
});
