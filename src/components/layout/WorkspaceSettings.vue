<template>
  <dialog ref="dialog" class="settings" aria-labelledby="workspace-settings-title" @cancel.prevent="$emit('close')">
    <header class="settings-header">
      <h2 id="workspace-settings-title">设置</h2>
      <button type="button" class="close" aria-label="关闭设置" autofocus @click="$emit('close')"><X :size="18" /></button>
    </header>
    <div class="settings-body">
      <section aria-labelledby="workspace-sound-title">
        <h3 id="workspace-sound-title">音效</h3>
        <label class="setting-line"><span>落子和对局音效</span><input type="checkbox" :checked="!muted" @change="setAudio"/></label>
      </section>
      <section aria-labelledby="workspace-engine-title">
        <h3 id="workspace-engine-title">棋类引擎</h3>
        <div class="game-list" role="group" aria-label="选择棋种">
          <button v-for="row in gameEntries" :key="row.view" type="button"
            :aria-pressed="row.view === selected" @click="selected=row.view">{{ row.name }}</button>
        </div>
        <div class="engine-form">
          <template v-if="selected==='game'">
            <div class="engine-heading"><strong>{{ desktop ? 'Pikafish' : '浏览器内置搜索' }}</strong>
              <button v-if="desktop" type="button" @click="$emit('open-pikafish')">引擎设置 <ArrowUpRight :size="14" /></button>
            </div>
            <p v-if="!desktop">此版本已配置，无需安装。</p>
          </template>

          <template v-else-if="selected==='westernChess'">
            <div class="engine-heading"><strong>Stockfish</strong>
              <a :href="desktop ? STOCKFISH_NATIVE_RELEASE : stockfishNotice" target="_blank" rel="noopener noreferrer"
                @click="externalLink($event, desktop ? STOCKFISH_NATIVE_RELEASE : stockfishNotice)">{{ desktop ? '获取官方完整版' : '许可证与源码' }} <ArrowUpRight :size="14" /></a>
            </div>
            <template v-if="desktop">
              <label>Stockfish 可执行文件
                <input v-model.trim.lazy="western.executable" type="text" placeholder="Stockfish.exe 的完整路径" autocomplete="off" spellcheck="false" />
              </label>
              <div class="pair">
                <label>线程数（留空自动）<input v-model.number.lazy="western.threads" type="number" min="1" max="1024" step="1" /></label>
                <label>Hash（MiB）<input v-model.number.lazy="western.hashMb" type="number" min="1" max="33554432" step="1" /></label>
              </div>
              <div class="pair">
                <label>分析引擎<select v-model="western.analysisEngine"><option value="native">桌面完整版</option><option value="web">浏览器 Lite</option></select></label>
                <label>走势评分来源<select v-model="western.trendSource"><option value="native">桌面完整版</option><option value="web">浏览器 Lite</option></select></label>
              </div>
              <div class="pair">
                <label>候选线路数<input v-model.number.lazy="western.analysisMultiPv" type="number" min="1" max="12" step="1" /></label>
                <label>人机落子策略<select v-model="western.nativePlayLimit"><option value="timed">按时落子</option><option value="manual">持续搜索，手动落子</option></select></label>
              </div>
              <label v-if="western.nativePlayLimit==='timed'">每步用时（秒）
                <input v-model.number.lazy="western.nativePlaySeconds" type="number" min=".1" max="4294967" step=".1" />
              </label>
            </template>
            <label>浏览器引擎强度（{{ western.skill }}）
              <input v-model.number="western.skill" type="range" min="0" max="20" step="1" />
            </label>
          </template>

          <template v-else-if="selected==='gomoku'||selected==='go'">
            <div class="engine-heading"><strong>{{ stoneTitle }}</strong>
              <a v-if="desktop" :href="stoneRelease" target="_blank" rel="noopener noreferrer" @click="externalLink($event,stoneRelease)">获取官方程序 <ArrowUpRight :size="14" /></a>
            </div>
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
                <div class="pair">
                  <label>搜索时间上限（秒）<input v-model.number.lazy="go.nativeSearch.goSeconds" type="number" min="1" max="300" step="1" /></label>
                  <label>最大访问数<input v-model.number.lazy="go.nativeSearch.goVisits" type="number" min="2" max="1000000" step="1" /></label>
                </div>
              </template>
              <label v-else>每手思考时间（秒）
                <input v-model.number.lazy="gomoku.nativeSearch.rapfiSeconds" type="number" min="1" max="180" step="1" />
              </label>
            </template>
            <button v-if="!desktop && selected==='gomoku' && !gomoku.webRapfiReady" type="button" :disabled="checkingRapfi" @click="checkRapfi">
              {{ checkingRapfi ? '正在检查…' : '检查本站是否安装 Rapfi' }}
            </button>
            <p v-if="selected==='gomoku' && rapfiNotice" role="status">{{ rapfiNotice }}</p>
          </template>

          <template v-else>
            <div class="engine-heading"><strong>{{ desktop ? 'Egaroucid' : '浏览器内置搜索' }}</strong>
              <a v-if="desktop" :href="egaroucidRelease" target="_blank" rel="noopener noreferrer" @click="externalLink($event,egaroucidRelease)">获取官方程序 <ArrowUpRight :size="14" /></a>
            </div>
            <template v-if="desktop">
              <label>引擎来源<select v-model="reversi.source"><option value="egaroucid">Egaroucid（本机）</option><option value="browser">内置搜索</option></select></label>
              <template v-if="reversi.source==='egaroucid'">
                <label>Egaroucid 程序路径<input v-model.trim.lazy="reversi.nativePath" type="text" placeholder="Egaroucid_for_Console.exe" autocomplete="off" spellcheck="false" /></label>
                <label>搜索级别<input v-model.number.lazy="reversi.level" type="number" min="1" max="60" step="1" /></label>
              </template>
            </template>
            <p v-else>此版本已配置，无需安装。</p>
          </template>
        </div>
        <p class="link-error" v-if="linkError" role="status">{{ linkError }}</p>
      </section>
    </div>
  </dialog>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { X, ArrowUpRight } from 'lucide-vue-next';
