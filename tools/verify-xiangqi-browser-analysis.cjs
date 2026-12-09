const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [1360, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 830 } });
      const errors = [];
      const workers = [];
      page.on('pageerror', e => errors.push(e.message));
      page.on('worker', worker => workers.push(worker.url()));
      await page.goto(base);
      await page.getByRole('navigation', { name: '棋种', exact: true })
        .getByRole('button', { name: '中国象棋', exact: true }).click();
      const stage = page.locator('.board-stage');
      await stage.waitFor();
      await page.getByRole('button', { name: 'AI 分析', exact: true }).click();
      assert.equal(await page.getByText('浏览器内置分析', { exact:true }).count(), 1);
      await page.getByRole('button', { name: '3 线', exact:true }).click();
      await page.getByRole('button', { name: '开始分析', exact:true }).click();
      const complete = page.getByRole('status').filter({ hasText: /分析完成.*层.*节点/ });
      await complete.waitFor({ timeout: 9000 });
      assert.match(await complete.innerText(), /分析完成 · [234] 层 · [0-9,]+ 节点/);
      const lines = page.locator('.multipv-item');
      assert.equal(await lines.count(), 3);
      for (const row of await lines.all()) {
        assert.match(await row.locator('.pv-chain-text').innerText(), /^[a-i][0-9][a-i][0-9](\s+[a-i][0-9][a-i][0-9])+/);
      }
      const arrow = page.locator('.arrow-layer-svg');
      await arrow.waitFor({state:'attached'});
      const before = await arrow.locator('line').evaluate(e=>['x1','x2','y1','y2'].map(k=>e.getAttribute(k)));
      await lines.nth(1).click();
      assert.notDeepEqual(await arrow.locator('line').evaluate(e=>['x1','x2','y1','y2'].map(k=>e.getAttribute(k))), before);
      assert.ok(workers.some(url => url.includes('localAnalysis.worker')));
      if (process.env.SCREENSHOT_DIR) await page.screenshot({path: `${process.env.SCREENSHOT_DIR}/browser-analysis-${width}.png`});

      const step = await page.locator('.board-grid-svg').evaluate(e => e.getBoundingClientRect().width / 9.6);
      const point = (file, rank) => ({ x: 5 + (file + 0.8) * step, y: 5 + (9 - rank + 0.8) * step });
      await stage.click({ position: point(0, 3) });
      await stage.click({ position: point(0, 4) });
      assert.equal(await lines.count(), 0);
      assert.equal(await arrow.count(), 0);
      assert.match(await page.getByRole('status').filter({ hasText: '局面已改变' }).innerText(), /重新分析/);
      await page.getByRole('button', { name: '开始分析', exact:true }).click();
      await complete.waitFor({ timeout: 9000 });
      await page.getByRole('button', { name: '清除分析', exact:true }).click();
      assert.equal(await lines.count(), 0);
      assert.equal(await arrow.count(), 0);
      await page.getByRole('button', { name: '重新开局', exact:true }).click();
      await page.getByRole('button', { name: '人机对弈（内置）', exact:true }).click();
      await page.getByRole('button', { name: '确定开始', exact:true }).click();
      await stage.click({ position: point(0,3) });
      await stage.click({ position: point(0,4) });
      await page.getByText('第 2 回合', {exact:true}).waitFor({timeout:8000});
      assert.match(await page.locator('.player-card.is-active-turn').innerText(), /红方.*行棋中/s);
      await page.getByRole('button', { name: '悔棋', exact:true }).click();
      await page.getByText('第 1 回合', {exact:true}).waitFor();
      assert.deepEqual(errors, []);
      console.log(`${width}px browser: live Worker, real depth and PVs, switching candidate arrows, stale result clearing, reanalysis and explicit clear passed`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

run().catch(err => { console.error(err); process.exitCode = 1; });
