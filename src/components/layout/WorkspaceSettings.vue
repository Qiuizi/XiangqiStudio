<template>
  <dialog ref="dialog" class="settings" :class="{ 'browser-settings': !desktop }" aria-labelledby="workspace-settings-title" @cancel.prevent="$emit('close')">
    <header class="settings-header">
      <h2 id="workspace-settings-title">设置</h2>
      <button type="button" class="close" aria-label="关闭设置" autofocus @click="$emit('close')"><X :size="18" /></button>
    </header>
    <div class="settings-shell">
      <aside class="settings-sidebar">
        <h3 id="workspace-engine-title">棋类引擎</h3>
        <div class="game-list" role="group" aria-label="选择棋种">
          <button v-for="row in gameEntries" :key="row.view" type="button"
            :aria-pressed="row.view === selected" @click="selectEngine(row.view)"><GameMark :kind="row.view"/>{{ row.name }}</button>
        </div>
        <label class="setting-line"><span>落子和对局音效</span><input type="checkbox" :checked="!muted" @change="setAudio"/></label>
      </aside>
      <section ref="panel" class="settings-body" aria-labelledby="workspace-selected-title" tabindex="0">
        <div class="engine-heading">
          <div><h3 id="workspace-selected-title">{{ currentGameName }}</h3><p>{{ currentEngineName }}</p></div>
          <span v-if="connectionState" class="engine-status" :class="{ ready: connectionState.ready }">
            <span class="status-dot" aria-hidden="true"></span>{{ connectionState.text }}
          </span>
        </div>

        <EngineSetupCard v-if="desktop && selected!=='ultimate'" :key="selected" :game="selected" />
        <template v-if="selected==='game'">
          <fieldset v-if="desktop" class="setting-group">
            <legend>引擎配置</legend>
            <p class="setting-note">配置程序、计算资源和搜索方式。</p>
            <button class="action" type="button" @click="$emit('open-pikafish')">引擎设置 <ArrowUpRight :size="14" /></button>
          </fieldset>
          <fieldset v-else class="setting-group"><legend>引擎</legend><p class="setting-note">此版本无需安装引擎。</p></fieldset>
        </template>

        <template v-else-if="selected==='westernChess'">
          <template v-if="desktop">
            <fieldset class="setting-group">
              <legend>连接</legend>
              <label>Stockfish 可执行文件
                <input v-model.trim.lazy="western.executable" type="text" placeholder="Stockfish.exe 的完整路径" autocomplete="off" spellcheck="false" />
              </label>
              <a class="link" :href="STOCKFISH_NATIVE_RELEASE" target="_blank" rel="noopener noreferrer"
                @click="externalLink($event,STOCKFISH_NATIVE_RELEASE)">获取官方完整版 <ArrowUpRight :size="14" /></a>
            </fieldset>
            <fieldset class="setting-group">
              <legend>资源</legend>
              <div class="pair">
                <label>线程数（留空自动）<input v-model.number.lazy="western.threads" type="number" min="1" max="1024" step="1" /></label>
                <label>Hash（MiB）<input v-model.number.lazy="western.hashMb" type="number" min="1" max="33554432" step="1" /></label>
              </div>
            </fieldset>
            <fieldset class="setting-group">
              <legend>分析</legend>
              <div class="pair">
                <label>分析引擎<select v-model="western.analysisEngine"><option value="native">桌面完整版</option><option value="web">浏览器 Lite</option></select></label>
                <label>走势评分来源<select v-model="western.trendSource"><option value="native">桌面完整版</option><option value="web">浏览器 Lite</option></select></label>
              </div>
              <label>候选线路数<input v-model.number.lazy="western.analysisMultiPv" type="number" min="1" max="12" step="1" /></label>
            </fieldset>
          </template>
          <fieldset class="setting-group">
            <legend>对弈</legend>
            <div v-if="desktop" class="pair">
              <label>人机落子策略<select v-model="western.nativePlayLimit"><option value="timed">按时落子</option><option value="manual">持续搜索，手动落子</option></select></label>
              <label v-if="western.nativePlayLimit==='timed'">每步用时（秒）
                <input v-model.number.lazy="western.nativePlaySeconds" type="number" min=".1" max="4294967" step=".1" />
              </label>
            </div>
            <label class="range-label"><span>浏览器引擎强度 <output>{{ western.skill }}</output></span>
              <input v-model.number="western.skill" type="range" min="0" max="20" step="1" />
            </label>
            <a v-if="!desktop" class="link" :href="stockfishNotice" target="_blank" rel="noopener noreferrer">许可证与源码 <ArrowUpRight :size="14" /></a>
          </fieldset>
        </template>

        <template v-else-if="selected==='gomoku'||selected==='go'">
          <fieldset class="setting-group">
            <legend>连接</legend>
            <label>引擎来源<select v-model="currentStone.engine">
              <option value="builtIn">{{ selected==='go' ? '内置分析（启发式）' : '内置五子棋' }}</option>
              <option v-if="desktop && selected==='gomoku'" value="rapfi">Rapfi（本机）</option>
              <option v-if="desktop && selected==='go'" value="katago">KataGo（本机）</option>
              <option v-if="selected==='gomoku' && gomoku.webRapfiReady" value="wasmRapfi">Rapfi（浏览器）</option>
            </select></label>
            <template v-if="currentStone.engine==='rapfi'||currentStone.engine==='katago'">
              <label>{{ currentStone.engine==='rapfi' ? 'Rapfi 程序路径' : 'KataGo 程序路径' }}
                <input v-model.trim.lazy="currentStone.files.executable" type="text" autocomplete="off" spellcheck="false" />
              </label>
              <template v-if="currentStone.engine==='katago'">
                <label>模型文件路径<input v-model.trim.lazy="go.files.model" type="text" autocomplete="off" spellcheck="false" /></label>
                <label>分析配置路径<input v-model.trim.lazy="go.files.config" type="text" autocomplete="off" spellcheck="false" /></label>
              </template>
            </template>
            <a v-if="desktop" class="link" :href="stoneRelease" target="_blank" rel="noopener noreferrer"
              @click="externalLink($event,stoneRelease)">获取官方程序 <ArrowUpRight :size="14" /></a>
            <button v-if="!desktop && selected==='gomoku' && !gomoku.webRapfiReady" class="action" type="button" :disabled="checkingRapfi" @click="checkRapfi">
              {{ checkingRapfi ? '正在检查…' : '检查本站是否安装 Rapfi' }}
            </button>
            <p v-if="selected==='gomoku' && rapfiNotice" class="setting-note" role="status">{{ rapfiNotice }}</p>
          </fieldset>
          <fieldset v-if="currentStone.engine==='rapfi'||currentStone.engine==='katago'" class="setting-group">
            <legend>搜索</legend>
            <div v-if="currentStone.engine==='katago'" class="pair">
              <label>搜索时间上限（秒）<input v-model.number.lazy="go.nativeSearch.goSeconds" type="number" min="1" max="300" step="1" /></label>
              <label>最大访问数<input v-model.number.lazy="go.nativeSearch.goVisits" type="number" min="2" max="1000000" step="1" /></label>
            </div>
            <label v-else>每手思考时间（秒）
              <input v-model.number.lazy="gomoku.nativeSearch.rapfiSeconds" type="number" min="1" max="180" step="1" />
            </label>
          </fieldset>
        </template>

        <template v-else-if="selected==='ultimate'">
          <fieldset class="setting-group">
            <legend>对弈</legend>
            <label>AI 难度<select v-model="difficulty">
              <option v-for="item in levels" :key="item.id" :value="item.id">{{ item.label }} · 每步约 {{ item.ms/1000 }} 秒</option>
            </select></label>
            <p class="setting-note">{{desktop?'使用内置 Rust 引擎，无需下载。':'使用独立浏览器线程搜索，不运行桌面引擎。'}} 评分只反映局势，不代表胜率。</p>
          </fieldset>
        </template>
        <template v-else>
          <template v-if="desktop">
            <fieldset class="setting-group">
              <legend>连接</legend>
              <label>引擎来源<select v-model="reversi.source"><option value="egaroucid">Egaroucid（本机）</option><option value="browser">内置搜索</option></select></label>
              <label v-if="reversi.source==='egaroucid'">Egaroucid 程序路径
                <input v-model.trim.lazy="reversi.nativePath" type="text" placeholder="Egaroucid_for_Console.exe" autocomplete="off" spellcheck="false" />
              </label>
              <a class="link" :href="egaroucidRelease" target="_blank" rel="noopener noreferrer"
                @click="externalLink($event,egaroucidRelease)">获取官方程序 <ArrowUpRight :size="14" /></a>
            </fieldset>
            <fieldset v-if="reversi.source==='egaroucid'" class="setting-group">
              <legend>搜索</legend>
              <label>搜索级别<input v-model.number.lazy="reversi.level" type="number" min="1" max="60" step="1" /></label>
            </fieldset>
          </template>
          <fieldset v-else class="setting-group"><legend>引擎</legend><p class="setting-note">此版本无需安装引擎。</p></fieldset>
        </template>
        <p class="link-error" v-if="linkError" role="status">{{ linkError }}</p>
      </section>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { difficulty, levels } from '../../core/ultimate/preferences';
