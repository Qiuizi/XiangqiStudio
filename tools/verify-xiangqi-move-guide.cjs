const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';

async function run() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const width of [1360, 390]) {
      const page = await browser.newPage({ viewport: { width, height: 830 } });
      const errors = [];
      page.on('pageerror', e => errors.push(e.message));
      await page.goto(base);
      await page.getByRole('navigation', { name: '棋种', exact: true })
        .getByRole('button', { name: '中国象棋', exact: true }).click();
      const stage = page.locator('.board-stage');
      await stage.waitFor();
      const guide = page.locator('[data-move-guide="local"] line');
      const toggle = page.getByRole('button', { name: '走法指引', exact: true });
      assert.equal(await guide.count(), 0);
      await toggle.click();
      if (process.env.EXPECT_BASELINE === 'yes') {
        assert.equal(await page.locator('.arrow-layer-svg').count(), 0);
        console.log('Previous release reproduced: clicked “走法指引” without native engine; no arrow was rendered.');
        await page.close();
        return;
      }
      await page.locator('[data-move-guide=local]').waitFor();
      assert.match(await page.getByRole('status').filter({ hasText: '本地指引' }).innerText(), /合法示例/);
      assert.equal(await guide.evaluate(e => {
        const r = e.getBoundingClientRect();
        return r.y >= 0 && r.y < window.innerHeight && r.y + r.height > 0;
      }), true, 'guide is visible immediately after button click');

      const step = await page.locator('.board-grid-svg').evaluate(e => e.getBoundingClientRect().width / 9.6);
      const point = (file, rank) => ({ x: 5 + (file + 0.8) * step, y: 5 + (9 - rank + 0.8) * step });
      await stage.click({ position: point(0, 3) });
      const status = page.getByRole('status').filter({ hasText: '本地指引' });
      assert.match(await status.innerText(), /兵九进一/);
      const x = Number(await guide.getAttribute('x1'));
      assert.ok(Math.abs(x - 0.8 * step) < 0.5);
      await stage.click({ position: point(0, 4) });
      assert.doesNotMatch(await status.innerText(), /兵九进一/);
      await page.getByRole('button', { name: '隐藏指引', exact: true }).click();
      assert.equal(await guide.count(), 0);
      assert.equal(await status.count(), 0);
      assert.deepEqual(errors, []);
      console.log(`${width}px browser: immediately visible offline guide, selected piece, turn update and hiding passed`);
      await page.close();
    }
  } finally {
    await browser.close();
  }
}

run().catch(err => { console.error(err); process.exitCode = 1; });
