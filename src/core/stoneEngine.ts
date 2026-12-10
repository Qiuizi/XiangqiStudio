import { invoke } from '@tauri-apps/api/core';
import type { GomokuState } from './gomoku';
import type { GoState } from './go';
import type { BotReply, BotRequest, StoneCandidate, StonePoint, StoneSession } from './stoneBot.worker';
export type StoneEngine = 'builtIn'|'rapfi'|'katago'|'wasmRapfi';
export const engineNames: Record<StoneEngine,string> = {
  builtIn:'内置分析', rapfi:'Rapfi（桌面）', katago:'KataGo（桌面）', wasmRapfi:'Rapfi（浏览器）',
};
export type EngineFiles = { executable:string; model:string; config:string };
export type NativeStoneSearch = { rapfiSeconds:number; goSeconds:number; goVisits:number };
export type StoneAnalysisReport = { candidates:StoneCandidate[]; rootWinrate?:number; rootVisits?:number };
export const nativeStoneDefaults: NativeStoneSearch = {rapfiSeconds:10,goSeconds:30,goVisits:1600};
function inRange(value:unknown, low:number, high:number, fallback:number):number {
  return typeof value==='number' && Number.isFinite(value) ? Math.max(low,Math.min(high,Math.floor(value))) : fallback;
}
export function normalizeNativeStoneSearch(value:Partial<NativeStoneSearch>={}):NativeStoneSearch {
  return {
    rapfiSeconds:inRange(value.rapfiSeconds,1,180,nativeStoneDefaults.rapfiSeconds),
    goSeconds:inRange(value.goSeconds,1,300,nativeStoneDefaults.goSeconds),
    goVisits:inRange(value.goVisits,2,1000000,nativeStoneDefaults.goVisits),
  };
}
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
// Rapfi and KataGo each own a single native slot. Wait for the cancelled
// search to release it before a higher-priority manual or bot request starts.
const nativeQueue = new Map<string, Promise<unknown>>();
function native<T>(command:string, cancel:string, params:Record<string,unknown>, id:number, signal:AbortSignal):Promise<T>{
  const result=(nativeQueue.get(cancel)??Promise.resolve()).then(async()=>{
    if(signal.aborted)throw new DOMException('已取消','AbortError');
    const abort=()=>{void invoke(cancel,{requestId:id}).catch(()=>{});};
    signal.addEventListener('abort',abort,{once:true});
    try { return await invoke<T>(command,{...params,requestId:id}); }
    finally{signal.removeEventListener('abort',abort);}
  });
  const settled=result.catch(()=>{});
  nativeQueue.set(cancel,settled);
  void settled.then(()=>{if(nativeQueue.get(cancel)===settled)nativeQueue.delete(cancel);});
  return result;
}
async function askRapfi(game:GomokuState, source:StoneEngine, files:EngineFiles, id:number, signal:AbortSignal, search:NativeStoneSearch):Promise<StonePoint>{
  if(source==='wasmRapfi'){
    const {requestRapfiMove}=await import('./gomokuRapfi');
    return requestRapfiMove(game,{signal,timeMs:800});
  }
  if(!files.executable.trim())throw new Error('先填写 Rapfi 可执行文件的绝对路径。');
  return native('rapfi_move','rapfi_cancel',{executable:files.executable,moves:game.history,limits:{moveTimeMs:search.rapfiSeconds*1000}},id,signal);
}
async function analyzeRapfi(game:GomokuState,files:EngineFiles,id:number,signal:AbortSignal,search:NativeStoneSearch):Promise<StoneCandidate[]>{
  if(!files.executable.trim())throw new Error('先填写 Rapfi 可执行文件的绝对路径。');
  const result=await native<{bestMove:StonePoint;candidates:StoneCandidate[];perspective:'black'|'white'}>(
    'rapfi_analyze','rapfi_cancel',
    {executable:files.executable,moves:game.history,limits:{moveTimeMs:search.rapfiSeconds*1000},multiPv:3},id,signal);
  return result.candidates.length ? result.candidates.map(row=>({...row,perspective:result.perspective})) : [result.bestMove];
}
async function askKataGo(game:GoState, files:EngineFiles, id:number, signal:AbortSignal, search:NativeStoneSearch):Promise<StoneAnalysisReport>{
  if(!files.executable.trim()||!files.model.trim()||!files.config.trim())throw new Error('先填写 KataGo 程序、模型和分析配置的绝对路径。');
  return native<StoneAnalysisReport>('katago_analyze','katago_cancel',{
    enginePath:files.executable, modelPath:files.model, configPath:files.config,
    boardSize:game.size,moves:game.moves,maxVisits:search.goVisits,
    options:{mode:'engineConfig',maxTimeSeconds:search.goSeconds},
  },id,signal);
}
export async function runStoneAnalysisReport(session:StoneSession,engine:StoneEngine,files:EngineFiles,signal:AbortSignal, parameters:Partial<NativeStoneSearch>={}):Promise<StoneAnalysisReport>{
  const id=++serial,search=normalizeNativeStoneSearch(parameters);
  if(session.kind==='gomoku'&&engine==='rapfi')return {candidates:await analyzeRapfi(session.game,files,id,signal,search)};
  if(session.kind==='gomoku'&&engine==='wasmRapfi')return {candidates:[await askRapfi(session.game,engine,files,id,signal,search)]};
  if(session.kind==='go'&&engine==='katago')return askKataGo(session.game,files,id,signal,search);
  if(engine!=='builtIn')throw new Error('这个引擎不适用于当前棋种。');
  return {candidates:(await askWorker(session,'analysis',id,signal)).candidates??[]};
}
export async function runStoneAnalysis(session:StoneSession,engine:StoneEngine,files:EngineFiles,signal:AbortSignal, parameters:Partial<NativeStoneSearch>={}):Promise<StoneCandidate[]>{
  return (await runStoneAnalysisReport(session,engine,files,signal,parameters)).candidates;
}
export async function runStoneMove(session:StoneSession,engine:StoneEngine,files:EngineFiles,signal:AbortSignal, search:Partial<NativeStoneSearch>={}):Promise<StonePoint|null>{
  if(engine==='builtIn')return (await askWorker(session,'move',++serial,signal)).move;
  if(session.kind==='gomoku'&&engine==='rapfi')return askRapfi(session.game,engine,files,++serial,signal,normalizeNativeStoneSearch(search));
  const best=(await runStoneAnalysis(session,engine,files,signal,search))[0];
  if(!best)throw new Error('引擎未返回走法。');
  if(best.x===null || best.y===null){if(session.kind==='go')return null;throw new Error('五子棋引擎没有返回可落子坐标。');}
  return {x:best.x,y:best.y};
}
