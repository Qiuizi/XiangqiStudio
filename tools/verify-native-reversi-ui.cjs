const assert=require('node:assert/strict');
const { chromium }=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=process.env.PREVIEW_URL||'http://127.0.0.1:4173/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--no-sandbox']});
 try {
  const page=await browser.newPage({viewport:{width:1280,height:860}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('worker',worker=>{if(worker.url().includes('reversi.worker-'))errors.push('unexpected browser fallback');});
  await page.addInitScript(()=>{
    window.isTauri=true;
    localStorage.setItem('cel-egaroucid-path','C:\\Games\\Egaroucid_for_Console.exe');
    const calls=window.nativeReversiCalls=[];
    window.__TAURI_INTERNALS__={
      invoke(command,args){
        calls.push({command,args});
        if(command==='egaroucid_analyze'){
          const black=args.side==='black';
          const moves=black?[19,26,37]:[18,20,34];
          const score=black?-2:4;
          const candidates=moves.slice(0,args.candidateCount||1).map((move,i)=>({move,score:score+(black?-i:i)}));
          return new Promise(resolve=>setTimeout(()=>resolve({...candidates[0],candidates}),350));
        }
        return Promise.resolve(null);
      }, transformCallback(){return 1;},
    };
  });
  await page.goto(new URL('?game=reversi',root).href);
  const region=page.getByRole('region',{name:'局势走势'});
  const point=n=>region.locator(`[data-trend-step="${n}"]`);
  const board=page.getByRole('group',{name:'黑白棋棋盘'});
  await point(0).waitFor();
  assert.match(await region.locator('.trend-value').textContent(),/白优 \+2 子/);
  const opening=await page.evaluate(()=>window.nativeReversiCalls.find(call=>call.command==='egaroucid_analyze'));
  assert.equal(opening.args.board.length,64);
  assert.equal(opening.args.board.slice(27,29),'WB');
  assert.equal(opening.args.board.slice(35,37),'BW');
  assert.match(opening.args.executable,/Egaroucid_for_Console\.exe$/);
  await board.locator('[data-square="D3"]').click();
  await region.getByText('分析中…',{exact:true}).waitFor();
  assert.equal(await point(1).count(),0);
  assert.equal(await region.locator('svg .grid-line, svg .zero-line').count(),0);
  await point(1).waitFor();
  assert.match(await region.locator('.trend-value').textContent(),/黑优 \+4 子/);
  await page.getByRole('button',{name:'分析局面',exact:true}).click();
  await page.waitForFunction(()=>window.nativeReversiCalls.filter(call=>call.command==='egaroucid_analyze').length===3);
  await page.getByRole('button',{name:'悔棋',exact:true}).click();
  await page.waitForFunction(()=>window.nativeReversiCalls.some(call=>call.command==='egaroucid_cancel'));
  assert.equal(await point(1).count(),0);
  assert.equal(await board.locator('.disc').count(),4);
  await page.getByRole('button',{name:'人机',exact:true}).click();
  await board.locator('[data-square="D3"]').click();
  await board.locator('[data-square="C3"] .white').waitFor();
  assert.equal(await board.locator('.disc').count(),6);
  const whiteTurn=await page.evaluate(()=>window.nativeReversiCalls.filter(call=>call.command==='egaroucid_analyze'&&call.args.side==='white'));
  assert.equal(whiteTurn.length,3);
  assert.equal(whiteTurn.at(-1).args.level,21);
  // A live score is intentionally cheap; a later switch to AI must use the configured level.
  await page.getByRole('button',{name:'双人',exact:true}).click();
  await page.getByRole('button',{name:'重新开局',exact:true}).click();
  await board.locator('[data-square="D3"]').click();
  await point(1).waitFor();
  const beforeSwitch=await page.evaluate(()=>window.nativeReversiCalls.filter(call=>call.command==='egaroucid_analyze'&&call.args.side==='white'));
  assert.equal(beforeSwitch.at(-1).args.level,12);
  await page.getByRole('button',{name:'人机',exact:true}).click();
  await board.locator('[data-square="C3"] .white').waitFor();
  const afterSwitch=await page.evaluate(()=>window.nativeReversiCalls.filter(call=>call.command==='egaroucid_analyze'&&call.args.side==='white'));
  assert.equal(afterSwitch.length,beforeSwitch.length+1);
  assert.equal(afterSwitch.at(-1).args.level,21);
  await page.getByRole('button',{name:'双人',exact:true}).click();
  await page.getByRole('button',{name:'重新开局',exact:true}).click();
  const hints=page.getByRole('button',{name:'AI 提示',exact:true});
  assert.equal(await page.getByRole('textbox',{name:'Egaroucid 程序路径'}).count(),0);
  await hints.click();
  const badges=board.locator('.hint-badge');
  await badges.nth(2).waitFor();
  assert.equal(await board.locator('.disc').count(),4);
  assert.deepEqual((await badges.allTextContents()).sort(),['1','2','3']);
  const nativeHint=await page.evaluate(()=>window.nativeReversiCalls.find(call=>call.args?.candidateCount===3));
  assert.equal(nativeHint.args.level,21);
  await board.locator('[data-square="D3"]').click();
  await badges.nth(2).waitFor();
  const whiteHint=await page.evaluate(()=>window.nativeReversiCalls.find(call=>call.args?.candidateCount===3&&call.args.side==='white'));
  assert.equal(whiteHint.args.level,21);
  assert.equal(await board.locator('.disc').count(),5);
  await point(0).click();
  await badges.nth(2).waitFor();
  assert.equal(await board.locator('.disc').count(),4);
  assert.equal(await badges.first().locator('..').getAttribute('aria-disabled'),'true');
  assert.deepEqual(errors,[]);
  console.log('Mocked Windows IPC: selected native source for opening, live after move, manual analysis, cancellation, AI response, and signed numeric scores.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
