import { chooseGoMove, type GoState } from './go';
import { chooseGomokuMove, type GomokuState } from './gomoku';
export type StoneSession = { kind:'go'; game:GoState } | { kind:'gomoku'; game:GomokuState };
export type BotRequest = { id:number; session:StoneSession };
export type BotReply = { id:number; move:{x:number;y:number}|null; failed?:boolean };
self.addEventListener('message',(event:MessageEvent<BotRequest>)=>{
  const { id, session }=event.data;
  try {
    const move=session.kind==='go'?chooseGoMove(session.game):chooseGomokuMove(session.game);
    self.postMessage({id,move} satisfies BotReply);
  } catch { self.postMessage({id,move:null,failed:true} satisfies BotReply); }
});