import GameMark from './GameMark.vue';
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { X, ArrowUpRight } from 'lucide-vue-next';
import { openUrl } from '@tauri-apps/plugin-opener';
import EngineSetupCard from './EngineSetupCard.vue';
import { gameEntries } from '../../core/appView';
import { STOCKFISH_WEB_FILES } from '../../core/westernChess/stockfishWeb';
import { STOCKFISH_NATIVE_RELEASE } from '../../core/westernChess/stockfishNative';
import { useReversiEngineSettings, useStoneEngineSettings, useWesternEngineSettings, type EngineGameId } from '../../stores/gameEnginePreferences';

type SettingsGame = EngineGameId|'ultimate';
const props = defineProps<{ muted:boolean; desktop:boolean; initialEngine?: SettingsGame | null }>();
const emit = defineEmits<{ close:[]; 'set-muted':[muted:boolean]; 'open-pikafish':[] }>();
const dialog = ref<HTMLDialogElement>();
const selected = ref<SettingsGame>(props.initialEngine ?? 'game');
watch(() => props.initialEngine, value => { if (value) selectEngine(value); });
const western = reactive(useWesternEngineSettings(props.desktop));
const gomoku = reactive(useStoneEngineSettings('gomoku',props.desktop));
const go = reactive(useStoneEngineSettings('go',props.desktop));
const reversi = reactive(useReversiEngineSettings(props.desktop));
const currentStone = computed(() => selected.value==='go' ? go : gomoku);
const stoneRelease = computed(() => selected.value==='go' ? 'https://github.com/lightvector/KataGo/releases' : 'https://github.com/dotb1ue/rapfi/releases/tag/250615');
const egaroucidRelease = 'https://github.com/Nyanyan/Egaroucid/releases';
const stockfishNotice = new URL(import.meta.env.BASE_URL + STOCKFISH_WEB_FILES.notices, window.location.href).href;
const checkingRapfi = ref(false), rapfiNotice = ref(''), linkError = ref('');