import { openUrl } from '@tauri-apps/plugin-opener';
import { gameEntries } from '../../core/appView';
import { STOCKFISH_WEB_FILES } from '../../core/westernChess/stockfishWeb';
import { STOCKFISH_NATIVE_RELEASE } from '../../core/westernChess/stockfishNative';
import { useReversiEngineSettings, useStoneEngineSettings, useWesternEngineSettings, type EngineGameId } from '../../stores/gameEnginePreferences';

const props = defineProps<{ muted:boolean; desktop:boolean; initialEngine?: EngineGameId | null }>();
const emit = defineEmits<{ close:[]; 'set-muted':[muted:boolean]; 'open-pikafish':[] }>();
const dialog = ref<HTMLDialogElement>();
const selected = ref<EngineGameId>(props.initialEngine ?? 'game');
watch(() => props.initialEngine, value => { if (value) selected.value = value; });
const western = reactive(useWesternEngineSettings(props.desktop));
const gomoku = reactive(useStoneEngineSettings('gomoku',props.desktop));
const go = reactive(useStoneEngineSettings('go',props.desktop));
const reversi = reactive(useReversiEngineSettings(props.desktop));
const currentStone = computed(() => selected.value==='go' ? go : gomoku);
const stoneTitle = computed(() => selected.value==='go' ? (props.desktop ? 'KataGo' : '浏览器内置分析') : (props.desktop ? 'Rapfi' : '浏览器内置搜索'));
const stoneRelease = computed(() => selected.value==='go' ? 'https://github.com/lightvector/KataGo/releases' : 'https://github.com/dotb1ue/rapfi/releases/tag/250615');
const egaroucidRelease = 'https://github.com/Nyanyan/Egaroucid/releases';
const stockfishNotice = new URL(import.meta.env.BASE_URL + STOCKFISH_WEB_FILES.notices, window.location.href).href;
const checkingRapfi = ref(false), rapfiNotice = ref(''), linkError = ref('');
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
.settings{inline-size:min(540px,calc(100% - 24px));max-block-size:calc(100dvh - 24px);box-sizing:border-box;margin:auto;padding:0;border:1px solid var(--paper-line);border-radius:14px;background:var(--paper-surface);color:var(--paper-ink);box-shadow:0 20px 60px #20252130}
.settings::backdrop{background:#20252169}
.settings-header{position:sticky;top:0;z-index:1;background:var(--paper-surface);display:flex;justify-content:space-between;align-items:center;padding:13px 20px;border-bottom:1px solid var(--paper-line)}
.settings-header h2,.settings-body h3{margin:0;font-weight:650}
.settings-header h2{font-size:22px}.settings-body h3{font-size:16px;margin-bottom:10px}
.settings-body{padding:18px 20px 23px;display:grid;gap:21px}
.setting-line{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:46px;border-bottom:1px solid var(--paper-line)}
.settings button{display:inline-flex;align-items:center;justify-content:center;gap:4px;min-height:39px;padding:0 9px;cursor:pointer;color:var(--paper-ink);background:transparent;border:1px solid var(--paper-line);border-radius:7px;font:inherit}
.settings button:hover{background:var(--paper-wash)}.settings .close{width:38px;padding:0;border-color:transparent}
.game-list{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:4px}
.game-list button{padding:0 3px;font-size:13px;white-space:nowrap}
.game-list button[aria-pressed=true]{background:var(--paper-wash);border-color:var(--paper-accent);color:var(--paper-accent);font-weight:650}
.engine-form{display:grid;gap:13px;margin-top:11px;padding:13px;border:1px solid var(--paper-line);border-radius:9px}
.engine-heading,.pair{display:flex;align-items:center;justify-content:space-between;gap:10px}
.engine-heading strong{font-size:15px}
.engine-heading :is(a,button){display:inline-flex;align-items:center;gap:4px;color:var(--paper-accent);font-size:13px;white-space:nowrap}
.engine-form label{display:grid;gap:5px;font-size:13px;min-width:0}
.engine-form :is(select,input:not([type=range])){width:100%;min-width:0;box-sizing:border-box;min-height:39px;border:1px solid var(--paper-line);border-radius:6px;background:var(--paper-surface);color:var(--paper-ink);padding:6px 8px;font:inherit}
.pair>label{width:50%}
.engine-form p,.link-error{margin:0;color:var(--paper-muted);font-size:13px}
.setting-line input{appearance:none;width:38px;height:22px;box-sizing:border-box;border:1px solid #778278;border-radius:12px;background:#e2e4df;position:relative;cursor:pointer;margin:0}
.setting-line input::before{content:'';position:absolute;width:14px;height:14px;left:3px;top:3px;border-radius:50%;background:#677069}
.setting-line input:checked{background:var(--paper-accent);border-color:var(--paper-accent)}.setting-line input:checked::before{left:19px;background:#fff}
.settings :is(input,select,button,a):focus-visible{outline:2px solid var(--paper-accent);outline-offset:2px}
@media(max-width:400px){.settings-body{padding-inline:12px}.settings-header{padding-inline:12px}.engine-form{padding:11px}.game-list button{font-size:12px}}

/* A quiet, grouped settings sheet that matches the custom desktop toolbar. */
.settings{
 inline-size:min(594px,calc(100% - 24px));border-color:#cbd4ce;border-radius:18px;
 background:#fafbf9;color:#1d2a22;box-shadow:0 22px 65px #1c302437,0 2px 7px #1a2b2414;
}
.settings::backdrop{background:#18251e5c}
.settings-header{padding:14px 22px;background:#fafbf9ee;border-color:#e3e8e2}
.settings-header h2{font-size:20px;letter-spacing:-.03em}
.settings-body{padding:18px 22px 23px;gap:20px}
.settings-body h3{font-size:15px;letter-spacing:-.015em}
.setting-line{min-height:42px;border-color:#e1e7df}
.settings .close{border-radius:50%;min-height:30px;width:30px;background:#edf0ec;color:#526158}
.settings .close:hover{background:#e0e7e0}
.game-list{gap:2px;padding:3px;background:#e9eee9;border:1px solid #dce5dd;border-radius:10px}
.game-list button{min-height:34px;padding-inline:2px;border-color:transparent;color:#53645a;border-radius:7px}
.game-list button:hover{background:#f6f8f5;color:#243d30}
.game-list button[aria-pressed=true]{background:#fff;border-color:#dce5dc;color:#1a503a;font-weight:700;box-shadow:0 1px 3px #273f2d18}
.engine-form{margin-top:10px;padding:14px;background:#f4f7f3;border-color:#e0e8df;border-radius:12px}
.engine-form :is(select,input:not([type=range])){border-color:#d5dfd6;background:#fff;border-radius:8px}
.engine-form label{gap:6px}
@media(max-width:400px){.settings-header,.settings-body{padding-inline:12px}.engine-form{padding:10px}.game-list button{font-size:12px}}
</style>
