<template>
  <svg viewBox="0 0 184 112" aria-hidden="true" focusable="false" class="motif">
    <g v-if="kind === 'game'" transform="translate(52 11)">
      <rect x="-7" y="-7" width="94" height="104" rx="5" class="chinese-wood"/>
      <path d="M0 0h80v90H0z M0 10h80M0 20h80M0 30h80M0 40h80M0 50h80M0 60h80M0 70h80M0 80h80
        M10 0v40m0 10v40 M20 0v40m0 10v40 M30 0v40m0 10v40 M40 0v40m0 10v40
        M50 0v40m0 10v40 M60 0v40m0 10v40 M70 0v40m0 10v40 M30 0l20 20m0-20L30 20m0 50 20 20m0-20L30 90"
        class="wood-line"/>
      <text x="21" y="45" class="river">楚河</text><text x="60" y="45" class="river">漢界</text>
      <g v-for="piece in xiangqi" :key="piece.key" :transform="`translate(${piece.x * 10} ${piece.y * 10})`"
        class="xiangqi-piece" :class="piece.side">
        <circle r="4.25"/><text y=".13">{{ piece.glyph }}</text>
      </g>
    </g>

    <g v-else-if="kind === 'westernChess'" transform="translate(52 16)">
      <defs>
        <g :id="id+'-p'"><circle cx="24" cy="13" r="7"/><path d="M19 20h10c-1 7 2 11 6 15l-1 6H14l-1-6c4-4 7-8 6-15z"/></g>
        <path :id="id+'-r'" d="M12 9h6v6h3V9h6v6h3V9h6v11l-4 4v8l4 4-1 5H13l-1-5 4-4v-8l-4-4z"/>
        <path :id="id+'-n'" d="m19 11 2-6 5 5c8 1 12 7 12 14v17H12l1-7c2-7 9-10 14-13l-4-2-7 6-7-2 2-6z"/>
        <path :id="id+'-b'" d="M24 5c5 5 11 12 11 19 0 3-3 6-6 7l6 7-1 3H14l-1-3 6-7c-3-1-6-4-6-7 0-7 6-14 11-19z"/>
        <path :id="id+'-q'" d="m8 14 9 7 7-12 7 12 9-7-5 15-3 4 4 4-2 4H14l-2-4 4-4-3-4z"/>
        <path :id="id+'-k'" d="M22 5h4v4h5v4h-5v6c6-4 13-2 13 4 0 4-4 8-8 10l4 4-1 4H14l-1-4 4-4c-4-2-8-6-8-10 0-6 7-8 13-4v-6h-5V9h5z"/>
      </defs>
      <rect x="-4" y="-4" width="88" height="88" rx="5" class="western-rim"/>
      <rect width="80" height="80" class="western-light"/>
      <path v-for="row in 8" :key="row" :d="tiles(row-1)" class="western-dark"/>
      <use v-for="piece in western" :key="piece.key" :href="'#'+id+'-'+piece.glyph" :class="piece.side"
        class="western-piece" :transform="`translate(${piece.x * 10 + .9} ${piece.y * 10 + .9}) scale(.171)`"/>
    </g>

    <g v-else-if="kind === 'gomoku'" transform="translate(52 16)">
      <rect x="-5" y="-5" width="90" height="90" rx="4" class="stone-wood"/>
      <path :d="rules(15,80/14)" class="wood-line dense"/>
      <circle v-for="[x,y] in gomokuStars" :key="x+'-'+y" :cx="x*80/14" :cy="y*80/14" r="1" class="star"/>
      <circle v-for="([x,y],i) in gomoku" :key="x+'-'+y" :cx="x*80/14" :cy="y*80/14" r="2.54" :class="i%2?'ivory':'deep'"/>
    </g>
    <g v-else-if="kind === 'ultimate'" transform="translate(49 13)" fill="none">
      <rect width="86" height="86" rx="4" fill="#f7f2e4"/>
      <g v-for="n in 9" :key="n" :transform="'translate('+(3+((n-1)%3)*27.5)+' '+(3+Math.floor((n-1)/3)*27.5)+')'">
        <rect width="25" height="25" rx="2.5" :fill="n===6?'#c1dfd1':'#eee8d7'" :stroke="n===6?'#226450':'#c9c2ac'" stroke-width=".65"/>
        <path d="M8.33 1v23M16.66 1v23M1 8.33h23M1 16.66h23" stroke="#a2a694" stroke-width=".36"/>
        <path v-if="n%2" d="M2 2l4.3 4.3M2 6.3 6.3 2M10 10l5 5M10 15l5-5" stroke="#1b5e4a" stroke-width="1.55" stroke-linecap="round"/>
        <circle v-if="n!==1 && n!==3" :cx="n%2?20.8:12.5" :cy="n%2?4.2:12.5" r="2.6" stroke="#b45432" stroke-width="1.45"/>
      </g>
    </g>
    <g v-else-if="kind === 'reversi'" transform="translate(52 16)">
      <rect x="-4" y="-4" width="88" height="88" rx="4" class="reversi-outer"/>
      <rect width="80" height="80" rx="1" fill="#3d7562"/>
      <path :d="rules(9,10)" class="reversi-grid"/>
      <circle cx="35" cy="35" r="4" class="ivory"/><circle cx="45" cy="45" r="4" class="ivory"/>
      <circle cx="45" cy="35" r="4" class="deep"/><circle cx="35" cy="45" r="4" class="deep"/>
    </g>
    <g v-else transform="translate(52 16)">
      <rect x="-5" y="-5" width="90" height="90" rx="4" class="stone-wood"/>
      <path :d="rules(9,10)" class="wood-line"/>
      <circle v-for="[x,y] in goStars" :key="x+'-'+y" :cx="x*10" :cy="y*10" r="1.45" class="star"/>
      <circle v-for="([x,y],i) in go" :key="x+'-'+y" :cx="x*10" :cy="y*10" r="4.4" :class="i%2?'ivory':'deep'"/>
    </g>
  </svg>