const panel = ref<HTMLElement>();
const currentGameName = computed(() => gameEntries.find(entry => entry.view === selected.value)?.name ?? '中国象棋');
const currentEngineName = computed(() => {
  if (selected.value==='ultimate') return props.desktop ? 'CEL Ninefold · Rust' : '浏览器内置搜索';
  if (selected.value==='game') return props.desktop ? 'Pikafish' : '浏览器内置搜索';
  if (selected.value==='westernChess') return props.desktop ? 'Stockfish' : 'Stockfish Lite';
  if (selected.value==='reversi') return props.desktop && reversi.source==='egaroucid' ? 'Egaroucid' : '内置搜索';
  const source=currentStone.value.engine;
  return source==='katago'?'KataGo':source==='rapfi'||source==='wasmRapfi'?'Rapfi':selected.value==='go'?'内置分析':'内置搜索';
});
const connectionState = computed(() => {
  if (!props.desktop || selected.value==='game') return null;
  if (selected.value==='ultimate') return { text:'已内置', ready:true };
  let ready:boolean;
  if (selected.value==='westernChess') ready=!!western.executable.trim();
  else if (selected.value==='reversi') {
    if (reversi.source==='browser') return { text:'内置引擎', ready:true };
    ready=!!reversi.nativePath.trim();
  } else {
    const { engine, files }=currentStone.value;
    if (engine==='builtIn'||engine==='wasmRapfi') return { text:'无需配置', ready:true };
    ready=!!files.executable.trim()&&(engine!=='katago'||!!(files.model.trim()&&files.config.trim()));
  }
  return { text:ready?'路径已填写':'待配置', ready };
});
function selectEngine(engine:SettingsGame) {
  selected.value=engine;
  linkError.value='';
}
watch(selected,()=>{ if(panel.value)panel.value.scrollTop=0; },{flush:'post'});

