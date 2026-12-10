const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict');
const base=process.env.PREVIEW_URL||'http://127.0.0.1:4173/';
const games=['中国象棋','国际象棋','五子棋','围棋','黑白棋'];
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});try{
for(const [width,height] of [[1360,900],[390,844],[320,650]]){
 const page=await b.newPage({viewport:{width,height}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);
 const gear=page.getByRole('button',{name:'设置',exact:true});
 await gear.click();const dialog=page.getByRole('dialog',{name:'设置',exact:true});await dialog.waitFor();
 assert(await dialog.evaluate(el=>{const r=el.getBoundingClientRect();return r.x>=0&&r.right<=innerWidth&&r.y>=0&&r.bottom<=innerHeight;}));
 const controls=dialog.getByRole('group',{name:'选择棋种'});
 assert.equal(await controls.getByRole('button').count(),5);
 const originalUrl=page.url();
 for(const name of games){
   const item=controls.getByRole('button',{name,exact:true});
   await item.click();
   assert.equal(await item.getAttribute('aria-pressed'),'true');
   assert.equal(page.url(),originalUrl,'engine settings must not change the current game');
 }
 const audio=dialog.getByRole('checkbox',{name:'落子和对局音效'});await audio.uncheck();
 assert.equal(await page.evaluate(()=>localStorage.getItem('xiangqistudio.sound.muted')),'1');
 if(process.env.SCREENSHOT_DIR&&width===390)await page.screenshot({path:process.env.SCREENSHOT_DIR+'/手机设置.png'});
 await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 assert(await gear.evaluate(e=>e===document.activeElement));
 assert.deepEqual(errors,[]);console.log(width+'×'+height+': global five-engine settings, audio, sizing, no game navigation');
 await page.close();
}
const desktop=await b.newPage({viewport:{width:1100,height:800}});
await desktop.addInitScript(()=>{
 window.isTauri=true;
 window.__TAURI_INTERNALS__={invoke:()=>Promise.resolve(null),transformCallback:()=>1};
 localStorage.setItem('xiangqistudio.stockfish.path','D:/engines/stockfish.exe');
 localStorage.setItem('xiangqistudio.engine-files.gomoku',JSON.stringify({executable:'D:/engines/rapfi.exe'}));
 localStorage.setItem('xiangqistudio.engine-files.go',JSON.stringify({executable:'D:/engines/katago.exe',model:'model.bin',config:'analysis.cfg'}));
 localStorage.setItem('cel-egaroucid-path','D:/engines/egaroucid.exe');
});
await desktop.goto(base);
await desktop.getByRole('button',{name:'设置',exact:true}).click();
const dialog=desktop.getByRole('dialog',{name:'设置',exact:true});
const picker=dialog.getByRole('group',{name:'选择棋种'});
const field=(name)=>dialog.getByRole('textbox',{name,exact:true});
await dialog.getByRole('button',{name:'引擎设置',exact:true}).waitFor();
await picker.getByRole('button',{name:'国际象棋',exact:true}).click();
assert.equal(await field('Stockfish 可执行文件').inputValue(),'D:/engines/stockfish.exe');
await field('Stockfish 可执行文件').fill('D:/engines/new-stockfish.exe');
await field('Stockfish 可执行文件').press('Tab');
assert.equal(await desktop.evaluate(()=>localStorage.getItem('xiangqistudio.stockfish.path')),'D:/engines/new-stockfish.exe');
await picker.getByRole('button',{name:'五子棋',exact:true}).click();
assert.equal(await field('Rapfi 程序路径').inputValue(),'D:/engines/rapfi.exe');
await picker.getByRole('button',{name:'围棋',exact:true}).click();
assert.equal(await field('KataGo 程序路径').inputValue(),'D:/engines/katago.exe');
assert.equal(await field('模型文件路径').inputValue(),'model.bin');
await field('分析配置路径').fill('tournament.cfg');
await field('分析配置路径').press('Tab');
assert.equal(await desktop.evaluate(()=>JSON.parse(localStorage.getItem('xiangqistudio.engine-files.go')).config),'tournament.cfg');
await picker.getByRole('button',{name:'黑白棋',exact:true}).click();
assert.equal(await field('Egaroucid 程序路径').inputValue(),'D:/engines/egaroucid.exe');
await dialog.getByRole('spinbutton',{name:'搜索级别'}).fill('30');
await dialog.getByRole('spinbutton',{name:'搜索级别'}).press('Tab');
assert.equal(await desktop.evaluate(()=>localStorage.getItem('cel-reversi-level')),'30');
await desktop.close();
console.log('Desktop emulation: field editing persists exact legacy path keys; all five engine panels reachable');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exitCode=1;});
