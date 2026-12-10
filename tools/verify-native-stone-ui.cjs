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
      await page.addInitScript(()=>{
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
            if(command==='katago_analyze')return Promise.resolve({rootWinrate:.52,rootVisits:88,candidates:[{x:4,y:4,winrate:.52,visits:88,scoreLead:.8}]});
            return Promise.resolve(null);
          },
          transformCallback(){return 1;},
        };
      });
      await page.goto(new URL('?game='+kind,root).href);
      const source=page.getByRole('combobox',{name:'引擎来源'});
      assert.equal(await source.inputValue(),kind==='go'?'katago':'rapfi');
      await page.getByRole('button',{name:'分析局面',exact:true}).click();
      await page.getByText(/先填写 .*程序|先填写 Rapfi/).waitFor();
      assert.deepEqual(await page.evaluate(()=>window.celNativeStoneCalls.filter(x=>x.command.endsWith('_analyze'))),[]);
      await page.getByLabel(kind==='go'?'KataGo 程序路径':'Rapfi 程序路径').fill('C:/Engines/engine.exe');
      if(kind==='go'){
        await page.getByLabel('模型文件路径').fill('C:/Engines/current.bin.gz');
        await page.getByLabel('分析配置路径').fill('C:/Engines/analysis_example.cfg');
        await page.getByLabel('最大访问数').fill('7500');
        await page.getByLabel('搜索时间上限（秒）').fill('45');
      }else{
        await page.getByLabel('每手思考时间（秒）').fill('25');
      }
      await page.getByRole('button',{name:'分析局面',exact:true}).click();
      const result=page.getByRole('region',{name:'分析结果'});
      const call=await page.evaluate(()=>window.celNativeStoneCalls.find(x=>x.command.endsWith('_analyze')&&(x.args.maxVisits===7500||x.args.limits?.moveTimeMs===25000)));
      if(kind==='go'){
        await result.getByText(/88 次访问/).waitFor();
        assert.equal(call.args.maxVisits,7500);
        assert.deepEqual(call.args.options,{mode:'engineConfig',maxTimeSeconds:45});
      }else{
        await result.getByText(/深度 15/).waitFor();
        await result.getByText(/黑方估计胜率 64.0%/).waitFor();
        assert.equal(call.args.multiPv,3);
        assert.deepEqual(call.args.limits,{moveTimeMs:25000});
      }
      assert.equal(await result.getByText(/启发分/).count(),0);
      const trend=page.getByRole('region',{name:'局势走势'});
      assert.equal(await trend.locator('.grid-line,.zero-line').count(),0);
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
