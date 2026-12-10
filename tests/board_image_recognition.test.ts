import { describe, expect, it } from 'vitest';
import { createBoardImageTemplate, recognizeBoardImage, type BoardImageGame, type BoardImagePixels } from '../src/core/boardImage';

const make=(w:number,h:number, color:(x:number,y:number)=>[number,number,number]):BoardImagePixels=>{
 const data=new Uint8ClampedArray(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set([...color(x,y),255],(y*w+x)*4);
 return {width:w,height:h,data};
};
const wood:[number,number,number]=[223,191,141], black:[number,number,number]=[31,33,30], white:[number,number,number]=[247,245,240];
describe('local board screenshot scan',()=>{
 it.each([['go',9],['go',13],['go',19],['gomoku',15],['reversi',8]] as [BoardImageGame,number][])('recognizes %s %i without confusing star points', (game,n)=>{
  const square=game==='reversi',start=14,end=start+(square?n:n-1)*28,step=(end-start)/(square?n:n-1),mid=(square?step/2:0)+start;
  const im=make(end+15,end+15,(x,y)=>{
   if(Math.hypot(x-mid-step*2,y-mid-step*2)<10)return black;
   if(Math.hypot(x-mid-step*4,y-mid-step*3)<10)return white;
   if(Math.hypot(x-mid-step*6,y-mid-step*6)<2)return black;
   return wood;
  });
  const {cells}=recognizeBoardImage(im,{game,size:n,corners:[{x:start,y:start},{x:end,y:start},{x:end,y:end},{x:start,y:end}]});
  expect(cells.flat().filter(c=>c.piece).map(c=>c.piece)).toEqual(['black','white']);
  expect(cells[2][2].piece).toBe('black');expect(cells[3][4].piece).toBe('white');expect(cells[6][6].piece).toBeNull();
 });
 it('matches a Western mark against a local template',()=>{
   const marks=(x:number,y:number)=>Math.abs(x)<4&&Math.abs(y)<12||Math.abs(x)<10&&y>4&&y<8;
   const template=make(44,44,(x,y)=>marks(x-22,y-22)?black:wood);
   const image=make(352,352,(x,y)=>marks(x-66,y-110)?black:wood);
   const refs=[createBoardImageTemplate(template,'k',{x:22,y:22},44)];
   const {cells}=recognizeBoardImage(image,{game:'western',templates:refs});
   expect(cells[2][1].piece).toBe('k');expect(cells.flat().filter(c=>c.piece)).toHaveLength(1);
 });
 it('rejects an inverted four-point selection',()=>{
  const im=make(100,100,()=>wood);
  expect(()=>recognizeBoardImage(im,{game:'go',size:9,corners:[{x:0,y:0},{x:0,y:99},{x:99,y:99},{x:99,y:0}]})).toThrow('棋盘四角');
 });
});