</template>

<script setup lang="ts">
import { useId } from 'vue';
import type { AppView } from '../../core/appView';
defineProps<{kind:AppView}>();
const id=useId();
const xiangqi=(['black','red'] as const).flatMap(side=>{
  const [home,cannon,foot]=side==='black'?[0,2,3]:[9,7,6];
  const glyphs=side==='black'?'車馬象士將士象馬車':'俥傌相仕帥仕相傌俥';
  const rack=Array.from(glyphs,(glyph,x)=>({x,y:home,glyph}));
  const cannons=[1,7].map(x=>({x,y:cannon,glyph:side==='black'?'砲':'炮'}));
  const pawns=[0,2,4,6,8].map(x=>({x,y:foot,glyph:side==='black'?'卒':'兵'}));
  return [...rack,...cannons,...pawns].map(piece=>({...piece,side,key:`${piece.x}-${piece.y}`}));
});
const western=(['black','white'] as const).flatMap(side=>{
  const [home,pawn]=side==='black'?[0,1]:[7,6];
  return ['rnbqkbnr','pppppppp'].flatMap((row,i)=>Array.from(row,(glyph,x)=>{
    const y=i?pawn:home;
    return {side,glyph,x,y,key:`${x}-${y}`};
  }));
});
const gomoku=[[7,7],[8,7],[7,8],[7,6],[6,7],[6,8],[8,8],[8,6]];
const gomokuStars=[[3,3],[11,3],[7,7],[3,11],[11,11]];
const go=[[2,2],[6,6],[6,2],[2,6],[3,2],[2,4],[5,3],[3,6],[3,3],[4,6]];
const goStars=[[2,2],[6,2],[4,4],[2,6],[6,6]];
function rules(n:number,step:number){
  return Array.from({length:n},(_,i)=>`M${i*step} 0v80M0 ${i*step}h80`).join('');
}
function tiles(row:number){
  return Array.from({length:4},(_,i)=>`M${(2*i+(row%2===0?1:0))*10} ${row*10}h10v10h-10z`).join('');
}
</script>

<style scoped>
.motif{display:block;width:100%;height:auto}
.chinese-wood{fill:#dfbc8b;stroke:#aa8258;stroke-width:.8}
.stone-wood{fill:#dec39a;stroke:#ad875f;stroke-width:.7}
.wood-line{fill:none;stroke:#725637;stroke-width:.58}.wood-line.dense{stroke-width:.44}
.river{fill:#685033;font-size:5.2px;font-weight:650;letter-spacing:.7px}
.river,.xiangqi-piece text{dominant-baseline:central;text-anchor:middle}
.xiangqi-piece circle{fill:#f1d9aa;stroke-width:.76}.xiangqi-piece text{font-size:5.4px;font-weight:760;pointer-events:none}
.xiangqi-piece.black{fill:#312921;stroke:#4e3926}.xiangqi-piece.red{fill:#982f24;stroke:#8a4733}.xiangqi-piece text{stroke:none}
.western-rim{fill:#695646}.western-light{fill:#ead1a9}.western-dark{fill:#8b6247}
.western-piece{stroke-width:2;stroke:#191712;stroke-linejoin:round;fill:#26231d}
.western-piece.white{stroke:#765634;fill:#fff2cd}
.star{fill:#6f5133}.ivory{fill:#faf5e8;stroke:#6b6e5f;stroke-width:.58}.deep{fill:#25332e;stroke:#151f1c;stroke-width:.46}
.reversi-outer{fill:#173c33}.reversi-grid{fill:none;stroke:#1d4d3e;stroke-width:.59}
</style>
