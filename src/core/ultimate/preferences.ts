import { ref, watch } from 'vue';
export const levels=[
  {id:'normal',label:'普通',ms:120},
  {id:'hard',label:'困难',ms:500},
  {id:'expert',label:'专家',ms:1800},
] as const;
function read(key:string){
  try{return localStorage.getItem(key)}catch{return null}
}
const key='cel.ultimate.level';
export const difficulty=ref(levels.find(l=>l.id===read(key))?.id??'hard');
watch(difficulty,d=>{try{localStorage.setItem(key,d)}catch{/* preference only */}});
