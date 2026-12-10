const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
const screenshots = process.env.SCREENSHOT_DIR;
if (screenshots) fs.mkdirSync(screenshots, { recursive: true });
(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const measurements=[];
    for (const [width,height] of [[1280,860],[1024,720],[412,892]]) {
      const ctx=await b.newContext({viewport:{width,height},acceptDownloads:true});
      const p=await ctx.newPage();
      const errors=[]; p.on('pageerror',e=>errors.push(e.message));
      await p.goto(url);
      const nav=p.getByRole('navigation',{name:'棋种',exact:true});
      assert.deepEqual(await nav.getByRole('button').allTextContents().then(xs=>xs.map(x=>x.includes('中国象棋')?'中国象棋':x.includes('国际象棋')?'国际象棋':x)),['中国象棋','国际象棋','五子棋','围棋','黑白棋']);
      await nav.getByRole('button',{name:'国际象棋'}).click();
      await p.getByRole('heading',{name:'国际象棋'}).waitFor();
      assert.equal(await p.getByRole('navigation',{name:'中国象棋模式',exact:true}).count(),0);
      async function measure(label) {
        const values=await p.locator('.square').evaluateAll(nodes=>nodes.map(node=>{
          const r=node.getBoundingClientRect();return {w:r.width,h:r.height};
        }));
        assert.equal(values.length,64);
        const sizes=values.flatMap(v=>[v.w,v.h]);
        const delta=Math.max(...sizes)-Math.min(...sizes);
        assert(delta<=0.05, `${width}x${height} ${label} cell deviation ${delta}`);
        measurements.push({width,height,label,min:Math.min(...sizes),max:Math.max(...sizes),delta});
      }
      await measure('初始局面');
      assert.equal(await p.locator('.piece-icon').count(),32);
      await p.locator('[data-square=e2]').click(); await p.locator('[data-square=e4]').click();
      await p.locator('[data-square=d7]').click(); await p.locator('[data-square=d5]').click();
      await p.locator('[data-square=e4]').click(); await p.locator('[data-square=d5]').click();
      assert.equal(await p.locator('.piece-icon').count(),31);
      await measure('吃子后');
      await p.getByRole('button',{name:'翻转',exact:true}).click();
      assert.equal(await p.locator('.square').first().getAttribute('data-square'),'h1');
      await measure('翻转后');
      await p.getByRole('button',{name:'悔棋',exact:true}).click();
      assert.equal(await p.locator('.piece-icon').count(),32);
      await measure('悔棋后');
      if(width===1280) {
        const d=p.waitForEvent('download');
        await p.getByRole('button',{name:'导出 PGN'}).click();
        assert.match(fs.readFileSync(await (await d).path(),'utf8'),/1\. e4 d5/);
        await p.getByRole('button',{name:'翻转',exact:true}).click();
        if (screenshots) await p.screenshot({path:path.join(screenshots, 'western-chess.png')});
        await nav.getByRole('button',{name:'中国象棋'}).click();
        await p.locator('.board-stage').waitFor();
        const sub=p.getByRole('navigation',{name:'中国象棋模式',exact:true});
        await sub.getByRole('button',{name:'复盘',exact:true}).click();await p.locator('.board-stage').waitFor();
        await sub.getByRole('button',{name:'残局',exact:true}).click();await p.locator('.board-stage').waitFor();
        await sub.getByRole('button',{name:'对战',exact:true}).click();await p.locator('.board-stage').waitFor();
        if (screenshots) await p.screenshot({path:path.join(screenshots, 'xiangqi-navigation.png')});
      }
      assert.deepEqual(errors,[]);
      await ctx.close();
    }
    console.log(JSON.stringify(measurements,null,2));
  } finally { await b.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
