const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [], liteRequests = [];
    p.on('pageerror', e=>errors.push(e.message));
    p.on('request', request=>{ if(request.url().includes('stockfish-19-lite-single')) liteRequests.push(request.url()); });
    await p.addInitScript(() => {
      window.isTauri = true;
      window.celNativeMockCalls = [];
      localStorage.setItem('xiangqistudio.stockfish.path','/test/stockfish');
      let serial = 0, jobs = new Map(), callbacks = new Map();
      window.__TAURI_INTERNALS__ = {
        transformCallback(fn) { const id = ++serial; callbacks.set(id,fn); return id; },
        unregisterCallback(id) { callbacks.delete(id); },
        invoke(command,args) {
          if (command === 'chess_stockfish_search') {
            window.celNativeMockCalls.push({ command, args:{...args,onInfo:undefined} });
            const channel=Number(args.onInfo.toJSON().split(':')[1]);
            const black=args.moves.length > 0;
            const output=callbacks.get(channel);
            const lines=black?['e7e5 g1f3','c7c5 g1f3','e7e6 d2d4','d7d6 d2d4']:['e2e4 e7e5','d2d4 d7d5','g1f3 d7d5','c2c4 e7e5'];
            const count=args.options.multiPv;
            lines.slice(0,count).forEach((pv,i)=>output({ index:i, message:`info depth 23 multipv ${i+1} score cp ${21-i} wdl ${18-i} 971 ${11+i} pv ${pv}` }));
            return new Promise(resolve=>{jobs.set(args.requestId,()=>{
              output({index:count,end:true});
              jobs.delete(args.requestId);
              resolve(black?'e7e5':'e2e4');
            });if([650,1100].includes(args.options.moveTimeMs))setTimeout(()=>jobs.get(args.requestId)?.(),150);});
          }
          if(command === 'chess_finish_stockfish_search' || command === 'chess_stop_stockfish'){
            window.celNativeMockCalls.push({ command, args });
            jobs.get(args.requestId)?.();
          }
          return Promise.resolve(null);
        },
      };
    });
    await p.goto(new URL('?game=chess',base).href);
    const search = p.getByRole('button',{name:'分析当前局面'});
    await search.waitFor();
    assert.equal(await search.isDisabled(), false);
    assert.equal(await p.locator('.chess-panel input').count(),0,'no configuration fields on gameplay panel');
    const opening=p.locator('[data-trend-step="0"]');
    await opening.waitFor();
    // Foreground manual search interrupts the active background score.
    await search.click();
    const candidate = p.locator('.analysis-lines li').first();
    await candidate.waitFor();
    assert.match(await candidate.textContent(),/深度 23/);
    let calls = await p.evaluate(()=>window.celNativeMockCalls);
    const liveOpening=calls.find(x=>x.command==='chess_stockfish_search'&&x.args.options.moveTimeMs===650);
    assert.equal(liveOpening?.args.executable,'/test/stockfish');
    const manual=calls.find(x=>x.command==='chess_stockfish_search'&&x.args.options.moveTimeMs===undefined);
    assert.equal(manual.args.options.multiPv,3);
    assert.equal(manual.args.options.hashMb,256);
    assert.ok(manual.args.options.threads >=1 && manual.args.options.threads <=8);
    await p.getByRole('button',{name:'停止分析'}).click();
    await search.waitFor();
    assert.match(await candidate.textContent(),/e4/);
    const hint=p.getByRole('button',{name:'AI 提示',exact:true});
    await hint.click();
    await p.locator('.hint-badge').nth(3).waitFor();
    assert.match(await p.locator('[data-square="e4"]').getAttribute('aria-label'),/AI 第 1 选：白兵 e2 → e4/);
    calls=await p.evaluate(()=>window.celNativeMockCalls);
    assert(calls.some(x=>x.command==='chess_stockfish_search'&&x.args.options.moveTimeMs===1100&&x.args.options.multiPv===4&&x.args.moves.length===0));
    const picks=p.locator('.hint-pick');
    assert.deepEqual(await picks.locator('.hint-coordinates').allTextContents().then(xs=>xs.map(x=>x.replace('到',''))),['e2 → e4','d2 → d4','g1 → f3','c2 → c4']);
    assert.deepEqual(await picks.locator('.hint-win').allTextContents(), ['估胜 1.8%','估胜 1.7%','估胜 1.6%','估胜 1.5%']);
    assert.equal(await p.locator('[data-hint-line]').count(),4);
    const pawn=p.locator('[data-hint-line="e2e4"] .hint-origin');
    assert.equal(await pawn.getAttribute('cx'),'4.5');
    assert.equal(await pawn.getAttribute('cy'),'6.5');
    await p.getByRole('button',{name:'翻转',exact:true}).click();
    assert.equal(await pawn.getAttribute('cx'),'3.5');
    assert.equal(await pawn.getAttribute('cy'),'1.5');
    await p.getByRole('button',{name:'翻转',exact:true}).click();
    await picks.nth(2).click();
    assert.equal(await p.locator('[data-hint-line]').count(),4);
    assert.equal(await p.locator('[data-hint-line].emphasized').getAttribute('data-from'),'g1');
    assert.equal(await p.locator('[data-hint-line].emphasized').getAttribute('data-to'),'f3');
    assert.match(await p.locator('[data-square="g1"]').getAttribute('aria-label'),/白马/);
    await picks.nth(2).click();
    assert.equal(await p.locator('[data-hint-line]').count(),4);
    await p.locator('[data-square="e2"]').click();
    assert.equal(await p.locator('[data-hint-line]').count(),4);
    await p.locator('[data-square="e4"]').click();
    assert.equal(await p.locator('[data-hint-line]').count(),0, 'old arrows clear when a move is made');
    await picks.nth(3).waitFor();
    assert.equal(await p.locator('[data-hint-line]').count(),4);
    assert.ok((await picks.first().getAttribute('aria-label')).includes('黑兵'));
    await hint.click();
    await p.getByRole('button',{name:'新局',exact:true}).click();
    assert.equal(await p.locator('.hint-badge,[data-hint-line]').count(),0);
    await p.getByRole('combobox',{name:'对局模式'}).selectOption('computer');
    const square = id => p.locator(`[data-square="${id}"]`);
    await square('e2').click(); await square('e4').click();
    await p.getByText('深度 23',{exact:true}).waitFor();
    calls=await p.evaluate(()=>window.celNativeMockCalls);
    const bot=calls.find(x=>x.command==='chess_stockfish_search'&&x.args.options.moveTimeMs===10000);
    assert.equal(bot.args.options.multiPv,1);
    await p.getByRole('button',{name:'用当前最佳走法落子'}).click();
    assert.match(await square('e5').getAttribute('aria-label'),/黑兵/);
    await p.locator('[data-trend-step="2"]').waitFor();
    calls=await p.evaluate(()=>window.celNativeMockCalls);
    assert(calls.some(x=>x.command==='chess_stockfish_search'&&x.args.options.moveTimeMs===650&&x.args.moves.length===2));
    assert.deepEqual(errors,[]);
    assert.deepEqual(liteRequests,[]);
    console.log('Desktop UI with mock Tauri IPC: unlimited native analysis updates and stops; native full-strength play uses 10 s default and can play early; no implicit browser-engine load, four genuine ranked native mock hints, and no sidebar configuration.');
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
