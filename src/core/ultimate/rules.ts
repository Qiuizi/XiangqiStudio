/** CEL's typed port of Qiuizi/ultimate-tic-tac-toe ff7eb7a.
 * Moves are encoded as 9 * board + cell. First claim is historical state:
 * even two three-in-a-rows on the same mini-board must retain its first owner.
 */
export type Mark='X'|'O';
export type Outcome=Mark|'draw';
export type MatchMode='local'|'computer';
export type Scores=Record<Outcome,number>;
export type Line=readonly number[];
export interface Position {
  readonly cells: ReadonlyArray<Mark|null>;
  readonly owners: ReadonlyArray<Mark|null>;
  readonly lines: ReadonlyArray<Line|null>;
  readonly fill:readonly number[];
  readonly forced:number|null;
  readonly turn:Mark;
  readonly result:Outcome|null;
  readonly macro:Line|null;
  readonly last:number|null;
  readonly ply:number;
}
export const lines:readonly Line[]=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
export const names=['左上','上中','右上','中左','中心','中右','左下','下中','右下'];
export const other=(p:Mark):Mark=>p==='X'?'O':'X';
export const boardOf=(m:number)=>Math.floor(m/9);
export const pointName=(m:number)=>names[boardOf(m)]+'盘 · '+names[m%9]+'格';
export const pointCode=(m:number)=>'ABCDEFGHI'[boardOf(m)]+String(m%9+1);
export function initial():Position{
  return {cells:Array(81).fill(null),owners:Array(9).fill(null),lines:Array(9).fill(null),fill:Array(9).fill(0),
    forced:null,turn:'X',result:null,macro:null,last:null,ply:0};
}
export function legal(p:Position,m:number){
  return !p.result&&Number.isInteger(m)&&m>=0&&m<81&&!p.cells[m]&&(p.forced===null||p.forced===boardOf(m));
}
export function available(p:Position){
  const out:number[]=[];
  if (p.result) return out;
  const from=(p.forced??0)*9, end=p.forced===null?81:from+9;
  for(let m=from;m<end;m++)if(!p.cells[m])out.push(m);
  return out;
}
export function play(p:Position,m:number):Position|null{
  if(!legal(p,m))return null;
  const b=boardOf(m),c=m%9,side=p.turn;
  const cells=p.cells.slice(),owners=p.owners.slice(),winLines=p.lines.slice(),fill=p.fill.slice();
  cells[m]=side;fill[b]++;
  let macro:Line|null=null;
  if(!owners[b]){
    const line=lines.find(row=>row.every(i=>cells[b*9+i]===side));
    if(line){
      winLines[b]=line;
      owners[b]=side;
      macro=lines.find(row=>row.every(i=>owners[i]===side))??null;
    }
  }
  const result=macro?side:p.ply===80?'draw':null;
  return {cells,owners,lines:winLines,fill,turn:result?side:other(side),
    forced:result||fill[c]===9?null:c,result,macro,last:m,ply:p.ply+1};
}
export function historyFrom(moves:unknown):Position[]{
  if(!Array.isArray(moves)||moves.length>81)throw Error('棋谱应包含 0 至 81 步。');
  const history=[initial()];
  for(const m of moves){
    const next=play(history[history.length-1],m);
    if(!next)throw Error('第 '+history.length+' 步不合法。');
    history.push(next);
  }
  return history;
}
export const movesOf=(history:readonly Position[])=>history.slice(1).map(p=>p.last!);
export const recordVersion='cel.ultimate.first-claim/1';
export function decodeRecord(text:string){
  if(text.length>32000)throw Error('棋谱太大。');
  let data;
  try{data=JSON.parse(text)}catch{throw Error('无法读取 JSON 棋谱。')}
  if(data?.format!==recordVersion)throw Error('请选择 CEL 终极井字棋谱。');
  return historyFrom(data.moves);
}
export function undoStep(history:readonly Position[],mode:MatchMode,human:Mark){
  if(history.length<2)return 0;
  let step=history.length-2;
  if(mode==='computer'){
    while(step>=0&&history[step].turn!==human)step--;
    if(step<0)return history.length-1;
  }
  return step;
}
export const zero=():Scores=>({X:0,O:0,draw:0});
export function scoresOf(value:unknown):Scores{
  const out=zero();
  if(!value||typeof value!=='object')return out;
  for(const key of ['X','O','draw'] as const){
    const amount=(value as Scores)[key];
    if(Number.isSafeInteger(amount)&&amount>=0)out[key]=amount;
  }
  return out;
}
export function globalStep(m:number,dx:number,dy:number){
  const b=boardOf(m), c=m%9;
  const x=(b%3)*3+c%3+dx, y=Math.floor(b/3)*3+Math.floor(c/3)+dy;
  if(x<0||x>8||y<0||y>8)return m;
  return 9*(Math.floor(y/3)*3+Math.floor(x/3))+(y%3)*3+x%3;
}
export interface Candidate{square:number;score:number}
export interface Report{depth:number;nodes:number;elapsedMs:number;candidates:Candidate[]}
export const MATE=100000;
export function displayScore(v:number){
  if(Math.abs(v)>MATE-100)return v>0?'X 必胜':'O 必胜';
  return v===0?'均势':(v>0?'X 优 +':'O 优 +')+Math.abs(v);
}
