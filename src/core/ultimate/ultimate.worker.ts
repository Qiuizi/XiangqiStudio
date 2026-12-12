import { browserSearch } from './browser';
import { historyFrom } from './rules';
self.onmessage=({data})=>{
  try{
    const h=historyFrom(data.moves);
    self.postMessage(browserSearch(h[h.length-1],data.budgetMs,data.count));
  } catch(e){self.postMessage({error:String(e)})}
};
