const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
const names = ['中国象棋', '国际象棋', '五子棋', '围棋', '黑白棋'];
const selectors = ['[data-ai-hint-rank]', '[data-hint-square]', '.point .candidate', '.point .candidate', '.hint-badge'];
const key = 'cel.ai-hints.enabled';

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [1280, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 860 } });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(new URL('?game=xiangqi', base).href);
      const nav = page.getByRole('navigation', { name: '棋种', exact: true });
      const hint = page.getByRole('button', { name: /^(AI 提示|隐藏提示)$/ });
      const mode = page.getByRole('navigation', { name: '中国象棋模式', exact: true });
      const go = i => nav.getByRole('button', { name:names[i], exact:true }).click();
      const mark = i => page.locator(selectors[i]).first();
      const assertOn = async i => {
        await hint.waitFor();
        assert.equal(await hint.getAttribute('aria-pressed'), 'true', names[i]);
        await mark(i).waitFor({ timeout: 15000 });
      };
      await hint.waitFor();
      assert.equal(await hint.getAttribute('aria-pressed'), 'false');
      await hint.click();
      await assertOn(0);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), '1');
      const stage = page.locator('.board-stage');
      const step = await page.locator('.board-grid-svg').evaluate(e => e.getBoundingClientRect().width / 9.6);
      const point = (file,rank) => ({ x:5+(file+.8)*step, y:5+(9-rank+.8)*step });
      await stage.click({ position:point(0,3) });
      await stage.click({ position:point(0,4) });
      await assertOn(0);
      await page.locator('[data-trend-step="0"]').click();
      await page.getByRole('button',{name:'返回当前对局',exact:true}).waitFor();
      await assertOn(0);
      await page.getByRole('button',{name:'返回当前对局',exact:true}).click();
      await assertOn(0);
      await mode.getByRole('button',{name:'复盘',exact:true}).click();
      await page.locator('.replay-view-container').getByRole('button',{name:'起点',exact:true}).click();
      await assertOn(0);
      await mode.getByRole('button',{name:'对战',exact:true}).click();
      await assertOn(0);

      await go(1);
      await assertOn(1);
      assert.match(await page.locator('[data-square="e4"]').getAttribute('aria-label'), /空格/);
      await page.locator('[data-square="e2"]').click();
      await page.locator('[data-square="e4"]').click();
      await assertOn(1);
      await page.locator('[data-trend-step="0"]').click();
      await page.getByRole('button', { name:'返回当前对局' }).waitFor();
      await assertOn(1);
      await page.getByRole('button', { name:'返回当前对局' }).click();
      await assertOn(1);

      for (const i of [2,3]) {
        await go(i);
        await assertOn(i);
        await page.locator('[data-point="1,1"]').click();
        await assertOn(i);
        assert.equal(await page.locator('.point .stone').count(),1);
        await page.getByRole('button',{name:'回看开局'}).click();
        await assertOn(i);
        assert.equal(await page.locator('.point .stone').count(),0);
        await page.getByRole('button',{name:'返回对局',exact:true}).click();
        await assertOn(i);
        assert.equal(await page.locator('.point .stone').count(),1);
      }

      await go(4);
      await assertOn(4);
      const board=page.getByRole('group',{name:'黑白棋棋盘'});
      assert.equal(await board.locator('.disc').count(),4);
      await board.locator('[data-square="D3"]').click();
      await assertOn(4);
      assert.equal(await board.locator('.disc').count(),5);
      await page.locator('[data-trend-step="0"]').click();
      await assertOn(4);
      assert.equal(await board.locator('.disc').count(),4);
      await page.getByRole('button',{name:'返回当前对局'}).click();
      await assertOn(4);
      await page.getByRole('button',{name:'重新开局',exact:true}).click();
      await assertOn(4);
      assert.equal(await board.locator('.disc').count(),4);

      await page.goto(new URL('?game=reversi',base).href);
      await assertOn(4);
      await hint.click();
      assert.equal(await hint.getAttribute('aria-pressed'),'false');
      assert.equal(await mark(4).count(),0);
      assert.equal(await page.evaluate(key => localStorage.getItem(key), key), '0');
      for(const i of [2,3,1,0,4]){
        await go(i);await hint.waitFor();
        assert.equal(await hint.getAttribute('aria-pressed'),'false',names[i]);
        assert.equal(await mark(i).count(),0);
      }
      await page.goto(new URL('?game=chess',base).href);
      await hint.waitFor();
      assert.equal(await hint.getAttribute('aria-pressed'),'false');
      assert.deepEqual(errors, []);
      console.log(width+'px: one persistent toggle, all five boards, move/replay/return, switch/restart, no auto play');
      await page.close();
    }
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
