import { describe, expect, it } from 'vitest';
import { newGo, playGo } from '../src/core/go';
import { gomokuShapeMargin, blackWinratePercent, stoneBoardMargin } from '../src/core/stoneTrend';

describe('stone trend metrics',()=>{
  it('uses the analyzed position’s own side-to-move perspective for measured winrates',()=>{
    expect(blackWinratePercent(.72,'black')).toBeCloseTo(72);
    expect(blackWinratePercent(.72,'white')).toBeCloseTo(28);
    expect(blackWinratePercent(0,'white')).toBe(100);
    expect(blackWinratePercent(1,'white')).toBe(0);
    expect(blackWinratePercent(undefined,'black')).toBeNull();
    expect(blackWinratePercent(.7,undefined)).toBeNull();
    expect(blackWinratePercent(1.7,'black')).toBeNull();
  });
  it('scores only unblocked five-point segments; the measure is black/white symmetric',()=>{
    const fourEmptyRows=Array.from({length:4},()=>Array<number>(5).fill(0));
    expect(gomokuShapeMargin([[1,1,1,0,0],...fourEmptyRows])).toBe(3);
    expect(gomokuShapeMargin([[1,1,1,0,2],...fourEmptyRows])).toBe(0);
    const grid=Array.from({length:7},()=>Array<number>(7).fill(0));
    grid[4][1]=grid[4][2]=grid[4][3]=1;
    grid[3][2]=2;
    expect(gomokuShapeMargin(grid)).toBeGreaterThan(0);
    expect(gomokuShapeMargin(grid.map(row=>row.map(n=>n===1?2:n===2?1:0)))).toBe(-gomokuShapeMargin(grid));
  });
  it('uses actual captures, not projected Go score or komi',()=>{
    let game=newGo();
    for(const [x,y] of [[0,1],[0,0],[2,0],[1,0],[1,1]])game=playGo(game,x,y)!;
    expect(stoneBoardMargin({kind:'go',game})).toBe(2);
    expect(stoneBoardMargin({kind:'go',game:newGo()})).toBe(0);
  });
});
