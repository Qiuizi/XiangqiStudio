const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.PREVIEW_URL||'http://127.0.0.1:4173/';
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});try{
for(const [width,height] of [[1360,900],[390,844],[320,650]]){
 const page=await b.newPage({viewport:{width,height}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);
 const gear=page.getByRole('button',{name:'设置',exact:true});
 await gear.click();const dialog=page.getByRole('dialog',{name:'设置',exact:true});await dialog.waitFor();
 assert(await dialog.evaluate(el=>{const r=el.getBoundingClientRect();return r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight;}));
 assert.equal(await dialog.getByRole('listitem').count(),4);
 const audio=dialog.getByRole('checkbox',{name:'落子和对局音效'});await audio.uncheck();
 assert.equal(await page.evaluate(()=>localStorage.getItem('xiangqistudio.sound.muted')),'1');
 if(process.env.SCREENSHOT_DIR&&width===390)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/手机设置.png'});
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 assert(await gear.evaluate(e=>e===document.activeElement));
 for(const name of ['五子棋','围棋']){
  await gear.click();await dialog.getByRole('button',{name:'打开'+name,exact:true}).click();
  await page.getByRole('heading',{name,exact:true}).waitFor();
  await page.getByRole('button',{name:'分析局面',exact:true}).click();
  const results=page.getByRole('region',{name:'分析结果'});
  await results.getByText(/启发分/).first().waitFor();
  assert(await results.getByRole('listitem').count()>=1);
  assert(await page.locator('.point .candidate').count()>=1);
  if(process.env.SCREENSHOT_DIR&&width===390)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/'+name+'分析.png'});
  const selected=page.locator('[data-point="1,1"]');await selected.click();await results.waitFor({state:'hidden'});
  assert.equal(await page.locator('.point .candidate').count(),0);
  assert.match(await selected.getAttribute('aria-label'),/黑子/);
 }
 assert.deepEqual(errors,[]);console.log(`${width}×${height}: settings, audio, Gomoku and Go candidate results and stale clearing passed`);
 await page.close();
}}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1;});