async function checkRapfi(){
  checkingRapfi.value=true;
  try {
    const { canUseRapfi } = await import('../../core/gomokuRapfi');
    gomoku.webRapfiReady = await canUseRapfi();
    rapfiNotice.value=gomoku.webRapfiReady?'可在引擎来源中选择 Rapfi。':'本站没有部署 Rapfi，目前可用内置搜索。';
  } catch { rapfiNotice.value='暂时无法检查 Rapfi。'; }
  finally { checkingRapfi.value=false; }
}
async function externalLink(event: MouseEvent, url: string) {
  if (!props.desktop) return;
  event.preventDefault();
  linkError.value='';
  try { await openUrl(url); } catch { linkError.value='无法打开外部链接。'; }
}
function setAudio(event:Event){emit('set-muted',!(event.target as HTMLInputElement).checked);}
onMounted(()=>dialog.value?.showModal());
onBeforeUnmount(()=>dialog.value?.close());
</script>

<style scoped>
.settings {
  --sheet:#fafbf8; --rail:#eef2ed; --line:#dce5dc; --ink:#1d2c23; --muted:#526258;
  --green:#236048; --picked:#dfece3;
  inline-size:min(728px,calc(100% - 28px));block-size:min(642px,calc(100dvh - 36px));
  box-sizing:border-box;margin:auto;padding:0;overflow:hidden;
  border:1px solid #cbd6cc;border-radius:17px;background:var(--sheet);color:var(--ink);
  color-scheme:light;box-shadow:0 24px 68px #1f322a37,0 2px 8px #1f322a1a;
}
.settings[open]{display:flex;flex-direction:column}
.settings::backdrop{background:#19251d66}
.settings-header{
  min-height:57px;padding:0 21px;display:flex;align-items:center;justify-content:space-between;
  border-bottom:1px solid var(--line);flex:none;
}
.settings-header h2{margin:0;font-size:21px;letter-spacing:-.03em;font-weight:670}
.settings button,.settings input,.settings select{font:inherit}
.settings button{cursor:pointer;color:inherit}
.settings .close{
  display:grid;place-items:center;padding:0;width:32px;height:32px;border:0;border-radius:50%;
  background:#edf1ec;color:#4e5d55;
}
.settings .close:hover{background:#e1e9e0}
.settings-shell{display:grid;grid-template-columns:167px minmax(0,1fr);min-height:0;flex:1}
.settings-sidebar{
  display:flex;flex-direction:column;min-width:0;padding:18px 11px 12px;background:var(--rail);border-right:1px solid var(--line);
}
.settings-sidebar h3{margin:0 8px 9px;font-size:12px;font-weight:670;letter-spacing:.04em;color:var(--muted)}
.game-list{display:grid;gap:3px}
.game-list button{
  min-height:37px;padding:0 10px;text-align:left;border:1px solid transparent;border-radius:7px;
  background:none;font-size:13px;white-space:nowrap;color:#405549;
}
.game-list button:hover{background:#e5ede5}
.game-list button[aria-pressed=true]{background:var(--picked);border-color:#cecec855;color:var(--green);font-weight:700}
.setting-line{
  display:flex;align-items:center;justify-content:space-between;gap:7px;margin-top:auto;padding:12px 5px 4px;
  border-top:1px solid var(--line);font-size:11px;color:var(--muted);
}
.setting-line input{
  appearance:none;position:relative;inline-size:32px;block-size:19px;border:1px solid #87958a;background:#dfe7e0;
  border-radius:12px;flex:none;cursor:pointer;margin:0;
}
.setting-line input::before{content:'';position:absolute;left:3px;top:3px;inline-size:11px;block-size:11px;border-radius:50%;background:#64746a}
.setting-line input:checked{background:var(--green);border-color:var(--green)}
.setting-line input:checked::before{left:16px;background:white}
.settings-body{min-width:0;overflow:auto;overscroll-behavior:contain;scrollbar-gutter:stable;padding:22px 24px 25px}
.engine-heading{display:flex;align-items:center;justify-content:space-between;gap:9px;margin-bottom:18px}
.engine-heading h3{margin:0;font-size:25px;line-height:1.12;letter-spacing:-.04em;font-weight:710}
.engine-heading p{margin:5px 0 0;font-size:13px;color:var(--muted)}
.engine-status{display:inline-flex;align-items:center;gap:5px;flex:none;color:#594a26;background:#f6efdd;border-radius:18px;padding:5px 8px;font-size:11px}
.engine-status.ready{background:#e4efe6;color:#305e49}
.status-dot{width:6px;height:6px;border-radius:99px;background:currentColor}
.setting-group{
  min-inline-size:0;display:grid;gap:11px;margin:0 0 15px;padding:12px 13px 13px;
  background:#fff;border:1px solid var(--line);border-radius:10px;
}
.setting-group legend{padding:0 4px;margin-left:-4px;font-size:13px;font-weight:680;color:#365148}
.setting-group label{display:grid;gap:5px;min-width:0;font-size:13px;color:#395045}
.setting-group :is(select,input:not([type=range])){
  width:100%;min-width:0;min-height:36px;box-sizing:border-box;padding:6px 8px;background:#f8faf7;
  border:1px solid #d7e1d8;border-radius:6px;color:var(--ink);
}
.setting-group input::placeholder{color:#6b7a70}
.setting-group input[type=range]{width:100%;margin:1px 0;accent-color:var(--green)}
.range-label span{display:flex;justify-content:space-between;align-items:center}
.range-label output{font-variant-numeric:tabular-nums;font-weight:700;color:var(--green)}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.setting-group .link,.setting-group .action{display:inline-flex;align-items:center;gap:4px;justify-self:start;font-size:13px;color:var(--green)}
.setting-group .link{text-underline-offset:3px}
.setting-group .action{min-height:35px;padding:5px 10px;background:#e4eee6;border:1px solid #cbdcce;border-radius:7px;font-weight:650}
.setting-group .action:hover{background:#dce9df}
.setting-note,.link-error{margin:0;color:var(--muted);font-size:13px}
.settings :is(input,select,button,a):focus-visible{outline:2px solid var(--green);outline-offset:2px}
@media(max-width:550px){
  .settings{max-block-size:calc(100dvh - 20px);block-size:min(735px,calc(100dvh - 20px));inline-size:calc(100% - 18px);border-radius:13px}
  .settings.browser-settings{block-size:auto}
  .settings.browser-settings .settings-shell{flex:0 1 auto}
  .settings-header{min-height:49px;padding-inline:12px}.settings-header h2{font-size:18px}
  .settings-shell{grid-template-columns:minmax(0,1fr);grid-template-rows:auto minmax(0,1fr)}
  .settings-sidebar{padding:8px 9px 3px;border-right:0;border-bottom:1px solid var(--line)}
  .settings-sidebar h3{margin:0 2px 4px}
  .game-list{grid-template-columns:repeat(6,minmax(0,1fr));gap:2px}
  .game-list button{min-height:31px;text-align:center;padding:0 1px;font-size:12px}
  .setting-line{align-self:flex-end;padding:5px 1px 3px;border:0;margin-top:3px}
  .settings-body{padding:14px 11px 13px;scrollbar-gutter:auto}
  .engine-heading{margin-bottom:12px}
  .engine-heading h3{font-size:23px}
}
@media(max-width:370px){.setting-group{padding:9px 9px 11px}.pair{grid-template-columns:minmax(0,1fr);gap:9px}}

.game-list button{display:flex;align-items:center;gap:10px;min-height:43px;border-radius:9px}
.game-list button svg{width:21px;height:21px}
@media(max-width:690px){
 .game-list button{display:grid;justify-items:center;gap:4px;padding:5px 1px}
 .game-list button svg{width:18px;height:18px}
}
@media(max-width:510px){.game-list{grid-template-columns:repeat(3,minmax(0,1fr))}.game-list button{display:flex;justify-content:center;min-height:30px;gap:4px}.game-list button svg{width:15px;height:15px}}
</style>
