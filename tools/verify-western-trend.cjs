const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH });
  try {
    for (const [width,height] of [[1360,900], [390,844]]) {
      const page = await browser.newPage({viewport:{width,height}});
      const errors = [];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(new URL('?game=chess',url).href);
      const dot = step=>page.locator(`[data-trend-step="${step}"]`);
      const square = name=>page.locator(`[data-square="${name}"]`);
      const analyze = page.getByRole('button',{name:'分析当前局面',exact:true});
      assert.equal(await dot(0).count(),0);
      await analyze.click();
      await dot(0).waitFor({timeout:14000});
      await square('e2').click(); await square('e4').click();
      await square('e7').click(); await square('e5').click();
      await analyze.click();
      await dot(2).waitFor({timeout:14000});
      assert.equal(await dot(1).count(),0,'unevaluated step must not get an invented dot');
      await dot(0).click();
      const back = page.getByRole('button',{name:'返回当前对局',exact:true});
      await back.waitFor();
      assert.match(await square('e2').getAttribute('aria-label'), /白兵/);
      assert.match(await square('e4').getAttribute('aria-label'), /空格/);
      assert.equal(await square('e2').isDisabled(),true,'historical board must be read-only');
      assert.equal(await page.getByRole('button',{name:'悔棋',exact:true}).isDisabled(),true);
      await back.click();
      assert.match(await square('e4').getAttribute('aria-label'), /白兵/);
      assert.match(await square('e5').getAttribute('aria-label'), /黑兵/);
      assert.equal(await square('e4').isDisabled(),false);
      await page.getByRole('button',{name:'悔棋',exact:true}).click();
      assert.equal(await dot(2).count(),0,'undo discards samples from the removed future');
      assert.equal(await dot(0).count(),1);
      await page.getByRole('button',{name:'新局',exact:true}).click();
      assert.equal(await dot(0).count(),0,'new game clears old samples');
      for (const id of ['f2','f3','e7','e5','g2','g4']) await square(id).click();
      await analyze.click();
      const mate = page.getByRole('button',{name:/黑方 1 步将杀/});
      await mate.waitFor({timeout:14000});
      assert.equal(await dot(3).count(),0,'mate must not be plotted as a numeric score');
      await page.getByRole('button',{name:'新局',exact:true}).click();
      assert.equal(await mate.count(),0);
      const mode = page.getByRole('combobox',{name:'对局模式'});
      await mode.selectOption('web');
      await square('e2').click(); await square('e4').click();
      await dot(1).waitFor({timeout:14000});
      assert.equal(await dot(0).count(),0,'bot samples the evaluated pre-move position, not the opening');
      // The app derives this dot from the real Lite UCI response, not a fallback.
      assert.deepEqual(errors,[]);
      console.log(`${width}×${height}: actual Stockfish samples, unsampled gap, readonly preview/return, undo pruning, game reset, mate note, bot sample passed`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
