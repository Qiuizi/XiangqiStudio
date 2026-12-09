export interface TrendPoint { step: number; value: number; label: string; note?: string }
type Located = { step: number; x: number; y: number };

/** Leave padding for point targets even when the score is at a fixed boundary. */
export function chartPosition(step:number,value:number,total:number,min:number,max:number){
  const bounded=Math.max(min,Math.min(max,value));
  return {x:3+94*Math.max(0,Math.min(step/Math.max(1,total),1)),y:7+86*(max-bounded)/Math.max(.0001,max-min)};
}
/** Missing steps use visually distinct connectors, never synthetic score points. */
export function trendStrokes(points:readonly Located[]){
  let solid='',gaps='';
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],command=`M${a.x},${a.y}L${b.x},${b.y}`;
    if(b.step===a.step+1)solid+=command;
    else gaps+=command;
  }
  return {solid,gaps};
}

export interface XiangqiScoreSample { value: number; label: string; depth: number; engine: string }
/** The Xiangqi engine and Worker both score for the side to move. */
export function xiangqiTrendScore(fen:string,cp:unknown,mate:unknown,depth:number,engine:string):XiangqiScoreSample|null{
  const redSign=fen.trim().split(/\s+/)[1]==='b'?-1:1;
  if(typeof mate==='number'&&Number.isFinite(mate)){
    const redWins=(mate>0?1:-1)*redSign>0;
    return {value:redWins?6:-6,label:(redWins?'红方':'黑方')+(mate===0?'胜':'有杀 · '+Math.abs(mate)+' 步'),engine,depth};
  }
  if(typeof cp!=='number'||!Number.isFinite(cp))return null;
  const value=cp*redSign/100;
  const label=value>0?'红优 +'+value.toFixed(2):value<0?'黑优 +'+Math.abs(value).toFixed(2):'均势';
  return {value,label,engine,depth};
}
