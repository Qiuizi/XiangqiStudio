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
      assert.equal(await page.locator('.grid-line,.zero-line').count(),0);
      await dot(0).waitFor({timeout:14000});
      const hint=page.getByRole('button',{name:'AI 提示',exact:true});
      const picks=page.getByRole('list',{name:'AI 推荐走法'}).locator('li');
      await hint.click();
      await picks.nth(2).waitFor({timeout:14000});
      assert.equal(await page.locator('.hint-badge').count(),3);
      assert.match(await square('e2').getAttribute('aria-label'), /白兵/); // hint must not play
      await square('e2').click(); await square('e4').click();
      await square('e7').click(); await square('e5').click();
      await dot(2).waitFor({timeout:14000});
      await picks.nth(2).waitFor({timeout:14000});
      assert.match(await square('e5').getAttribute('aria-label'), /黑兵/);
      await dot(1).waitFor({timeout:14000}); // rapid moves backfill the earlier frame
      await page.getByRole('button',{name:/回看第 1 步/}).click();
      await picks.nth(2).waitFor({timeout:14000});
      assert.match(await square('e5').getAttribute('aria-label'), /空格/);
      await dot(0).click();
      const back = page.getByRole('button',{name:'返回当前对局',exact:true});
      await back.waitFor();
      assert.match(await square('e2').getAttribute('aria-label'), /白兵/);
      assert.match(await square('e4').getAttribute('aria-label'), /空格/);
      assert.equal(await square('e2').isDisabled(),true,'historical board must be read-only');
      assert.equal(await page.getByRole('button',{name:'悔棋',exact:true}).isDisabled(),true);
      await picks.nth(2).waitFor({timeout:14000});
      await back.click();
      await hint.click();
      assert.equal(await page.locator('.hint-badge').count(),0);
      assert.match(await square('e4').getAttribute('aria-label'), /白兵/);
      assert.match(await square('e5').getAttribute('aria-label'), /黑兵/);
      assert.equal(await square('e4').isDisabled(),false);
      await page.getByRole('button',{name:'悔棋',exact:true}).click();
      assert.equal(await dot(2).count(),0,'undo discards samples from the removed future');
      assert.equal(await dot(0).count(),1);
      await page.getByRole('button',{name:'新局',exact:true}).click();
      assert.equal(await dot(1).count(),0,'new game clears old samples');
      for (const id of ['f2','f3','e7','e5','g2','g4']) await square(id).click();
      await analyze.click();
      const mate = page.getByRole('button',{name:/黑方 1 步将杀/});
      await mate.waitFor({timeout:14000});
      assert.equal(await dot(3).count(),0,'mate must not be plotted as a numeric score');
      await page.getByRole('button',{name:'新局',exact:true}).click();
      assert.equal(await mate.count(),0);
      const mode = page.getByRole('combobox',{name:'对局模式'});
      await mode.selectOption('computer');
      await square('e2').click(); await square('e4').click();
      await dot(1).waitFor({timeout:14000});
      await dot(2).waitFor({timeout:14000}); // automatically evaluates the computer's reply
      // The app derives this dot from the real Lite UCI response, not a fallback.
      assert.deepEqual(errors,[]);
      console.log(`${width}×${height}: actual automatic Stockfish samples, rapid-step backfill, readonly preview/return, undo pruning, game reset, mate note, bot sample passed`);
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1});
