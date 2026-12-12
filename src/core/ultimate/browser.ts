import { MATE, available, boardOf, lines, play, type Position, type Report, type Candidate } from './rules';

/** Browser-only worker search. Distinct from the native bitboard engine. */
function evaluate(p:Position){
  let score=0;
  for (const row of lines){
    let x=0,o=0,dead=false;
    for (const b of row){
      if(p.owners[b]==='X')x++;
      else if(p.owners[b]==='O')o++;
      else if(p.fill[b]===9)dead=true;
    }
    if(!dead&&(!x||!o))score+=[0,240,1350,0][x]-[0,240,1350,0][o];
  }
  for(let b=0;b<9;b++){
    if(p.owners[b]||p.fill[b]===9)continue;
    for(const row of lines){
      let x=0,o=0;
      for(const i of row){
        const cell=p.cells[b*9+i];
        if(cell==='X') x++;else if(cell==='O')o++;
      }
      if(x&&o)continue;
      const w=b===4?4:b%2===0?3:2;
      score+=w*([0,5,30][x]-[0,5,30][o]);
      if(p.forced===null||p.forced===b){
        if(x===2&&p.turn==='X')score+=85;
        if(o===2&&p.turn==='O')score-=85;
      }
    }
  }
  return (p.turn==='X'?score:-score)+(p.forced===null?65:0);
}
const priority=(m:number)=>(m%9===4?5:(m%9)%2===0?2:0)+(boardOf(m)===4?4:0);
export function browserSearch(p:Position,budget:number,count:number,maxDepth=81):Report{
  if(p.result)throw Error('棋局已结束');
  const start=performance.now(),deadline=start+Math.max(25,Math.min(15000,budget));
  let nodes=0,depth=0,candidates:Candidate[]=[];
  const expired=Symbol('timeout');
  function search(s:Position,d:number,a:number,b:number):number{
    nodes++;
    if(s.result)return s.result==='draw'?0:s.ply-MATE;
    if(nodes%128===0&&performance.now()>=deadline)throw expired;
    if(d<=0)return evaluate(s);
    let best=-Infinity;
    for(const m of available(s).sort((x,y)=>priority(y)-priority(x))){
      const score=-search(play(s,m)!,d-1,-b,-a);
      best=Math.max(best,score);
      a=Math.max(a,best);
      if(a>=b)break;
    }
    return best;
  }
  const root=available(p).sort((x,y)=>priority(y)-priority(x));
  try{
    for(let d=1;d<=Math.min(81-p.ply,maxDepth);d++){
      const best:Candidate[]=[];
      for(const square of root){
        if(d>1&&performance.now()>=deadline)throw expired;
        const floor=best.length===count?best[count-1].score:-Infinity;
        const score=-search(play(p,square)!,d-1,-Infinity,-floor);
        if(score>floor){
          best.push({square,score});
          best.sort((a,b)=>b.score-a.score);
          best.splice(count);
        }
      }
      depth=d;candidates=best;
      if(best[0].score>=MATE-1-p.ply)break;
      const ranking=(m:number)=>{const i=best.findIndex(c=>c.square===m);return i<0?best.length:i};
      root.sort((a,b)=>ranking(a)-ranking(b));
    }
  }catch(e){if(e!==expired)throw e}
  return {candidates,depth,nodes,elapsedMs:Math.round(performance.now()-start)};
}
