const { chromium }=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.PREVIEW_URL||'http://127.0.0.1:4173/';
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
 try{
 for(const width of [1360,390]){
  const page=await browser.newPage({viewport:{width,height:870}});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(new URL('?game=xiangqi',base).href);
  const trend=page.getByRole('region',{name:'局势走势'});
  await trend.waitFor();
  assert.equal(await trend.getByRole('button').count(),0);
  assert((await trend.boundingBox()).y<350);
  await page.getByRole('button',{name:'AI 提示',exact:true}).click();
  await trend.locator('[data-trend-step="0"]').waitFor();
  const stage=page.locator('.board-stage');
  const step=await page.locator('.board-grid-svg').evaluate(e=>e.getBoundingClientRect().width/9.6);
  const point=(file,rank)=>({x:5+(file+.8)*step,y:5+(9-rank+.8)*step});
  await stage.click({position:point(0,3)});
  await stage.click({position:point(0,4)});
  await page.getByRole('button',{name:'AI 提示',exact:true}).click();
  await trend.locator('[data-trend-step="1"]').waitFor();
  assert(await trend.locator('svg path.trend-line').count());
  await trend.locator('[data-trend-step="0"]').click();
  const back=trend.getByRole('button',{name:'返回当前对局'});
  await back.waitFor();
  await back.click();
  assert.equal(await back.count(),0);
  if(process.env.SCREENSHOT_DIR)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/xiangqi-trend-'+width+'.png'});
  await page.getByRole('button',{name:'复盘',exact:true}).click();
  await trend.locator('[data-trend-step="1"]').waitFor();
  await trend.locator('[data-trend-step="0"]').click();
  assert.equal(await trend.locator('[data-trend-step="0"]').getAttribute('aria-current'),'step');
  assert.deepEqual(errors,[]);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log(width+'px: actual evaluations, live read-only step preview, and replay navigation passed');
  await page.close();
 }
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
