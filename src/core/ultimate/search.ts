import { Channel, invoke, isTauri } from '@tauri-apps/api/core';
import { historyFrom, legal, type Report } from './rules';

type Reply=Report|{error:string};
let sequence=0;
export function analyze(moves:number[],budgetMs:number,count:number,signal:AbortSignal):Promise<Report>{
  const p=historyFrom(moves)[moves.length],native=isTauri();
  const requestId=Date.now()+'-'+(++sequence);
  return new Promise((resolve,reject)=>{
    let worker:Worker|undefined,timer:ReturnType<typeof setTimeout>|undefined,settled=false;
    let channel:Channel<Reply>|undefined;
    function done(value?:Reply,err?:unknown){
      if(settled)return;
      settled=true;
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      worker?.terminate();
      if(err&&native)void invoke('ultimate_cancel',{requestId}).catch(()=>{});
      if(channel)channel.onmessage=()=>{};
      if(err){reject(err);return;}
      if(!value||'error' in value){reject(Error(value?.error||'分析失败。'));return;}
      if(!(value.depth>0)||!Array.isArray(value.candidates)||!value.candidates.length||value.candidates.length>count||
        value.candidates.some(c=>!c||!legal(p,c.square)||!Number.isFinite(c.score))||
        new Set(value.candidates.map(c=>c.square)).size!==value.candidates.length){
        reject(Error('引擎未返回有效落点。'));return;
      }
      resolve(value);
    }
    function cancel(){done(undefined,new DOMException('已取消','AbortError'))}
    if(signal.aborted){cancel();return;}
    signal.addEventListener('abort',cancel,{once:true});
    timer=setTimeout(()=>done(undefined,Error('计算超时，请重试。')),budgetMs+5000);
    try{
      if(native){
        channel=new Channel<Reply>();
        channel.onmessage=result=>done(result);
        void invoke('ultimate_search',{requestId,moves,budgetMs,count,onResult:channel}).catch(e=>done(undefined,e));
      }else{
        worker=new Worker(new URL('./ultimate.worker.ts',import.meta.url),{type:'module'});
        worker.onmessage=event=>done(event.data);
        worker.onerror=()=>done(undefined,Error('未能启动浏览器计算线程。'));
        worker.postMessage({moves,budgetMs,count});
      }
    }catch(e){done(undefined,e)}
  });
}
