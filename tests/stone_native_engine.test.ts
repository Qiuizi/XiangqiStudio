import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newGo } from '../src/core/go';
import { newGomoku } from '../src/core/gomoku';
import { normalizeNativeStoneSearch, runStoneAnalysis, runStoneMove } from '../src/core/stoneEngine';

const { invoke } = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
const files={executable:'C:\\CEL Engines\\engine.exe',model:'C:\\CEL Engines\\network.bin.gz',config:'C:\\CEL Engines\\analysis.cfg'};

beforeEach(()=>invoke.mockReset());

describe('native stone engine options', ()=>{
  it('preserves official engine config and forwards explicit KataGo search budgets', async ()=>{
    const candidates=[{x:4,y:4,winrate:0.51,visits:120,scoreLead:0.5}];
    invoke.mockResolvedValue({candidates});
    const signal=new AbortController().signal;
    const result=await runStoneAnalysis({kind:'go',game:newGo(9)},'katago',files,signal,{goSeconds:48,goVisits:10000});
    expect(result).toEqual(candidates);
    expect(invoke).toHaveBeenCalledWith('katago_analyze',expect.objectContaining({
      enginePath:files.executable,modelPath:files.model,configPath:files.config,boardSize:9,
      maxVisits:10000,options:{mode:'engineConfig',maxTimeSeconds:48},
    }));
  });

  it('does not force Rapfi threads or hash and does not reuse the browser limit', async ()=>{
    invoke.mockResolvedValue({x:7,y:7});
    const move=await runStoneMove({kind:'gomoku',game:newGomoku()},'rapfi',files,new AbortController().signal,{rapfiSeconds:57});
    expect(move).toEqual({x:7,y:7});
    expect(invoke).toHaveBeenCalledWith('rapfi_move',expect.objectContaining({
      executable:files.executable,limits:{moveTimeMs:57000},
    }));
  });

  it('reads actual Rapfi analysis lines and does not synthesize a score', async ()=>{
    const row={x:7,y:7,depth:7,winrate:0.62,line:[{x:7,y:7},{x:7,y:8}]};
    invoke.mockResolvedValue({bestMove:{x:7,y:7},candidates:[row],perspective:'black'});
    const result=await runStoneAnalysis({kind:'gomoku',game:newGomoku()},'rapfi',files,new AbortController().signal);
    expect(result).toEqual([{...row,perspective:'black'}]);
    expect(invoke).toHaveBeenCalledWith('rapfi_analyze',expect.objectContaining({multiPv:3}));
  });

  it('does not silently switch to a weaker engine when native files are missing', async ()=>{
    await expect(runStoneAnalysis({kind:'go',game:newGo(9)},'katago',{...files,model:''},new AbortController().signal)).rejects.toThrow('KataGo');
    expect(invoke).not.toHaveBeenCalled();
  });

  it('cancels only the active native request', async ()=>{
    const c=new AbortController();
    let done!: (r:{x:number;y:number})=>void;
    invoke.mockImplementation((cmd:string)=>cmd==='rapfi_move' ? new Promise(resolve=>{done=resolve;}) : Promise.resolve());
    const p=runStoneMove({kind:'gomoku',game:newGomoku()},'rapfi',files,c.signal);
    await vi.waitFor(()=>expect(invoke).toHaveBeenCalledTimes(1));
    const id=invoke.mock.calls[0][1].requestId;
    c.abort();
    expect(invoke).toHaveBeenLastCalledWith('rapfi_cancel',{requestId:id});
    done({x:7,y:7}); await p;
  });

  it('waits for a cancelled background slot without sending an aborted queued search', async ()=>{
    const game={kind:'gomoku',game:newGomoku()} as const;
    const first=new AbortController(), queued=new AbortController();
    let finish!: (r:{x:number;y:number})=>void;
    let calls=0;
    invoke.mockImplementation((command:string)=>{
      if(command==='rapfi_cancel')return Promise.resolve();
      if(++calls===1)return new Promise(resolve=>{finish=resolve;});
      return Promise.resolve({x:7,y:7});
    });
    const p=runStoneMove(game,'rapfi',files,first.signal);
    await vi.waitFor(()=>expect(invoke).toHaveBeenCalledTimes(1));
    const skipped=expect(runStoneMove(game,'rapfi',files,queued.signal)).rejects.toMatchObject({name:'AbortError'});
    queued.abort();
    const foreground=runStoneMove(game,'rapfi',files,new AbortController().signal);
    first.abort();
    expect(invoke.mock.calls.map(([command])=>command)).toEqual(['rapfi_move','rapfi_cancel']);
    finish({x:7,y:7});
    await Promise.all([p,skipped,foreground]);
    expect(invoke.mock.calls.map(([command])=>command)).toEqual(['rapfi_move','rapfi_cancel','rapfi_move']);
  });

  it('normalizes blank/invalid inputs and clamps extraordinary requests', ()=>{
    expect(normalizeNativeStoneSearch({rapfiSeconds:999,goSeconds:NaN,goVisits:1})).toEqual({rapfiSeconds:180,goSeconds:30,goVisits:2});
  });
});
