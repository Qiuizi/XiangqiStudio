// Optional acceptance test: run from the repo root with Node + Playwright.
// PLAYWRIGHT_MODULE can point to an existing Playwright install, e.g. on Windows.
// PLAYWRIGHT_CHANNEL=msedge selects system Edge. No existing profile is opened.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createServer } from 'vite';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const server = await createServer({ server: { host: '127.0.0.1', port: 14732, strictPort: true } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL, headless: true });
  const page = await browser.newPage({ viewport: { width: 1024, height: 720 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(6000);
  await page.goto(server.resolvedUrls.local[0]);
  const click = selector => page.locator(selector).first().click();
  const rooms = ['中国象棋', '国际象棋', '五子棋', '围棋', '黑白棋', '终极井字棋'];
  const enter = async name => {
    await page.getByRole('navigation', { name: '棋种' }).getByRole('button', { name, exact: true }).click();
    await page.locator('.board-room[aria-label="' + name + '对局"]').waitFor();
  };
  await page.locator('.room').first().waitFor();
  if (await page.locator('.tool[aria-label="静音"]').count()) await click('.tool[aria-label="静音"]');
  await click('.room[aria-label="中国象棋"]');
  for (const [index, name] of rooms.entries()) {
    if (index) await enter(name);
    await page.locator('.move-navigator').waitFor();
    for (const [width, height] of [[960, 492], [640, 440], [390, 800], [1024, 720]]) {
      await page.setViewportSize({ width, height });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const fits = await page.evaluate(() => {
        const rect = selector => document.querySelector(selector)?.getBoundingClientRect();
        const board = rect('.board-stage') || rect('.board-space > :first-child');
        const top = rect('.board-stage-bar'), bottom = rect('.move-navigator');
        const panel = document.querySelector('.inspector');
        return board.top >= top.bottom - 1 && board.bottom <= bottom.top + 1 &&
          board.left >= 0 && board.right <= innerWidth && bottom.bottom <= innerHeight + 1 &&
          panel.scrollWidth <= panel.clientWidth + 1;
      });
      assert.ok(fits, name + ' overflow at ' + width + 'x' + height);
    }
    await click('.tool[aria-label="设置"]');
    await page.locator('#workspace-selected-title').waitFor();
    assert.equal(await page.locator('#workspace-selected-title').innerText(), name);
    await click('[aria-label="关闭设置"]');
    await click('.tool.focus');
    await page.locator('.inspector').waitFor({ state: 'hidden' });
    await page.keyboard.press('Escape');
    await page.locator('.inspector').waitFor();
    if (index === 0) {
      const board = await page.locator('.board-stage').boundingBox();
      for (const y of [6, 5]) {
        await page.mouse.click(board.x + board.width * .8 / 9.6, board.y + board.width * (.8 + y) / 9.6);
      }
    } else if (index === 1) {
      await click('[data-square="e2"]');
      await click('[data-square="e4"]');
    } else if (index === 2) await click('[data-point="7,7"]');
    else if (index === 3) await click('[data-point="4,4"]');
    else if(index===4) await click('.square.legal');
    else await click('[data-ultimate="40"]');
    const slider = page.locator('.move-navigator input[max="1"]');
    await slider.waitFor();
    await click('.move-navigator [aria-label="回看上一步"]');
    await page.locator('.return-live').waitFor();
    assert.equal(await slider.inputValue(), '0');
    await click('.return-live');
    assert.equal(await slider.inputValue(), '1');
    console.log('PASS', name);
  }
  await enter('国际象棋');
  assert.equal(await page.locator('.move-navigator input').inputValue(), '1');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
