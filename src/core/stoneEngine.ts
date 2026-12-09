import { invoke } from '@tauri-apps/api/core';
import type { GomokuState } from './gomoku';
import type { GoState } from './go';
import type { BotReply, BotRequest, StoneCandidate, StonePoint, StoneSession } from './stoneBot.worker';
export type StoneEngine = 'builtIn'|'rapfi'|'katago'|'wasmRapfi';
export const engineNames: Record<StoneEngine,string> = {
  builtIn:'内置分析', rapfi:'Rapfi（桌面）', katago:'KataGo（桌面）', wasmRapfi:'Rapfi（浏览器）',
};
export type EngineFiles = { executable:string; model:string; config:string };
let serial=0;

function askWorker(session:StoneSession, purpose:'move'|'analysis', id:number, signal:AbortSignal):Promise<BotReply>{
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./stoneBot.worker.ts',import.meta.url),{type:'module'});
    const timeoutId=window.setTimeout(()=>fail(new Error('内置引擎计算超时。')),12000);
    function cleanup(){clearTimeout(timeoutId);worker.terminate();signal.removeEventListener('abort',abort);}
    function fail(e:Error){cleanup();reject(e);}
    function abort(){fail(new DOMException('已取消','AbortError'));}
    if(signal.aborted){abort();return;}
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>fail(new Error('无法运行内置引擎。'));
    worker.onmessage=(event:MessageEvent<BotReply>)=>{
      if(event.data.id!==id)return;
      if(event.data.failed){fail(new Error('内置引擎未完成计算。'));return;}
      cleanup();resolve(event.data);
    };
    try{worker.postMessage({id,session,purpose} satisfies BotRequest);}
    catch(error){fail(new Error(String(error)));}
  });
}
async function native<T>(command:string, cancel:string, params:Record<string,unknown>, id:number, signal:AbortSignal):Promise<T>{
  if(signal.aborted)throw new DOMException('已取消','AbortError');
  const abort=()=>{void invoke(cancel,{requestId:id}).catch(()=>{});};
  signal.addEventListener('abort',abort,{once:true});
  try { return await invoke<T>(command,{...params,requestId:id}); }
  finally{signal.removeEventListener('abort',abort);}
}
async function askRapfi(game:GomokuState, source:StoneEngine, files:EngineFiles, id:number, signal:AbortSignal):Promise<StonePoint>{
  if(source==='wasmRapfi'){
    const {requestRapfiMove}=await import('./gomokuRapfi');
    return requestRapfiMove(game,{signal,timeMs:800});
  }
  if(!files.executable.trim())throw new Error('先填写 Rapfi 可执行文件的绝对路径。');
  return native('rapfi_move','rapfi_cancel',{executable:files.executable,moves:game.history},id,signal);
}
async function askKataGo(game:GoState, files:EngineFiles, id:number, signal:AbortSignal):Promise<StoneCandidate[]>{
  if(!files.executable.trim()||!files.model.trim()||!files.config.trim())throw new Error('先填写 KataGo 程序、模型和分析配置的绝对路径。');
  const result=await native<{candidates:StoneCandidate[]}>('katago_analyze','katago_cancel',{
    enginePath:files.executable, modelPath:files.model, configPath:files.config,
    boardSize:game.size,moves:game.moves,maxVisits:90,
  },id,signal);
  return result.candidates;
}
export async function runStoneAnalysis(session:StoneSession,engine:StoneEngine,files:EngineFiles,signal:AbortSignal):Promise<StoneCandidate[]>{
  const id=++serial;
  if(session.kind==='gomoku'&&(engine==='rapfi'||engine==='wasmRapfi'))return [await askRapfi(session.game,engine,files,id,signal)];
  if(session.kind==='go'&&engine==='katago')return askKataGo(session.game,files,id,signal);
  if(engine!=='builtIn')throw new Error('这个引擎不适用于当前棋种。');
  return (await askWorker(session,'analysis',id,signal)).candidates??[];
}
export async function runStoneMove(session:StoneSession,engine:StoneEngine,files:EngineFiles,signal:AbortSignal):Promise<StonePoint|null>{
  if(engine==='builtIn')return (await askWorker(session,'move',++serial,signal)).move;
  const best=(await runStoneAnalysis(session,engine,files,signal))[0];
  if(!best)throw new Error('引擎未返回走法。');
  if(best.x===null || best.y===null){if(session.kind==='go')return null;throw new Error('五子棋引擎没有返回可落子坐标。');}
  return {x:best.x,y:best.y};
}
