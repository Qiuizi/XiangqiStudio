// Run with PLAYWRIGHT_MODULE and PLAYWRIGHT_CHANNEL as in studio-smoke.mjs.
// Optional command argument: an isolated, extracted CEL Windows executable.
// Only the child process gets a fresh WebView2 profile and local debug port.
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as pause } from 'node:timers/promises';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const cases=require('../tests/ultimate-fixtures.json');
const binary=process.argv[2];
const label=binary?'native':'browser';
const images=resolve('.tmp/'+label);
mkdirSync(images,{recursive:true});
let server,browser,page,app;
try{
  if(binary){
    const profile=resolve('.tmp/isolated-'+Date.now());
    mkdirSync(profile);
    const tcp=netServer();await new Promise(r=>tcp.listen(0,'127.0.0.1',r));
    const port=tcp.address().port;
    await new Promise(r=>tcp.close(r));
    app=spawn(resolve(binary),[],{env:{...process.env,WEBVIEW2_USER_DATA_FOLDER:profile,
      WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-address=127.0.0.1 --remote-debugging-port='+port+' --force-device-scale-factor=2'},
      windowsHide:true,stdio:'ignore'});
    for(let n=0;n<70&&!browser;n++){
      try{browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:900})}catch{await pause(250)}
    }
    assert.ok(browser,'Missing isolated WebView2');
    for(let n=0;n<50&&!page;n++){
      page=browser.contexts()[0].pages().find(p=>p.url().includes('tauri.localhost'));
      if(!page)await pause(220);
    }
  }else{
    server=await createServer({server:{port:14748,strictPort:true,host:'127.0.0.1'}});
    await server.listen();
    browser=await chromium.launch({channel:process.env.PLAYWRIGHT_CHANNEL,headless:true});
    page=await browser.newPage({viewport:{width:1280,height:860},deviceScaleFactor:2});
    await page.goto(server.resolvedUrls.local[0]);
  }
  page.setDefaultTimeout(8000);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const loc=s=>page.locator(s).first(),click=s=>loc(s).click();
  const tile=n=>'[data-ultimate="'+n+'"]';
  const nMoves=n=>loc('.move-navigator input[max="'+n+'"]').waitFor();
  const shot=name=>page.screenshot({path:images+'/'+name+'.png',scale:'css'});
  const load=async moves=>loc('.studio-record input[type=file]').setInputFiles({name:'game.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify({format:'cel.ultimate.first-claim/1',moves}))});
  const byText=(name)=>page.getByRole('button',{name,exact:true}).click();
  await loc('.room').waitFor();
  assert.equal(await page.locator('.room').count(),6);
  if(await page.locator('[aria-label="静音"]').count())await byText('静音');
  await loc('.room[aria-label="终极井字棋"]').hover();await pause(350);await shot('lobby');
  await click('.room[aria-label="终极井字棋"]');
  await loc(tile(40)).waitFor();await nMoves(0);await shot('empty');
  assert.equal(await page.locator('.tile.playable').count(),81);
  await click(tile(40));await nMoves(1);
  assert.equal(await page.locator('.tile.playable').count(),8);
  assert.ok(await loc(tile(0)).isDisabled());await loc(tile(0)).click({force:true});await nMoves(1);
  await click(tile(36));await nMoves(2);
  await loc(tile(2)).focus();await page.keyboard.press('ArrowRight');
  assert.equal(await page.locator(':focus').getAttribute('data-ultimate'),'9');
  await byText('设置');await loc('#workspace-selected-title').waitFor();
  assert.equal(await loc('#workspace-selected-title').innerText(),'终极井字棋');
  assert.equal(await page.locator('.engine-setup').count(),0);
  assert.match(await loc('.settings-body').innerText(),binary?/Ninefold/:/浏览器/);
  await loc('.settings-body select').selectOption('normal');
  await byText('关闭设置');
  await byText('AI 提示');await loc('.tile .rank').waitFor();
  assert.equal(await page.locator('.tile .rank').count(),4);
  assert.match(await loc('.engine-analysis').innerText(),/节点/);
  console.log(label,await loc('.engine-analysis').innerText());
  await byText('AI 提示');assert.equal(await page.locator('.rank').count(),0);
  await byText('人机');await loc('[aria-label="AI 难度"]').selectOption('expert');
  await click(tile(2));await nMoves(3);
  await byText('悔棋');await nMoves(2);
  await pause(2000);await nMoves(2);
  await loc('[aria-label="AI 难度"]').selectOption('normal');
  await click(tile(2));await nMoves(4);
  await byText('悔棋');await nMoves(2);
  await byText('重新开局');await nMoves(0);
  await loc('[aria-label="你的执棋方"]').selectOption('O');
  await nMoves(1);assert.equal(await page.getByRole('button',{name:'悔棋'}).isDisabled(),true);
  await byText('双人');await byText('重新开局');
  await load(cases.replayed);await nMoves(cases.replayed.length);
  assert.equal(await loc('.seal').innerText(),'X');
  await byText('回看上一步');assert.equal(await page.locator('.tile.playable').count(),0);
  assert.ok(await loc(tile(30)).isDisabled());await loc(tile(30)).click({force:true});await nMoves(10);
  await byText('返回对局');
  await load([40,0]);await loc('.notice').waitFor();await nMoves(10);
  await load(cases.O.slice(0,-1));await nMoves(cases.O.length-1);
  await click(tile(cases.O.at(-1)));await nMoves(cases.O.length);
  assert.match(await loc('.room-state').innerText(),/O 三盘连线获胜/);
  assert.match(await loc('.scores summary').innerText(),/O 1/);await shot('terminal');
  await page.reload();await loc('.room').waitFor();await page.keyboard.press('Alt+6');await nMoves(cases.O.length);
  assert.match(await loc('.scores summary').innerText(),/O 1/);await byText('悔棋');await nMoves(cases.O.length-1);
  assert.match(await loc('.scores summary').innerText(),/O 0/);
  await load(cases.draw);await nMoves(81);assert.match(await loc('.room-state').innerText(),/和棋/);
  await load(cases.X.slice(0,42));await nMoves(42);
  await page.keyboard.press('Alt+2');await loc('.western-view').waitFor();
  await page.keyboard.press('Alt+6');await nMoves(42);
  await byText('AI 提示');await loc('.rank').waitFor();await page.mouse.move(1,120);await pause(350);await shot('ultimate');
  if(!binary){
    const exported=page.waitForEvent('download');
    await byText('导出 JSON');
    const path=await (await exported).path();
    assert.deepEqual(JSON.parse(readFileSync(path,'utf8')).moves,cases.X.slice(0,42));
    for(const [width,height] of [[320,680],[390,844],[640,440],[1024,700]]){
      await page.setViewportSize({width,height});await pause(170);
      await shot('size-'+width);
      assert.ok(await page.evaluate(()=>['.board-room','.game-tabs','.inspector','.ultimate-board'].every(sel=>{
        const el=document.querySelector(sel);
        return el.scrollWidth<=el.clientWidth+1;
      })), 'horizontal overflow at '+width);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS',label,'routing, keyboard, settings, ranked hints, cancellation, both sides, undo, score, review, restore, import, equal routing, terminal');
}catch(e){console.error(e);process.exitCode=1;if(page)await page.screenshot({path:images+'/error.png',scale:'css'}).catch(()=>{})}
finally{
  if(app&&page)await page.locator('.window-action.close').click({timeout:2500}).catch(()=>{});
  if(app)for(let n=0;n<25&&app.exitCode===null;n++)await pause(180);
  await browser?.close().catch(()=>{});await server?.close();
  if(app&&app.exitCode===null){app.kill();process.exitCode=1}
}
