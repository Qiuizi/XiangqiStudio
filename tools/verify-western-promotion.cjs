const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';
async function run() {
  const b = await chromium.launch({ executablePath:process.env.CHROMIUM_PATH });
  try {
    for (const [width,height] of [[1360,900],[390,844],[360,600]]) {
      const p=await b.newPage({viewport:{width,height}});
      const errors=[];p.on('pageerror',error=>errors.push(error.message));
      await p.goto(base);
      await p.getByRole('navigation',{name:'棋种',exact:true}).getByRole('button',{name:'国际象棋',exact:true}).click();
      const square=id=>p.locator(`[data-square="${id}"]`);
      async function play(from,to){await square(from).click();await square(to).click();}
      for(const [from,to] of [['a2','a4'],['h7','h5'],['a4','a5'],['h5','h4'],['a5','a6'],['h4','h3'],['a6','b7'],['h3','g2']]) await play(from,to);
      await play('b7','c8');
      const dialog=p.getByRole('dialog',{name:'兵升变'});
      await dialog.waitFor();
      const box=await dialog.boundingBox();
      assert.ok(box && box.x>=0 && box.y>=0 && box.x+box.width<=width && box.y+box.height<=height, JSON.stringify(box));
      assert.equal(await dialog.getByRole('button',{name:'后',exact:true}).evaluate(e=>e===document.activeElement),true);
      assert.deepEqual(await dialog.getByRole('button').allTextContents(),['后','车','象','马','取消']);
      await p.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      assert.match(await square('b7').getAttribute('aria-label'),/白兵/);
      assert.match(await square('c8').getAttribute('aria-label'),/黑象/);
      assert.equal(await square('b7').evaluate(e=>e===document.activeElement),true);
      await square('c8').click();
      await dialog.getByRole('button',{name:'马',exact:true}).click();
      assert.match(await square('c8').getAttribute('aria-label'),/白马/);
      await p.getByRole('button',{name:'翻转',exact:true}).click();
      await play('g2','f1');
      await dialog.getByRole('button',{name:'车',exact:true}).click();
      assert.match(await square('f1').getAttribute('aria-label'),/黑车/);
      await p.getByRole('button',{name:'悔棋',exact:true}).click();
      assert.match(await square('g2').getAttribute('aria-label'),/黑兵/);
      await p.getByRole('button',{name:'新局',exact:true}).click();
      for(const [from,to] of [['g1','f3'],['g8','f6'],['f3','g1'],['f6','g8'],['g1','f3'],['g8','f6'],['f3','g1']]) await play(from,to);
      await p.getByRole('button',{name:'申请和棋',exact:true}).click();
      assert.equal(await p.getByLabel('和棋声明走法').inputValue(),'f6g8');
      await p.getByRole('button',{name:'确认申请',exact:true}).click();
      assert.match(await p.locator('.turn-card').textContent(),/和棋.*三次重复/);
      assert.match(await square('f6').getAttribute('aria-label'),/黑马/); // an announced move is not played
      await p.getByRole('button',{name:'悔棋',exact:true}).click();
      assert.match(await p.locator('.turn-card').textContent(),/黑方走棋/);
      assert.deepEqual(errors,[]);
      console.log(`${width}×${height}: visible/focused white and black promotion, Escape, undo, flipped board, intended draw claim passed`);
      await p.close();
    }
  } finally { await b.close(); }
}
run().catch(e=>{console.error(e);process.exitCode=1;});
