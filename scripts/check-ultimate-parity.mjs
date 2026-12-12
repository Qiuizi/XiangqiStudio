// Optional independent compatibility check against the original project.
// ULTIMATE_ORACLE should point to a checkout of Qiuizi/ultimate-tic-tac-toe ff7eb7a.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { strict as assert } from 'node:assert';
import { writeFileSync } from 'node:fs';
import { createServer } from 'vite';
const root = process.env.ULTIMATE_ORACLE;
if(!root)throw Error('Set ULTIMATE_ORACLE to your local source checkout.');
const original=await import(pathToFileURL(resolve(root,'src/core/rules.js')).href);
const server=await createServer({server:{middlewareMode:true,hmr:false},appType:'custom'});
try{
 const cel=await server.ssrLoadModule('/src/core/ultimate/rules.ts');
 let seed=310,positions=0,claims=0,free=0,again=0;
 const random=n=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed%n};
 const fixtures={};
 for(let game=0;game<350;game++){
   let old=original.createInitialState(),s=cel.initial(),moves=[];
   while(true){
     positions++;
     assert.deepEqual(s.cells,old.boards.flatMap(b=>b.cells));
     assert.deepEqual(s.owners,old.boards.map(b=>b.winner));
     assert.deepEqual(s.lines,old.boards.map(b=>b.winningLine));
     assert.equal(s.turn,old.currentPlayer);
     assert.equal(s.forced,old.forcedBoard);
     assert.equal(s.result,old.draw?'draw':old.winner);
     assert.deepEqual(s.macro,old.winningLine);
     const options=original.getLegalMoves(old).map(m=>9*m.boardIndex+m.cellIndex);
     assert.deepEqual(cel.available(s),options);
     if(!options.length){if(!fixtures[s.result])fixtures[s.result]=moves.slice();break}
     const m=options[random(options.length)],b=Math.floor(m/9);
     const before=s.owners[b];
     s=cel.play(s,m); old=original.applyMove(old,b,m%9);
     moves.push(m);
     if(before){
       again++;
       if(!fixtures.replayed||moves.length<fixtures.replayed.length)fixtures.replayed=moves.slice();
       if(cel.lines.some(row=>row.every(c=>s.cells[9*b+c]===cel.other(before)))){
         if(!fixtures.doubled||moves.length<fixtures.doubled.length)fixtures.doubled=moves.slice();
       }
     }
     if(!before&&s.owners[b])claims++;
     if(!s.result&&s.forced===null){
       free++;
       if(!fixtures.free||moves.length<fixtures.free.length)fixtures.free=moves.slice();
     }
   }
 }
 console.log({positions,claims,again,free,fixtureKeys:Object.keys(fixtures)});
 if(process.argv.includes('--fixtures'))writeFileSync('tests/ultimate-fixtures.json',JSON.stringify(fixtures,null,1)+'\n');
}finally{await server.close()}
