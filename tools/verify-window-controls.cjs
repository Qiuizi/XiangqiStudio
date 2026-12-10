const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
const sizes = [[1280, 860], [1024, 720], [390, 844], [320, 650]];

async function verifier() {
  // Only Windows loses its native decorations. Keep default bounds in sync.
  const standard = require('../src-tauri/tauri.conf.json').app.windows[0];
  const custom = require('../src-tauri/tauri.windows.conf.json').app.windows[0];
  const { decorations, resizable, shadow, ...bounds } = custom;
  assert.deepEqual(bounds, standard);
  assert.equal(decorations, false);
  assert.equal(resizable, true);
  assert.equal(shadow, true);
  const capability = require('../src-tauri/capabilities/default.json');
  for (const operation of ['close', 'minimize', 'toggle-maximize', 'internal-toggle-maximize', 'is-decorated', 'is-maximized', 'start-dragging', 'start-resize-dragging']) {
    assert(capability.permissions.includes('core:window:allow-' + operation), operation);
  }

  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    for (const [width, height] of sizes) {
      const page = await browser.newPage({ viewport: { width, height } });
      await page.goto(base);
      await page.locator('.app-header .brand').waitFor();
      assert.equal(await page.locator('.desktop-titlebar,[data-tauri-drag-region],[data-resize]').count(), 0);
      const header = await page.locator('.app-header').boundingBox();
      assert(header.x >= 0 && header.x + header.width <= width + 1);
      await page.close();
    }

    for (const decorated of [true, false]) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 860 }, deviceScaleFactor: 2 });
      const pageErrors = [];
      page.on('pageerror', error => pageErrors.push(error.message));
      await page.addInitScript(decorated => {
        let maximized = false;
        let sequence = 0;
        const callbacks = new Map(), listeners = new Map();
        window.isTauri = true;
        window.windowCommands = [];
        window.__TAURI_INTERNALS__ = {
          metadata: { currentWindow: { label: 'main' } },
          transformCallback(fn) { callbacks.set(++sequence, fn); return sequence; },
          invoke(command, args) {
            if (command === 'plugin:window|is_decorated') return Promise.resolve(decorated);
            if (command === 'plugin:window|is_maximized') return Promise.resolve(maximized);
            if (command === 'plugin:event|listen') { listeners.set(args.event, args.handler); return Promise.resolve(++sequence); }
            if (command.startsWith('plugin:window|')) window.windowCommands.push([command, args]);
            if (command === 'plugin:window|toggle_maximize') maximized = !maximized;
            return Promise.resolve(null);
          },
        };
        window.simulateNativeMaximize = () => {
          maximized = true;
          callbacks.get(listeners.get('tauri://resize'))?.({ payload: { width: 1280, height: 860 } });
        };
      }, decorated);
      await page.goto(base);
      const brand = page.getByRole('button', { name: '返回棋类大厅' });
      await brand.waitFor();
      const titlebar = page.locator('.desktop-titlebar');
      if (decorated) {
        assert.equal(await titlebar.count(), 0);
        assert.deepEqual(pageErrors, []);
        await page.close();
        continue;
      }
      const controls = page.getByRole('group', { name: '窗口控制' });
      await controls.waitFor();
      const drag = page.locator('[data-tauri-drag-region]');
      assert.equal(await drag.count(), 1);
      assert.equal(await drag.locator('button').count(), 0);
      assert.equal(await page.locator('.app-header [data-tauri-drag-region]').count(), 0);
      assert.equal(await page.locator('[data-resize]').count(), 8);
      const close = controls.getByRole('button', { name: '关闭窗口' });
      const minimize = controls.getByRole('button', { name: '最小化窗口' });
      const zoom = controls.getByRole('button', { name: '放大窗口' });
      const closeBox = await close.boundingBox(), minimizeBox = await minimize.boundingBox(), zoomBox = await zoom.boundingBox();
      assert(closeBox.x < minimizeBox.x && minimizeBox.x < zoomBox.x && zoomBox.x + zoomBox.width < 100);
      await close.focus();
      assert(await close.evaluate(el=>el.matches(':focus-visible')));
      await close.press('Enter'); // mocked application is never closed
      await minimize.click();
      await zoom.click();
      const restore = controls.getByRole('button', { name: '还原窗口' });
      await restore.waitFor();
      assert.equal(await page.locator('[data-resize]').count(), 0);
      await restore.click();
      await zoom.waitFor();
      await page.locator('[data-resize="SouthEast"]').dispatchEvent('mousedown', { button: 0 });
      await page.evaluate(()=>window.simulateNativeMaximize());
      await restore.waitFor();
      assert.equal(await page.locator('[data-resize]').count(), 0);
      const events = await page.evaluate(()=>window.windowCommands);
      assert.deepEqual(events.map(x=>x[0]), ['plugin:window|close','plugin:window|minimize','plugin:window|toggle_maximize','plugin:window|toggle_maximize','plugin:window|start_resize_dragging']);
      assert(events.every(x=>x[1].label==='main'));
      assert.equal(events.at(-1)[1].value,'SouthEast');
      const gear = page.getByRole('button',{name:'设置',exact:true});
      await gear.click();
      await page.getByRole('dialog',{name:'设置',exact:true}).waitFor();
      await page.keyboard.press('Escape');
      assert(await gear.evaluate(el=>el===document.activeElement));
      const logo = await page.locator('.brand img').evaluate(el => ({ url: el.src, width: el.clientWidth, transform: getComputedStyle(el).transform }));
      assert(logo.url.endsWith('/xiangqi.svg') && logo.width === 24 && logo.transform === 'none');
      assert.deepEqual(pageErrors, []);
      if (process.env.SCREENSHOT_DIR) {
        fs.mkdirSync(process.env.SCREENSHOT_DIR, {recursive:true});
        await page.screenshot({ path: process.env.SCREENSHOT_DIR+'/windows-titlebar.png' });
      }
      await page.close();
    }
    console.log('Window smoke passed: no fake web controls; desktop close, minimize, zoom, restore, edge resize, drag surface, 200% vector and Settings.');
  } finally { await browser.close(); }
}
verifier().catch(error => { console.error(error); process.exitCode = 1; });
