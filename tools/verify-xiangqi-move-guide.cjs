const assert = require('node:assert/strict');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/CEL/play/';

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [1360, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 830 } });
      const errors = [];
      const workerUrls = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('worker', worker => workerUrls.push(worker.url()));
      await page.goto(base);
      await page.getByRole('navigation', { name: '棋种', exact: true })
        .getByRole('button', { name: '中国象棋', exact: true }).click();
      const stage = page.locator('.board-stage');
      await stage.waitFor();
      await page.getByRole('button', {name: '开局设置 / 换边', exact: true}).click();
      await page.getByRole('button', {name: '人机对弈（内置）', exact: true}).click();
      await page.getByRole('button', {name: '确定开始', exact: true}).click();
      const guide = page.locator('[data-move-guide="local"]');
      const toggle = page.getByRole('button', { name: 'AI 提示', exact: true });
      await toggle.click();
      await guide.waitFor();
      assert.equal(await stage.locator('[data-ai-hint-rank]').count(),4);
      assert.equal(await stage.locator('[data-xiangqi-hint-line] path[marker-end]').count(),4);
      assert.deepEqual(await page.locator('.guide-pick .hint-win').allTextContents(),Array(4).fill('胜率 —'));
      assert.equal(await page.getByText('第 1 回合', {exact:true}).count(), 1, 'a hint did not play the move');
      if (process.env.SCREENSHOT_DIR) await page.screenshot({ path: path.join(process.env.SCREENSHOT_DIR, `xiangqi-ai-hint-${width}.png`) });

      const step = await page.locator('.board-grid-svg').evaluate(e => e.getBoundingClientRect().width / 9.6);
      const point = (file, rank) => ({ x: 5 + (file + 0.8) * step, y: 5 + (9 - rank + 0.8) * step });
      await stage.click({ position: point(0, 3) });
      assert.equal(await guide.count(), 1, 'selecting a single piece cannot override the whole-board best move');
      await stage.click({ position: point(0, 4) });
      assert.equal(await guide.count(), 0, 'new position clears the previous hint');
      await page.getByText('第 2 回合', {exact:true}).waitFor({timeout:8000});
      assert.ok(workerUrls.length >= 2);
      assert.equal(workerUrls[0], workerUrls[1], 'hint and actual opponent use the same Worker bundle');

      await guide.waitFor();
      assert.equal(await stage.locator('[data-ai-hint-rank]').count(),4, 'hint automatically refreshed after the opponent played');
      await page.getByRole('button', { name: '隐藏提示', exact: true }).click();
      assert.equal(await guide.count(), 0);
      await page.getByRole('button',{name:'复盘',exact:true}).click();
      const review=page.locator('.replay-view-container');
      await review.getByRole('button',{name:'起点',exact:true}).click();
      await review.getByRole('button',{name:'AI 提示',exact:true}).click();
      await review.locator('[data-ai-hint-rank="4"]').waitFor();
      assert.equal(await review.locator('.step-num-badge').textContent().then(s=>s.trim()),'第 0 步');
      await review.getByRole('button',{name:'下一步',exact:true}).click();
      await review.locator('[data-ai-hint-rank="4"]').waitFor();
      assert.equal(await review.locator('.step-num-badge').textContent().then(s=>s.trim()),'第 1 步');
      assert.deepEqual(errors, []);
      console.log(`${width}px browser: real Worker hint, correct label, no automatic move, position change and hiding passed`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

run().catch(err => { console.error(err); process.exitCode = 1; });
