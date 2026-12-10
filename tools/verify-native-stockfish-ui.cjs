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
            const info=black?'info depth 23 multipv 1 score cp 20 pv e7e5 g1f3':
              'info depth 23 multipv 1 score cp 21 pv e2e4 e7e5';
            output({ index:0, message:info });
            return new Promise(resolve=>{jobs.set(args.requestId,()=>{
              output({index:1,end:true});
              jobs.delete(args.requestId);
              resolve(black?'e7e5':'e2e4');
            });if(args.options.moveTimeMs===650)setTimeout(()=>jobs.get(args.requestId)?.(),300);});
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
    assert.equal(await search.isDisabled(), true);
    await p.getByLabel('Stockfish 可执行文件').fill('/test/stockfish');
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
    await p.getByRole('combobox',{name:'对局模式'}).selectOption('engine');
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
    console.log('Desktop UI with mock Tauri IPC: unlimited native analysis updates and stops; native full-strength play uses visible 10 s default and can play early; no implicit browser-engine load.');
  } finally { await browser.close(); }
})().catch(error=>{ console.error(error); process.exitCode=1; });
