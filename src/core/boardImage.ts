/** Offline screenshot placement only; review uncertain cells. */
export type BoardImageGame='xiangqi'|'western'|'go'|'gomoku'|'reversi';
export interface BoardPoint{x:number;y:number}
export interface BoardImagePixels{width:number;height:number;data:ArrayLike<number>}
export interface BoardImageTemplate{piece:string;features:readonly number[];foreground?:readonly number[]}
export interface BoardImageOptions{game:BoardImageGame;size?:number;corners?:readonly [BoardPoint,BoardPoint,BoardPoint,BoardPoint];templates?:readonly BoardImageTemplate[]}
export interface BoardImageCell{piece:string|null;confidence:number;uncertain:boolean}
export interface BoardImageResult{columns:number;rows:number;cells:BoardImageCell[][]}
type RGB=[number,number,number]; type Sampler=(x:number,y:number)=>RGB;
const clamp=(v:number,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
const luma=(c:RGB)=>(54*c[0]+183*c[1]+19*c[2])/256;
const chroma=(c:RGB)=>Math.max(...c)-Math.min(...c);
const delta=(a:RGB,b:RGB)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2])/Math.sqrt(3);
const median=(a:number[])=>a.sort((p,q)=>p-q)[Math.floor(a.length/2)];
const typical=(a:RGB[]):RGB=>[median(a.map(c=>c[0])),median(a.map(c=>c[1])),median(a.map(c=>c[2]))];
const samples=Array.from({length:289},(_,i)=>[(i%17-8)*.047,(Math.floor(i/17)-8)*.047] as const);
const cornersRing=[[-.46,-.46],[-.23,-.46],[.23,-.46],[.46,-.46],[-.46,.46],[-.23,.46],[.23,.46],[.46,.46],[-.46,-.23],[-.46,.23],[.46,-.23],[.46,.23]];
function verify(image:BoardImagePixels){if(!Number.isSafeInteger(image.width)||!Number.isSafeInteger(image.height)||Math.min(image.width,image.height)<2||image.data.length!==image.width*image.height*4)throw Error('图像像素无效。');}
function rgb(image:BoardImagePixels,x:number,y:number):RGB{
 x=clamp(x,0,image.width-1); y=clamp(y,0,image.height-1);
 const a=Math.floor(x),b=Math.floor(y),fx=x-a,fy=y-b,u=Math.min(a+1,image.width-1),v=Math.min(b+1,image.height-1);
 const read=(col:number,row:number,i:number)=>{const p=(row*image.width+col)*4,alpha=image.data[p+3]/255;return image.data[p+i]*alpha+255*(1-alpha);};
 const channel=(i:number)=>(read(a,b,i)*(1-fx)+read(u,b,i)*fx)*(1-fy)+(read(a,v,i)*(1-fx)+read(u,v,i)*fx)*fy;
 return [channel(0),channel(1),channel(2)];
}
function describe(sample:Sampler,ring=sample){const outer=cornersRing.map(([x,y])=>ring(x,y)),base=typical(outer),raw=samples.map(([x,y])=>sample(x,y));return {base,noise:median(outer.map(c=>delta(c,base))),raw,features:raw.flatMap(c=>c.map((v,i)=>(v-base[i])/255))};}
export function createBoardImageTemplate(image:BoardImagePixels,piece:string,center:BoardPoint,step:number|{x:number;y:number}):BoardImageTemplate{
 verify(image);const scale=typeof step==='number'?{x:step,y:step}:step;
 if(![center.x,center.y,scale.x,scale.y].every(Number.isFinite)||Math.min(scale.x,scale.y)<8)throw Error('棋子模板尺寸过小。');
 const shape=describe((x,y)=>rgb(image,center.x+x*scale.x,center.y+y*scale.y)); return {piece,features:shape.features,foreground:xqForeground(shape.raw,piece===piece.toUpperCase())};
}
function score(a:readonly number[],b:readonly number[]){let dot=0,aa=0,bb=0;for(let i=0;i<a.length;i++){dot+=a[i]*b[i];aa+=a[i]*a[i];bb+=b[i]*b[i];}return Math.min(aa,bb)<.001?-1:dot/Math.sqrt(aa*bb)-.10*Math.min(2,Math.abs(Math.log(aa/bb)));}
function chess(d:ReturnType<typeof describe>,refs:readonly BoardImageTemplate[]):BoardImageCell{
 const groups=new Map<string,number>();for(const ref of refs){const s=score(d.features,ref.features);if(s>(groups.get(ref.piece)??-1))groups.set(ref.piece,s);}
 const top=[...groups].sort((a,b)=>b[1]-a[1]),primary=top[0]?.[1]??-1,margin=primary-(top[1]?.[1]??0);
 if(primary>=.52&&margin>=.012)return {piece:top[0][0],confidence:clamp(.22+primary*.57+Math.min(.18,margin)),uncertain:primary<.70||margin<.035};
 const other=d.raw.filter((_,i)=>{const [x,y]=samples[i];return Math.abs(x)>.05&&Math.abs(y)>.05&&Math.abs(Math.abs(x)-Math.abs(y))>.05;});
 const measures=other.map(c=>delta(c,d.base)),threshold=Math.max(14,d.noise*2.8),coverage=measures.filter(v=>v>threshold).length/other.length;
 if(coverage<.075&&Math.max(...measures)<threshold*2.7)return {piece:null,confidence:.94-coverage*2,uncertain:false};
 return {piece:primary>=.34?top[0][0]:null,confidence:.34,uncertain:true};
}
function xqForeground(raw:readonly RGB[], light:boolean){return raw.map((c,i)=>{
 const [x,y]=samples[i];if(Math.hypot(x,y)>.32)return 0;
 return light?clamp((c[0]-c[1]-42)/51)*clamp((220-c[1])/55):clamp((149-luma(c))/75);
});}
function xiangqi(d:ReturnType<typeof describe>,refs:readonly BoardImageTemplate[]):BoardImageCell{
 const light=xqForeground(d.raw,true),dark=xqForeground(d.raw,false);
 const interior=d.raw.filter((_,i)=>{const [x,y]=samples[i],rad=Math.hypot(x,y);return rad>=.24&&rad<=.31&&Math.abs(x)>.055&&Math.abs(y)>.055;});
 const inner=luma(typical(interior));
 // A disc is lighter than the bare board and encloses the typographic mark. Thin grid lines do not.
 const rim=d.raw.filter((_,i)=>{const [x,y]=samples[i],rad=Math.hypot(x,y);return rad>=.34&&rad<=.38&&Math.abs(x)>.06&&Math.abs(y)>.06;});
 const evidence=inner-luma(d.base);
 const grouped=new Map<string,number>();
 const v=(vec:readonly number[],x:number,y:number)=>{if(x<0||y<0||x>16||y>16)return 0;return vec[y*17+x];};
 for(const ref of refs){
   if(!ref.foreground)continue;
   const red=ref.piece===ref.piece.toUpperCase(), src=red?light:dark;
   const appearance=score(d.features,ref.features);
   let best=-1;
   for(const dy of [-1,0,1])for(const dx of [-1,0,1]){
     let cross=0,sa=0,sb=0;
     for(let y=2;y<=14;y++)for(let x=2;x<=14;x++){
       const a=v(src,x,y),b=v(ref.foreground,x+dx,y+dy);
       const smooth=.6*b+.1*(v(ref.foreground,x+dx-1,y+dy)+v(ref.foreground,x+dx+1,y+dy)+v(ref.foreground,x+dx,y+dy-1)+v(ref.foreground,x+dx,y+dy+1));
       cross+=a*smooth;sa+=a*a;sb+=smooth*smooth;
     }
     if(sa>.4&&sb>.4)best=Math.max(best,.73*cross/Math.sqrt(sa*sb)+.27*Math.max(-.25,appearance)-.015*(Math.abs(dx)+Math.abs(dy)));
   }
   if(best>(grouped.get(ref.piece)??-1))grouped.set(ref.piece,best);
 }
 const [first,second]=[...grouped].sort((a,b)=>b[1]-a[1]);
 const power=Math.max(light.reduce((a,b)=>a+b,0),dark.reduce((a,b)=>a+b,0));
 if(first&&first[1]>.31&&(evidence>2||inner-luma(typical(rim))>5)&&power>2.5)
   return {piece:first[0],confidence:first[1],uncertain:first[1]<.65||first[1]-(second?.[1]??0)<.06};
 if(evidence<6||power<2.5)return {piece:null,confidence:.87,uncertain:false};
 return {piece:first&&first[1]>.27?first[0]:null,confidence:.3,uncertain:true};
}
function stone(d:ReturnType<typeof describe>):BoardImageCell{
 const central=d.raw.filter((_,i)=>{const [x,y]=samples[i];return Math.hypot(x,y)<=.25&&Math.abs(x)>.04&&Math.abs(y)>.04;});
 const base=luma(d.base),foreground=luma(typical(central));
 const bright=central.filter(c=>luma(c)>base+10||(luma(c)>=184&&chroma(c)+16<chroma(d.base))).length/central.length;
 const dark=central.filter(c=>luma(c)<Math.min(108,base-21)).length/central.length;
 const coverage=central.filter(c=>delta(c,d.base)>Math.max(13,d.noise*2.2)).length/central.length;
 if(dark>=.72&&foreground<108)return {piece:'black',confidence:.63+dark*.30,uncertain:false};
 if(bright>=.66&&foreground>=147)return {piece:'white',confidence:.57+bright*.34,uncertain:false};
 const sector=(radius:number, tolerance:number)=>d.raw.filter((_,i)=>{const [x,y]=samples[i];return Math.abs(Math.hypot(x,y)-radius)<tolerance&&Math.abs(x)>.055&&Math.abs(y)>.055;});
 // Printed move numbers occupy the center; the ring still shows the disc.
 const annulus=sector(.27,.065);
 const annulusDark=annulus.filter(c=>luma(c)<Math.min(115,base-20)).length/annulus.length;
 const annulusLight=annulus.filter(c=>luma(c)>base+11||(luma(c)>=188&&chroma(c)+18<chroma(d.base))).length/annulus.length;
 if(annulusDark>.70)return {piece:'black',confidence:.56+annulusDark*.34,uncertain:false};
 if(annulusLight>.72)return {piece:'white',confidence:.56+annulusLight*.32,uncertain:false};
 if(base>220&&chroma(d.base)<28){
   // On a white diagram, only a near-circular dark outline distinguishes a
   // white stone from an empty square. Require evidence in every quadrant
   // away from the straight grid lines.
   const outline=[[],[],[],[]] as number[][];
   d.raw.forEach((c,i)=>{
     const [x,y]=samples[i], r=Math.hypot(x,y);
     if(r>=.36&&r<=.52&&Math.abs(x)>.09&&Math.abs(y)>.09)outline[(x>0?1:0)+(y>0?2:0)].push(luma(c));
   });
   if(outline.every(v=>v.some(value=>value<base-35))&&annulusDark<.25)
     return {piece:'white',confidence:.66,uncertain:true};
 }
 return coverage<.34?{piece:null,confidence:.93-coverage,uncertain:false}:{piece:null,confidence:.32,uncertain:true};
}
export function recognizeBoardImage(image:BoardImagePixels,options:BoardImageOptions):BoardImageResult{
 verify(image);
 const {game}=options,squares=game==='western'||game==='reversi';
 const columns=game==='xiangqi'?9:squares?8:game==='gomoku'?15:options.size??19;
 const rows=game==='xiangqi'?10:columns;
 if(game==='go'&&![9,13,19].includes(columns))throw Error('围棋只支持 9、13、19 路。');
 const points=options.corners??[{x:0,y:0},{x:image.width-1,y:0},{x:image.width-1,y:image.height-1},{x:0,y:image.height-1}];
 const [a,b,c,d]=points;
 points.forEach((p,i)=>{
  if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x>image.width-1||p.y>image.height-1)throw Error('棋盘四角必须在图片范围内。');
  const q=points[(i+1)%4],r=points[(i+2)%4];
  if((q.x-p.x)*(r.y-q.y)-(q.y-p.y)*(r.x-q.x)<=1)throw Error('请按左上、右上、右下、左下选择棋盘四角。');
  if(Math.hypot(q.x-p.x,q.y-p.y)/(i%2?rows:columns)<7)throw Error('图片分辨率太低，请使用清晰截图。');
 });
 const dx1=b.x-c.x,dx2=d.x-c.x,dy1=b.y-c.y,dy2=d.y-c.y,dx3=a.x-b.x+c.x-d.x,dy3=a.y-b.y+c.y-d.y;
 const det=dx1*dy2-dx2*dy1,g=(dx3*dy2-dx2*dy3)/det,h=(dx1*dy3-dx3*dy1)/det;
 const refs=(options.templates??[]).filter(t=>t.features.length===samples.length*3&&(game==='western'?/^[prnbqk]$/i:/^[prnbakc]$/i).test(t.piece));
 const shift=squares ? .5:0,m=columns-(squares?0:1),n=rows-(squares?0:1);
 const build=(ox:number,oy:number)=>Array.from({length:rows},(_,r)=>Array.from({length:columns},(_,f)=>{
  const sample=(x:number,y:number)=>{
   const u=(f+shift+x+ox)/m,v=(r+shift+y+oy)/n,w=1+g*u+h*v;
   return rgb(image,(a.x+(b.x-a.x+g*b.x)*u+(d.x-a.x+h*d.x)*v)/w,(a.y+(b.y-a.y+g*b.y)*u+(d.y-a.y+h*d.y)*v)/w);
  };
  const description=describe(sample,(x,y)=>sample(!squares&&f===0?Math.abs(x):!squares&&f===columns-1?-Math.abs(x):x,
    !squares&&r===0?Math.abs(y):!squares&&r===rows-1?-Math.abs(y):y));
  return game==='xiangqi'?xiangqi(description,refs):game==='western'?chess(description,refs):stone(description);
 }));
 let cells=build(0,0);
 if(game==='xiangqi'&&refs.length){
   // A click on a scaled preview can be off by a few pixels. Use the same
   // tiny translation for the whole grid (never snap individual pieces).
   const quality=(grid:BoardImageCell[][])=>{
     const found=grid.flat().filter(c=>c.piece);
     const kings=found.filter(c=>c.piece==='K').length, gener=found.filter(c=>c.piece==='k').length;
     return found.reduce((total,c)=>total+Math.max(-.5,c.confidence-.38),0)
       -Math.abs(kings-1)*.35-Math.abs(gener-1)*.35-Math.max(0,found.length-32)*.5;
   };
   let best=quality(cells);
   for(const dx of [.055,-.055])for(const dy of [0,.055,-.055]){
     const next=build(dx,dy), merit=quality(next)-.08;
     if(merit>best){best=merit;cells=next;}
   }
   for(const dy of [.055,-.055]){
     const next=build(0,dy), merit=quality(next)-.05;
     if(merit>best){best=merit;cells=next;}
   }
 }
 return {columns,rows,cells};
}
