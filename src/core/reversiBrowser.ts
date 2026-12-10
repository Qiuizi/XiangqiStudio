import type { ReversiSearchRequest, ReversiSearchResult } from './reversiSearch';
export function runBrowserReversiAnalysis(request:ReversiSearchRequest,signal:AbortSignal):Promise<ReversiSearchResult>{
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(new DOMException('分析已取消','AbortError'));return;}
    const worker=new Worker(new URL('./reversi.worker.ts',import.meta.url),{type:'module'});
    const timeout=setTimeout(()=>fail(new Error('浏览器分析超时。')),4500);
    function cleanup(){clearTimeout(timeout);worker.terminate();signal.removeEventListener('abort',abort);}
    function fail(error:Error){cleanup();reject(error);}
    function abort(){fail(new DOMException('分析已取消','AbortError'));}
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>fail(new Error('无法启动浏览器分析。'));
    worker.onmessage=({data}:MessageEvent<ReversiSearchResult>)=>{cleanup();resolve(data);};
    worker.postMessage(request);
  });
}
