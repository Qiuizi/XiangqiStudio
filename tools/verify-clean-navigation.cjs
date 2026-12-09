const {chromium}=require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert=require('assert/strict');
const path=require('path');const out=process.env.SCREENSHOT_DIR;
const base=process.env.SITE_PREVIEW_URL || 'http://127.0.0.1:4189/XiangqiStudio/';
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
for(const [width,height] of [[1360,900],[390,844],[320,740]]){
  const p=await b.newPage({viewport:{width,height},deviceScaleFactor: width===1360?1.68:1});
  const errors=[];p.on('pageerror',x=>errors.push(x.message));p.on('response',x=>{if(x.status()>=400)errors.push(x.url());});
  await p.goto(base+'play/');await p.getByRole('heading',{name:'棋馆',exact:true}).waitFor();
  await p.evaluate(()=>document.fonts.ready);
  const nav=p.getByRole('navigation',{name:'棋种',exact:true});
  assert.deepEqual(await nav.getByRole('button').allTextContents().then(a=>a.map(x=>x.trim())),['中国象棋','国际象棋','五子棋','围棋']);
  assert.equal(await p.getByText(/XIANGQI STUDIO|展开一局|STANDARD CHESS|宣纸棋馆 \/|进取如火/).count(),0);
  const logo=p.getByRole('button',{name:'返回棋类大厅'}).locator('img');
  assert(await logo.evaluate(e=>e.complete&&e.naturalWidth>0));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  if(out&&width!==320)await p.screenshot({path:path.join(out,`棋馆大厅-${width}.png`)});
  await nav.getByRole('button',{name:'中国象棋',exact:true}).click();
  const board=p.locator('.board-stage');
  await board.waitFor();await p.evaluate(()=>document.fonts.ready);
  if(out&&width===1360){
    if(out) await board.screenshot({path:path.join(out,'中国象棋-棋盘实跑.png')});
    await p.screenshot({path:path.join(out,'中国象棋-桌面界面.png')});
  }else if(out&&width===390)await p.screenshot({path:path.join(out,'中国象棋-手机界面.png')});
  await p.getByRole('button',{name:'走法指引',exact:true}).click();
  assert(await p.locator('[data-move-guide="local"]').isVisible());
  const sub=p.getByRole('navigation',{name:'中国象棋模式'});
  for(const mode of ['复盘','残局','对战']){
    await sub.getByRole('button',{name:mode,exact:true}).click();await p.locator('.board-stage').waitFor();
  }
  await p.goto(base);for(const name of ['中国象棋','国际象棋','五子棋','围棋']){
    await p.getByRole('navigation',{name:'棋种'}).getByRole('link',{name,exact:true}).click();
    await p.getByRole('heading',{name,exact:true}).waitFor();
    await p.goto(base);
  }
  assert.deepEqual(errors,[]);await p.close();console.log(width+' px: branding, routes, actions, removed text and no overflow passed');
}
await b.close();})().catch(e=>{console.error(e);process.exit(1);});
