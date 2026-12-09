const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const base=process.env.PREVIEW_URL||'http://127.0.0.1:4173/';
const screenshots=process.env.SCREENSHOT_DIR;
if(screenshots)fs.mkdirSync(screenshots,{recursive:true});
async function run(){
  const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    for(const [width,height] of [[1360,900],[412,892],[360,760]]){
      const p=await b.newPage({viewport:{width,height}});
      const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
      p.on('dialog',d=>d.accept());
      await p.goto(base);const nav=p.getByRole('navigation',{name:'棋种',exact:true});
      const game=async(name)=>{await nav.getByRole('button',{name,exact:true}).click();await p.getByRole('heading',{name,exact:true}).waitFor();};
      const point=(x,y)=>p.locator(`[data-point="${x},${y}"]`);
      const play=(x,y)=>point(x,y).click();
      const btn=(name)=>p.getByRole('button',{name,exact:true});
      const localWidth=async(selector)=>{const r=await p.locator(selector).boundingBox();assert(r.width>=260&&r.x>=-1&&r.x+r.width<=width+1,JSON.stringify({width,r,selector}));return r;};
      const square=async()=>{const r=await localWidth('.stone-view .board');assert(Math.abs(r.width-r.height)<.05,JSON.stringify(r));};
      const shot=async(name)=>{if(screenshots&&width===1360){await p.evaluate(()=>document.fonts.ready);await p.screenshot({path:path.join(screenshots,name+'.png'),animations:'disabled'});}};
      await shot('00 CEL 大厅');
      await game('中国象棋');await p.locator('.board-stage').waitFor();await p.waitForTimeout(150);
      await localWidth('.board-stage');await shot('01 中国象棋');
      await game('国际象棋');const w=await localWidth('.chessboard');assert(Math.abs(w.width-w.height)<.05);
      await p.locator('[data-square=e2]').click();await p.locator('[data-square=e4]').click();
      await p.locator('[data-square=e7]').click();await p.locator('[data-square=e5]').click();await shot('02 国际象棋');
      await game('五子棋');await square();assert.equal(await p.locator('.point').count(),225);
      for(let i=0;i<5;i++){await play(3+i,7);if(i<4)await play(3+i,8);}
      assert.match(await p.getByRole('status').innerText(),/黑方获胜/);
      assert.equal(await p.locator('.winning').count(),5);
      await shot('03 五子棋');
      await btn('悔棋').click();assert.equal(await p.locator('.stone').count(),8);
      await game('围棋');await square();assert.equal(await p.locator('.point').count(),81);
      await play(1,0);await play(0,0);await play(0,1);
      assert.equal(await point(0,0).locator('.stone').count(),0);
      assert.match(await p.getByRole('status').innerText(),/黑 1/);
      await btn('停一手').click();await btn('停一手').click();
      assert.match(await p.getByRole('status').innerText(),/核对死子/);
      await play(1,0);assert.equal(await point(1,0).locator('.dead').count(),1);
      await play(1,0);await btn('确认结果').click();assert.match(await p.getByRole('status').innerText(),/黑方获胜/);
      await btn('悔棋').click();assert.equal(await btn('停一手').isEnabled(),true);
      await game('五子棋');assert.equal(await p.locator('.stone').count(),8);
      await btn('新局').click();await p.getByLabel('对局模式').selectOption('bot');
      await play(7,7);await p.locator('.stone.white').waitFor();await btn('悔棋').click();assert.equal(await p.locator('.stone').count(),0);
      await game('围棋');await p.getByLabel('棋盘',{exact:true}).selectOption('13');assert.equal(await p.locator('.point').count(),169);
      await p.getByLabel('棋盘',{exact:true}).selectOption('19');assert.equal(await p.locator('.point').count(),361);await square();
      await p.getByLabel('对局模式').selectOption('bot');
      await play(9,9);await p.locator('.stone.white').waitFor();await btn('悔棋').click();assert.equal(await p.locator('.stone').count(),0);
      const center=point(9,9);await center.focus();await p.keyboard.press('ArrowLeft');await p.keyboard.press('Enter');await p.locator('.stone.white').waitFor();
      assert.equal(await point(8,9).locator('.stone.black').count(),1);
      await p.getByLabel('对局模式').selectOption('local');await play(10,10);await play(16,16);await shot('04 围棋');
      assert.deepEqual(errors,[]);
      console.log(`${width}×${height}: four modes, sizing, Gomoku win & worker, Go capture/pass/dead review & worker, keyboard and retained games passed`);
      await p.close();
    }
  }finally{await b.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
