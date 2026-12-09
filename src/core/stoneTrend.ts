import type { StoneSession } from './stoneBot.worker';

/** Gomoku shape measure, not a prediction: only unblocked five-point segments, scored symmetrically. */
export function gomokuShapeMargin(grid:readonly (readonly number[])[]):number {
  const weights=[0,0,1,3,10,30];
  const n=grid.length;
  let margin=0;
  for(const [dx,dy] of [[1,0],[0,1],[1,1],[-1,1]]){
    for(let y=0;y<n;y++)for(let x=0;x<n;x++){
      const ex=x+4*dx,ey=y+4*dy;
      if(ex<0||ex>=n||ey<0||ey>=n)continue;
      let black=0,white=0;
      for(let k=0;k<5;k++){
        const stone=grid[y+k*dy][x+k*dx];
        if(stone===1)black++;
        else if(stone===2)white++;
      }
      if(!white)margin+=weights[black];
      if(!black)margin-=weights[white];
    }
  }
  return margin;
}

const cache=new WeakMap<object,number>();
export function stoneBoardMargin(session:StoneSession):number {
  if(session.kind==='go')return session.game.captures[1]-session.game.captures[2];
  const grid=session.game.grid;
  const prior=cache.get(grid);
  if(prior!==undefined)return prior;
  const margin=gomokuShapeMargin(grid);
  cache.set(grid,margin);
  return margin;
}

export function blackWinratePercent(winrate:number|undefined,perspective:'black'|'white'|undefined):number|null {
  if(winrate===undefined||!Number.isFinite(winrate)||winrate<0||winrate>1||perspective===undefined)return null;
  return (perspective==='black'?winrate:1-winrate)*100;
}
