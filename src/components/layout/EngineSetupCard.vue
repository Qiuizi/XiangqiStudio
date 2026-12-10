<template>
  <fieldset class="engine-setup" :data-engine-game="game">
    <legend>推荐引擎</legend>
    <template v-if="plan">
      <div class="setup-head"><strong>{{plan.name}} {{plan.version}}</strong><span>{{plan.compatible?'官方网站发行版':'此系统请手动配置'}}</span></div>
      <template v-if="plan.compatible">
        <p v-if="picked">找到本机引擎，不用重新下载。先用测试局面验证，成功后才启用。</p>
        <p v-else>从官方来源下载 {{prettySize}}，校验文件后自动安装和测试。</p>
        <label v-if="requiresTerms" class="setup-terms">
          <input v-model="agreed" type="checkbox" />
          <span>我已阅读 <a href="https://www.pikafish.com/en/list.html" @click.prevent="showTerms">Pikafish 权重条款</a></span>
        </label>
        <div class="setup-actions">
          <button type="button" class="primary-setup" :disabled="!!state.stage||(requiresTerms&&!agreed)" @click="run(picked)">
            {{ state.stage==='download'?'下载与校验中…':state.stage==='probe'?'测试走法中…':picked?(state.verifiedPath?'重新自检':'使用并验证已找到的引擎'):'下载并配置' }}
          </button>
          <button v-if="picked && !plan.existing && state.error && !state.stage" type="button" :disabled="game==='game'&&!agreed" @click="run(null)">下载官方版 · {{prettySize}}</button>
        </div>
        <label v-if="picked && !plan.existing && state.error && game==='game'" class="setup-terms">
          <input v-model="agreed" type="checkbox" /> <span>我已阅读 <a href="https://www.pikafish.com/en/list.html" @click.prevent="showTerms">Pikafish 权重条款</a></span>
        </label>
      </template>
    </template>
    <p v-else-if="!error">正在检查本机引擎…</p>
    <p v-if="error" role="alert" class="setup-error">{{error}} <button type="button" @click="refresh">重试</button></p>
    <p v-if="state.message" role="status" :class="{'setup-error':state.error,'setup-ready':!state.error}">{{state.message}}</p>
  </fieldset>
</template>
<script setup lang="ts">
import { computed,onMounted,ref } from 'vue';
import { openUrl } from '@tauri-apps/plugin-opener';
import type { EngineFiles } from '../../core/stoneEngine';
import type { EngineGameId } from '../../stores/gameEnginePreferences';
import { configuredEngine,configureEngine,readEnginePlan,setupState,type OfficialEnginePlan } from '../../core/officialEngineSetup';
const {game}=defineProps<{game:EngineGameId}>();
const plan=ref<OfficialEnginePlan>(),error=ref(''),agreed=ref(false);
const state=setupState(game);
const picked=computed(()=>state.error&&plan.value?.existing&&configuredEngine(game)?.executable!==plan.value.existing.executable
  ? plan.value.existing : configuredEngine(game)??plan.value?.existing??null);
const requiresTerms=computed(()=>game==='game'&&!picked.value);
const prettySize=computed(()=>((plan.value?.downloadBytes??0)/1048576).toFixed(1)+' MiB');
async function showTerms(){try{await openUrl('https://www.pikafish.com/en/list.html');}catch{error.value='无法打开条款，请检查系统浏览器。';}}
async function refresh(){error.value='';try{plan.value=await readEnginePlan(game);}catch(e){error.value=String(e);}}
async function run(files:EngineFiles|null){if(await configureEngine(game,files,agreed.value))await refresh();}
onMounted(refresh);
</script>
<style scoped>
.engine-setup{border:1px solid var(--line,#dce5dc);border-radius:12px;padding:14px;margin:0 0 10px;min-width:0;background:#f2f7f3}
legend{font-size:13px;font-weight:650;padding-inline:5px}
.setup-head,.setup-actions{display:flex;flex-wrap:wrap;align-items:center;gap:9px}
.setup-head{justify-content:space-between}.setup-head span,.engine-setup p,.setup-terms{font-size:13px;color:var(--muted,#526258)}
.engine-setup p{margin:7px 0;line-height:1.55;overflow-wrap:anywhere}
.setup-terms{display:flex;align-items:center;gap:8px;margin:7px 0}
a{color:var(--green,#236048)}
button{border:1px solid #afc0b5;background:#fff;border-radius:8px;padding:6px 10px;cursor:pointer;font:inherit;color:inherit}
button:disabled{opacity:.55;cursor:default}
.primary-setup{background:#236048;color:#fff;border-color:#236048}
.setup-ready{font-weight:650;color:#165d38!important}
.setup-error{color:#9b2a24!important}
</style>
