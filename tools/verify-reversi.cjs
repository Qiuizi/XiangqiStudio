const assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=process.env.PREVIEW_URL||'http://127.0.0.1:4173/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
  for(const width of [1280,390,335]){
   const p=await browser.newPage({viewport:{width,height:850}});
   const errors=[];
   p.on('pageerror',e=>errors.push(e.message));
   await p.goto(new URL('?game=reversi',root).href);
   const board=p.getByRole('group',{name:'黑白棋棋盘'});
   const trend=p.getByRole('region',{name:'局势走势'});
   const point=n=>trend.locator(`[data-trend-step="${n}"]`);
   const cell=sq=>board.locator(`[data-square="${sq}"]`);
   await board.waitFor();
   assert.equal(await board.getByRole('button').count(),64);
   assert.equal(await board.locator('.legal').count(),4);
   assert.equal(await board.locator('.disc').count(),4);
   assert.equal(await cell('D4').locator('.white').count(),1);
   const nav=p.getByRole('navigation',{name:'棋种'});
   assert.equal(await nav.getByRole('button').count(),5);
   await point(0).waitFor({timeout:6000});
   const toggle=p.getByRole('button',{name:'AI 提示',exact:true});
   const badges=board.locator('.hint-badge');
   const squareForRank=n=>badges.filter({hasText:new RegExp('^'+n+'$')}).locator('..');
   const initial=['D3','C4','F5','E6'];
   await toggle.click();
   await badges.nth(2).waitFor();
   assert.equal(await badges.count(),3);
   assert.equal(await board.locator('.disc').count(),4);
   for(const n of [1,2,3]) {
    assert(initial.includes(await squareForRank(n).getAttribute('data-square')));
    assert.match(await squareForRank(n).getAttribute('aria-label'),new RegExp('AI 第 '+n+' 选'));
   }
   await cell('D3').focus();
   await p.keyboard.press('ArrowRight');
   assert.equal(await p.evaluate(()=>document.activeElement.dataset.square),'E3');
   await cell('D3').press('Enter');
   await point(1).waitFor({timeout:6000});
   await badges.nth(2).waitFor();
   assert.equal(await toggle.getAttribute('aria-pressed'),'true');
   for(const n of [1,2,3]) assert(['C3','E3','C5'].includes(await squareForRank(n).getAttribute('data-square')));
   assert.equal(await cell('D4').locator('.black').count(),1);
   assert.equal(await board.locator('.disc').count(),5);
   assert.equal(await point(1).getAttribute('aria-current'),'step');
   await point(0).click();
   assert.equal(await board.locator('.disc').count(),4);
   await badges.nth(2).waitFor();
   const replay=await squareForRank(1).getAttribute('data-square');
   assert(initial.includes(replay));
   assert.equal(await squareForRank(1).getAttribute('aria-disabled'),'true');
   await squareForRank(1).evaluate(button=>button.click());
   assert.equal(await board.locator('.disc').count(),4);
   await p.getByRole('button',{name:'返回当前对局'}).click();
   assert.equal(await board.locator('.disc').count(),5);
   await toggle.click();
   assert.equal(await badges.count(),0);
   await nav.getByRole('button',{name:'五子棋'}).click();
   await nav.getByRole('button',{name:'黑白棋'}).click();
   await cell('D3').locator('.black').waitFor();
   await p.getByRole('button',{name:'悔棋',exact:true}).click();
   assert.equal(await board.locator('.disc').count(),4);
   assert.equal(await point(1).count(),0);
   if(process.env.SCREENSHOT_DIR){
     await p.evaluate(()=>document.fonts.ready);
     await p.screenshot({path:`${process.env.SCREENSHOT_DIR}/reversi-${width}.png`});
   }
   await p.getByRole('button',{name:'人机',exact:true}).click();
   await cell('D3').click();
   await point(2).waitFor({timeout:7000});
   assert.equal(await board.locator('.disc').count(),6);
   await p.getByRole('button',{name:'重新开局',exact:true}).click();
   assert.equal(await board.locator('.disc').count(),4);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   assert(await nav.evaluate(e=>e.scrollWidth<=e.clientWidth));
   assert.deepEqual(errors,[]);
   console.log(width+'px: legal moves, flips, keyboard, per-move analysis, replay, undo, AI, reset, and switch retention passed');
   await p.close();
  }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
