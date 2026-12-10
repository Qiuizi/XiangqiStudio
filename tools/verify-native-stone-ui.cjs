const assert = require('node:assert/strict');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.PREVIEW_URL || 'http://127.0.0.1:4173/';

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try{
    for (const kind of ['gomoku','go']) {
      const page=await browser.newPage({viewport:{width:1280,height:860}});
      const failures=[];
      page.on('pageerror',e=>failures.push(e.message));
      page.on('worker', worker=>{if(worker.url().includes('stoneBot.worker'))failures.push('Fell back to browser worker');});
      await page.addInitScript((kind)=>{
        const key="xiangqistudio.engine-files."+kind;
        localStorage.setItem(key,JSON.stringify({executable:"C:/Engines/engine.exe", model:"C:/Engines/current.bin.gz",config:"C:/Engines/analysis_example.cfg"}));
        localStorage.setItem(key+".search-v2",JSON.stringify({rapfiSeconds:25,goSeconds:45,goVisits:7500}));
        window.isTauri=true;
        window.celNativeStoneCalls=[];
        window.__TAURI_INTERNALS__={
          invoke(command,args){
            window.celNativeStoneCalls.push({command,args});
            if(command==='rapfi_analyze')return Promise.resolve({
              bestMove:{x:7,y:7},
              perspective:'black',
              candidates:[{x:7,y:7,depth:15,winrate:.64,line:[{x:7,y:7},{x:8,y:7}]}],
            });
            if(command==='katago_analyze')return Promise.resolve({rootWinrate:.52,rootVisits:88,candidates:[{x:null,y:null,winrate:.52,visits:88,scoreLead:.8},{x:4,y:4},{x:6,y:6},{x:8,y:8}]});
            return Promise.resolve(null);
          },
          transformCallback(){return 1;},
        };
      },kind);
      await page.goto(new URL('?game='+kind,root).href);
      assert.equal(await page.locator('.notes').getByRole('combobox',{name:'引擎来源'}).count(),0);
      assert.equal(await page.locator('.notes').getByRole('textbox').count(),0);
      const hint=page.getByRole('button',{name:'AI 提示',exact:true});
      await hint.click();
      const result=page.getByRole('region',{name:'分析结果'});
      await result.locator('li').first().waitFor();
      const call=await page.evaluate(()=>window.celNativeStoneCalls.find(x=>x.command.endsWith('_analyze')&&(x.args.maxVisits===7500||x.args.limits?.moveTimeMs===25000)));
      if(kind==='go'){
        await result.getByText(/88 次访问/).waitFor();
        assert.match(await result.locator('li').first().innerText(), /1 选.*停一手/s);
        await page.locator('[data-point="4,4"] .candidate').filter({hasText:'2'}).waitFor();
        await page.locator('[data-point="6,6"] .candidate').filter({hasText:'3'}).waitFor();
        assert.equal(await page.locator('.candidate').count(),2);
        assert.equal(call.args.maxVisits,7500);
        assert.deepEqual(call.args.options,{mode:'engineConfig',maxTimeSeconds:45});
      }else{
        await result.getByText(/深度 15/).waitFor();
        await result.getByText(/黑方估计胜率 64.0%/).waitFor();
        assert.equal(call.args.multiPv,3);
        assert.deepEqual(call.args.limits,{moveTimeMs:25000});
        assert.equal(await page.locator('.candidate').count(),1,'one engine PV must not become three fake hints');
      }
      assert.equal(await result.getByText(/启发分/).count(),0);
      const trend=page.getByRole('region',{name:'局势走势'});
      assert.equal(await trend.locator('.grid-line,.zero-line').count(),0);
      await hint.click();
      assert.equal(await page.locator('.candidate').count(),0);
      await page.locator('[data-point="1,1"]').click();
      await page.locator('[data-point="2,2"]').click();
      await trend.locator('[data-trend-step="1"]').waitFor();
      await trend.locator('[data-trend-step="2"]').waitFor();
      const auto=await page.evaluate(()=>window.celNativeStoneCalls.filter(x=>x.command.endsWith('_analyze')&&(x.args.maxVisits===48||x.args.limits?.moveTimeMs===1000)));
      assert(auto.some(x=>x.args.moves.length===2),'latest live score must ask the selected full engine for the right position');
      assert.deepEqual(failures,[]);
      await page.close();
    }
    console.log('Rapfi/KataGo desktop UI paths, native result labels and custom budgets verified with mocked IPC.');
  }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
