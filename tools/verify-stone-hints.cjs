const assert = require('node:assert/strict');
const {chromium} = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    for (const width of [1280, 390]) for (const kind of ['gomoku','go']) {
      const page=await browser.newPage({viewport:{width,height:860}});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(new URL('?game='+kind,root).href);
      const hint=page.getByRole('button',{name:'AI 提示',exact:true});
      const points=page.locator('.point .candidate');
      const hints=page.getByRole('region',{name:'分析结果'});
      const stone=page.locator('[data-point="1,1"]');
      const n=kind==='go'?3:1; // The real Gomoku opening has only one center recommendation.
      await hint.click();
      await hints.locator('li').nth(n-1).waitFor();
      assert.equal(await points.count(),n);
      assert.equal(await hint.getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('.point .stone').count(),0);
      assert.match(await page.locator('.point:has(.candidate)').first().getAttribute('aria-label'),/AI [123] 选/);

      await stone.click();
      await hints.locator('li').nth(2).waitFor();
      assert.deepEqual((await points.allTextContents()).sort(),['1','2','3']);
      assert.equal(await page.locator('.point .stone').count(),1);

      await page.getByRole('button',{name:'回看开局'}).click();
      await page.getByText(/回看 · 开局/).waitFor();
      await page.waitForFunction(n=>document.querySelectorAll('.point .candidate').length===n,n);
      await stone.click({force:true});
      assert.equal(await page.locator('.point .stone').count(),0,'review mode remains read-only');
      await page.getByRole('button',{name:'返回对局',exact:true}).click();
      await hints.locator('li').nth(2).waitFor();
      assert.equal(await page.locator('.point .stone').count(),1);
      await hint.click();
      assert.equal(await points.count(),0);
      assert.deepEqual(errors,[]);
      await page.close();
      console.log(kind,width, 'local ranks, automatic refresh, read-only historical hints and toggle verified');
    }
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
