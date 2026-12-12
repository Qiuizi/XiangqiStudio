// Optional paired comparison against the legacy JS expert. Requires Node >=22,
// rustc, and ULTIMATE_ORACLE pointing to the standalone ff7eb7a checkout.
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {spawn,execFileSync} from 'node:child_process';
import {createInterface} from 'node:readline';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const root=process.env.ULTIMATE_ORACLE;
if(!root)throw Error('Set ULTIMATE_ORACLE');
const src=await import(pathToFileURL(resolve(root,'src/core/index.js')).href);
const bin=resolve('.tmp/ninefold'+(process.platform==='win32'?'.exe':''));
mkdirSync('.tmp',{recursive:true});
execFileSync('rustc',['--edition','2021','-O','scripts/ninefold-driver.rs','-o',bin]);
const engine=spawn(bin,[],{stdio:['pipe','pipe','inherit'],windowsHide:true});
const lines=createInterface({input:engine.stdout})[Symbol.asyncIterator]();
const budgetMs=120;
const openings=[[40,36,2,19],[4,42,56,21],[14,47,26,72],[60,56,20,24],[29,25,67,37],[80,76,40,43]];
const tally={X:0,O:0,wins:0,losses:0,draws:0};
const metrics=[];
try{
 for(const opening of openings)for(const nine of ['X','O']){
   const moves=[];
   let s=src.createInitialState();
   function move(m){
     const b=Math.floor(m/9),c=m%9;
     assert.ok(src.canPlayMove(s,b,c),'illegal move '+m+' from '+moves);
     s=src.applyMove(s,b,c);moves.push(m);
   }
   opening.forEach(move);
   while(!s.draw&&!s.winner){
     if(s.currentPlayer===nine){
        engine.stdin.write(budgetMs+' '+moves.join(' ')+'\n');
        const reply=await lines.next();
        assert.ok(!reply.done);
        const [m,depth,nodes,elapsed]=reply.value.split(' ').map(Number);
        metrics.push({depth,nodes,elapsed});move(m);
     }else{
        const {boardIndex,cellIndex}=src.getExpertComputerMove(s,s.currentPlayer,nine,{timeLimitMs:budgetMs});
        move(9*boardIndex+cellIndex);
     }
   }
   if(s.draw)tally.draws++;
   else if(s.winner===nine){tally.wins++;tally[nine]++}
   else tally.losses++;
   console.log(JSON.stringify({opening,nine,winner:s.winner,moves,tally}));
 }
 const median=k=>metrics.map(m=>m[k]).sort((a,b)=>a-b)[Math.floor(metrics.length/2)];
 console.log({tally,turns:metrics.length,medianDepth:median('depth'),medianMs:median('elapsed'),medianNodes:median('nodes')});
}finally{engine.stdin.end()}
