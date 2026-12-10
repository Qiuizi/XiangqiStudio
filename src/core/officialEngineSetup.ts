import { invoke } from '@tauri-apps/api/core';
import { Chess } from 'chess.js';
import { reactive } from 'vue';
import { XiangqiBoard } from './chess/board';
import { formatEngineGuide } from './chess/moveGuide';
import { newGomoku, playGomoku } from './gomoku';
import { newGo, playGo } from './go';
import { createReversi, reversiMoves, reversiCoordinate } from './reversi';
import { runStoneAnalysisReport, type EngineFiles } from './stoneEngine';
import { runNativeReversiAnalysis } from './reversiEngine';
import { useEngineSettingsStore } from '../stores/engineSettingsStore';
import { useReversiEngineSettings, useStoneEngineSettings, useWesternEngineSettings, type EngineGameId } from '../stores/gameEnginePreferences';

export type OfficialEnginePlan = {name:string;version:string;downloadBytes:number;compatible:boolean;existing:EngineFiles|null};
type SetupState={stage:''|'download'|'probe';message:string;error:boolean;verifiedPath:string};
const allStates=new Map<EngineGameId,SetupState>();
export function setupState(game:EngineGameId) {
  if(!allStates.has(game))allStates.set(game,reactive({stage:'',message:'',error:false,verifiedPath:''} as SetupState));
  return allStates.get(game)!;
}
const simple = (executable:string):EngineFiles => ({executable,model:'',config:''});
export function configuredEngine(game:EngineGameId):EngineFiles|null {
  let files:EngineFiles;
  switch(game){
    case 'game':files=simple(useEngineSettingsStore().configuredEnginePath);break;
    case 'westernChess':files=simple(useWesternEngineSettings(true).executable.value);break;
    case 'reversi':files=simple(useReversiEngineSettings(true).nativePath.value);break;
    default:files=useStoneEngineSettings(game,true).files.value;
  }
  return files.executable.trim()&&(game!=='go'||files.model.trim()&&files.config.trim()) ? {...files} : null;
}

export function readEnginePlan(game:EngineGameId):Promise<OfficialEnginePlan>{
  return invoke('engine_setup_plan',{game});
}

export async function probeEngine(game:EngineGameId,files:EngineFiles):Promise<string>{
  const signal=AbortSignal.timeout(100_000);
  const executable=files.executable.trim().replace(/^"|"$/g,'');
  if(game==='game'||game==='westernChess'){
    const move=await invoke<string>('engine_setup_probe_uci',{game,executable});
    if(game==='game' ? !formatEngineGuide(new XiangqiBoard(),move) :
      !(new Chess().moves({verbose:true}).some(m=>m.from+m.to+(m.promotion??'')===move))) throw Error('引擎返回的走法不合法。');
    return move;
  }
  if(game==='reversi'){
    const board=createReversi();
    const result=await runNativeReversiAnalysis(board.board,board.turn,executable,5,signal,15_000);
    if(result.move===null||!reversiMoves(board.board,board.turn).some(m=>m.index===result.move))throw Error('引擎未返回合法走法。');
    return reversiCoordinate(result.move);
  }
  if(game==='go'){
    const board=playGo(newGo(9),4,4);
    if(!board)throw Error('无法准备围棋测试局面。');
    const result=await runStoneAnalysisReport({kind:'go',game:board},'katago',files,signal,{goSeconds:6,goVisits:8});
    const move=result.candidates.find(m=>m.x!==null&&m.y!==null&&!!playGo(board,m.x,m.y));
    if(!move)throw Error('KataGo 没有返回合法落点。');
    return String.fromCharCode(65+move.x!)+(9-move.y!);
  }
  const first=playGomoku(newGomoku(),7,7);
  if(!first)throw Error('无法准备五子棋测试局面。');
  const result=await runStoneAnalysisReport({kind:'gomoku',game:first},'rapfi',files,signal,{rapfiSeconds:1});
  const move=result.candidates.find(m=>m.x!==null&&m.y!==null&&!!playGomoku(first,m.x,m.y));
  if(!move)throw Error('Rapfi 没有返回合法落点。');
  return String.fromCharCode(65+move.x!)+(15-move.y!);
}

export async function configureEngine(game:EngineGameId,existing:EngineFiles|null,acceptPikafishTerms:boolean,localFallback:EngineFiles|null=null){
  const state=setupState(game);
  if(state.stage)return false;
  state.error=false;state.message='';state.verifiedPath='';
  state.stage=existing?'probe':'download';
  try{
    let files=existing??await invoke<EngineFiles>('engine_setup_install',{game,acceptPikafishTerms});
    state.stage='probe';
    let move:string;
    try { move=await probeEngine(game,files); }
    catch (error) {
      if(!existing || !localFallback ||
        (files.executable===localFallback.executable && files.model===localFallback.model && files.config===localFallback.config)) throw error;
      // Only retry a discovered local installation; never download implicitly.
      files=localFallback;
      move=await probeEngine(game,files);
    }
    // Update persisted preferences only after an actual native legal move.
    if(game==='game'){
      const settings=useEngineSettingsStore();
      if(!await settings.usePikafishBinary(files.executable))throw Error(settings.lastError||'原配置没有更改。');
    }else if(game==='westernChess'){
      const prefs=useWesternEngineSettings(true);
      prefs.executable.value=files.executable;
      prefs.analysisEngine.value='native';prefs.trendSource.value='native';
    }else if(game==='reversi'){
      const prefs=useReversiEngineSettings(true);
      prefs.nativePath.value=files.executable;prefs.source.value='egaroucid';
    }else{
      const prefs=useStoneEngineSettings(game,true);
      prefs.files.value=files;prefs.engine.value=game==='go'?'katago':'rapfi';
    }
    state.verifiedPath=files.executable;state.message='已就绪 · 测试走法 '+move;
    return true;
  }catch(e){
    state.message=e instanceof Error?e.message:String(e);state.error=true;return false;
  }finally{state.stage='';}
}
