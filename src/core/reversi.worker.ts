import { searchReversi, type ReversiSearchRequest } from './reversiSearch';
const worker = self as unknown as { onmessage:(event:MessageEvent<ReversiSearchRequest>)=>void; postMessage(data:unknown):void };
worker.onmessage = ({data}) => worker.postMessage(searchReversi(data));
