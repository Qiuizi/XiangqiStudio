import { analyzeGo, chooseGoMove, type GoState } from './go';
import { analyzeGomoku, chooseGomokuMove, type GomokuState } from './gomoku';
export type StoneSession = { kind:'go'; game:GoState } | { kind:'gomoku'; game:GomokuState };
export type StonePoint = {x:number;y:number};
export type StoneCandidate = {x:number|null;y:number|null;score?:number;winrate?:number;visits?:number;scoreLead?:number;depth?:number;line?:StonePoint[];perspective?:'black'|'white'};
export type BotRequest = { id:number; session:StoneSession; purpose?:'move'|'analysis' };
export type BotReply = { id:number; move:StonePoint|null; candidates?:StoneCandidate[]; failed?:boolean };
self.addEventListener('message',(event:MessageEvent<BotRequest>)=>{
  const { id, session, purpose }=event.data;
  try {
    if (purpose === 'analysis') {
      const candidates=session.kind==='go'?analyzeGo(session.game,5):analyzeGomoku(session.game).slice(0,5);
      self.postMessage({id,move:null,candidates} satisfies BotReply);
    } else {
      const move=session.kind==='go'?chooseGoMove(session.game):chooseGomokuMove(session.game);
      self.postMessage({id,move} satisfies BotReply);
    }
  } catch { self.postMessage({id,move:null,failed:true} satisfies BotReply); }
});
