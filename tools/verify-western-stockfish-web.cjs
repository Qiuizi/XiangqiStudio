const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=process.env.PREVIEW_URL || 'http://127.0.0.1:4173/CEL/play/';
async function run(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const [width,height] of [[1360,900],[390,844],[360,600]]){
      const p=await browser.newPage({viewport:{width,height}});
      const requests=[],errors=[];
      p.on('request',req=>requests.push(req.url()));
      p.on('pageerror',err=>errors.push(err.message));
      const room=new URL(root); room.searchParams.set('game','chess');
      const lobby = new URL(room);
      lobby.searchParams.delete('game');
      await p.goto(lobby.href);
      assert.equal(requests.filter(url=>url.includes('stockfish-19-lite-single')).length,0);
      await p.goto(room.href);
      await p.getByRole('heading',{name:'国际象棋',exact:true}).waitFor();
      assert.equal(await p.evaluate(()=>crossOriginIsolated),false);
      const start=p.getByRole('button',{name:'分析当前局面',exact:true});
      await start.click();
      const first=p.locator('.analysis-lines li').first();
      await first.waitFor({timeout:14000});
      assert.match(await first.textContent(),/深度 \d+/);
      assert.ok(await p.locator('.analysis-lines li').count()>1);
      const square=id=>p.locator(`[data-square="${id}"]`);
      await square('e2').click();await square('e4').click();
      assert.equal(await p.locator('.analysis-lines li').count(),0);
      await start.click();
      await p.getByRole('button',{name:'停止分析',exact:true}).click();
      await start.waitFor();
      assert.equal(await p.locator('.analysis-lines li').count(),0);
      await start.click();await first.waitFor({timeout:14000});
      const mode=p.getByRole('combobox',{name:'对局模式'});
      await mode.selectOption('computer');
      await square('e2').click();await square('e4').click();
      await p.waitForFunction(()=>document.querySelector('.moves li button:nth-of-type(2)')?.textContent?.trim(),null,{timeout:14000});
      assert.match(await p.locator('.turn-card').textContent(),/白方走棋/);
      assert.equal(await p.locator('.analysis-lines li').count(),0);
      await p.getByRole('button',{name:'悔棋',exact:true}).click();
      assert.match(await square('e2').getAttribute('aria-label'),/白兵/);
      assert.equal(await p.locator('.moves li').count(),0);
      assert.deepEqual(errors,[]);
      assert.ok(requests.every(url=>new URL(url).origin===room.origin));
      console.log(`${width}×${height}: actual Stockfish serverless MultiPV + black engine move; no eager assets, no cross-origin isolation, no external network requests`);
      await p.close();
    }
  } finally { await browser.close(); }
}
run().catch(error=>{console.error(error);process.exitCode=1});
