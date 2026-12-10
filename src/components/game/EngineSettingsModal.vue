<template>
  <div v-if="modelValue" class="modal-backdrop" @click.self="closeModal">
    <div class="settings-modal-card" role="dialog" aria-modal="true" aria-label="皮卡鱼设置" @keydown.esc.stop="closeModal" @keydown.tab="keepFocus">
      <header class="settings-modal-header">
        <h2>皮卡鱼设置</h2>
        <button ref="closeButton" class="close-btn" type="button" aria-label="关闭" @click="closeModal">
          <X :size="19" aria-hidden="true" />
        </button>
      </header>
      <div class="settings-tabs" role="group" aria-label="引擎设置分类">
        <button v-for="section in sections" :key="section.id" type="button"
          :aria-pressed="activeSection === section.id"
          class="settings-tab-btn" @click="activeSection = section.id">
          {{ section.label }}
        </button>
      </div>

      <div class="settings-modal-body" tabindex="0" aria-label="引擎参数">

        <div v-show="activeSection === 'resources'" class="settings-section">
          <div class="field-card">
            <div class="field-title-row">
              <label class="field-label">计算线程</label>

            </div>

            <div class="slider-row">
              <input
                type="range"
                min="1"
                :max="maxHardwareThreads"
                aria-label="计算线程滑块"
                v-model.number="engineSettings.threads"
                class="settings-slider"
              />
              <input
                type="number"
                min="1"
                :max="128"
                aria-label="计算线程"
                v-model.number="engineSettings.threads"
                class="num-input"
              />
            </div>
          </div>

          <div class="field-card">
            <div class="field-title-row">
              <label class="field-label">哈希内存（MB）</label>

            </div>

            <div class="slider-row">
              <input
                type="range"
                min="16"
                max="2048"
                step="16"
                aria-label="哈希内存（MB）滑块"
                v-model.number="engineSettings.hash"
                class="settings-slider"
              />
              <input
                type="number"
                min="16"
                max="8192"
                aria-label="哈希内存（MB）"
                v-model.number="engineSettings.hash"
                class="num-input"
              />
            </div>
            <div class="field-footer-action">
              <button class="small-action-btn" :disabled="!desktop" @click="handleClearHash">
                <Trash2 :size="13" />
                <span>清空哈希缓存</span>
              </button>
            </div>
          </div>
        </div>

        <div v-show="activeSection === 'search'" class="settings-section">

          <div class="field-card">
            <div class="field-title-row">
              <label class="field-label">候选路线（MultiPV）</label>

            </div>

            <div class="chip-group">
              <button
                v-for="pv in [1, 2, 3, 4, 5]"
                :key="'pv_' + pv"
                class="chip-btn"
                :aria-pressed="engineSettings.multiPv === pv"
                @click="engineSettings.multiPv = pv"
              >
                {{ pv }}
              </button>
            </div>
          </div>

          <div class="field-card">
            <label class="field-label">对战搜索</label>
            <div class="mode-select-row">
              <button
                class="mode-chip"
                :aria-pressed="engineSettings.matchSearchType === 'movetime'"
                @click="engineSettings.matchSearchType = 'movetime'"
              >
                时间
              </button>
              <button
                class="mode-chip"
                :aria-pressed="engineSettings.matchSearchType === 'depth'"
                @click="engineSettings.matchSearchType = 'depth'"
              >
                深度
              </button>
              <button
                class="mode-chip"
                :aria-pressed="engineSettings.matchSearchType === 'nodes'"
                @click="engineSettings.matchSearchType = 'nodes'"
              >
                节点
              </button>
            </div>

            <div v-if="engineSettings.matchSearchType === 'movetime'" class="sub-input-row">
              <span>每步时间</span>
              <input
                type="number"
                min="200"
                max="60000"
                step="500"
                aria-label="每步时间（毫秒）"
                v-model.number="engineSettings.matchMovetimeMs"
                class="num-input-wide"
              />
              <span class="unit-text">毫秒</span>
            </div>

            <div v-else-if="engineSettings.matchSearchType === 'depth'" class="sub-input-row">
              <span>每步深度</span>
              <input
                type="number"
                min="5"
                max="50"
                aria-label="每步深度"
                v-model.number="engineSettings.matchDepth"
                class="num-input-wide"
              />
              <span class="unit-text">层</span>
            </div>

            <div v-else-if="engineSettings.matchSearchType === 'nodes'" class="sub-input-row">
              <span>每步节点</span>
              <input
                type="number"
                min="10000"
                max="10000000"
                step="50000"
                aria-label="每步节点"
                v-model.number="engineSettings.matchNodes"
                class="num-input-wide"
              />
              <span class="unit-text">节点</span>
            </div>
          </div>

          <div class="field-card">
            <label class="field-label">局面分析</label>
            <div class="mode-select-row">
              <button
                class="mode-chip"
                :aria-pressed="engineSettings.analysisSearchType === 'infinite'"
                @click="engineSettings.analysisSearchType = 'infinite'"
              >
                不限
              </button>
              <button
                class="mode-chip"
                :aria-pressed="engineSettings.analysisSearchType === 'depth'"
                @click="engineSettings.analysisSearchType = 'depth'"
              >
                深度
              </button>
              <button
                class="mode-chip"
                :aria-pressed="engineSettings.analysisSearchType === 'movetime'"
                @click="engineSettings.analysisSearchType = 'movetime'"
              >
                时间
              </button>
              <button type="button" class="mode-chip"
                :aria-pressed="engineSettings.analysisSearchType === 'nodes'"
                @click="engineSettings.analysisSearchType = 'nodes'">节点</button>
            </div>

            <div v-if="engineSettings.analysisSearchType === 'depth'" class="sub-input-row">
              <span>目标深度</span>
              <input
                type="number"
                min="10"
                max="60"
                aria-label="目标深度"
                v-model.number="engineSettings.analysisDepth"
                class="num-input-wide"
              />
              <span class="unit-text">层</span>
            </div>

            <div v-else-if="engineSettings.analysisSearchType === 'movetime'" class="sub-input-row">
              <span>分析时间</span>
              <input
                type="number"
                min="1000"
                max="120000"
                step="1000"
                aria-label="分析时间（毫秒）"
                v-model.number="engineSettings.analysisMovetimeMs"
                class="num-input-wide"
              />
              <span class="unit-text">毫秒</span>
            </div>
            <div v-else-if="engineSettings.analysisSearchType === 'nodes'" class="sub-input-row">
              <span>分析节点</span>
              <input type="number" min="10000" max="1000000000" step="10000"
                aria-label="分析节点" v-model.number="engineSettings.analysisNodes" class="num-input-wide" />
              <span class="unit-text">节点</span>
            </div>
          </div>
        </div>

        <div v-show="activeSection === 'strength'" class="settings-section">

          <div class="field-card">
            <button type="button" class="secondary-btn" :disabled="!desktop" @click="setFullStrength">全棋力预设</button>
            <p class="engine-small-note">关闭棋力限制，启用更多可用核心及至少 5 秒的对弈搜索。游戏仅在点“保存并应用”后生效；本开关不保证固定 Elo。</p>
            <p v-if="desktop && engineSettings.isEngineReady && !option('Skill Level') && !option('UCI_LimitStrength')" class="engine-small-note">
              当前版本不提供 Elo 或技能降级选项，会按自身完整棋力搜索。
            </p>
          </div>
          <div v-if="option('UCI_LimitStrength')" class="field-card">
            <div class="field-title-row">
              <label class="field-label" for="engine-limit-strength">限制棋力</label>
              <input
                type="checkbox"
                id="engine-limit-strength"
                v-model="engineSettings.limitStrength"
                class="checkbox-input"
              />
            </div>


            <div v-if="engineSettings.limitStrength" class="sub-strength-box">
              <div class="field-title-row">
                <span>目标 Elo</span>

              </div>
              <div class="slider-row">
                <input
                  type="range"
                  :min="option('UCI_Elo')?.min ?? 1280"
                  :max="option('UCI_Elo')?.max ?? 3133"
                  step="20"
                  aria-label="目标 Elo滑块"
                  v-model.number="engineSettings.elo"
                  class="settings-slider"
                />
                <input
                  type="number"
                  :min="option('UCI_Elo')?.min ?? 1280"
                  :max="option('UCI_Elo')?.max ?? 3133"
                  aria-label="目标 Elo"
                  v-model.number="engineSettings.elo"
                  class="num-input"
                />
              </div>
            </div>
          </div>

          <div v-if="option('Skill Level')" class="field-card">
            <div class="field-title-row">
              <label class="field-label">技能等级</label>

            </div>

            <div class="slider-row">
              <input
                type="range"
                :min="option('Skill Level')?.min ?? 0"
                :max="option('Skill Level')?.max ?? 20"
                aria-label="技能等级滑块"
                v-model.number="engineSettings.skillLevel"
                class="settings-slider"
              />
              <input
                type="number"
                :min="option('Skill Level')?.min ?? 0"
                :max="option('Skill Level')?.max ?? 20"
                aria-label="技能等级"
                v-model.number="engineSettings.skillLevel"
                class="num-input"
              />
            </div>
          </div>

          <div v-if="option('Repetition Rule')" class="field-card">
            <label class="field-label" for="engine-repetition-rule">重复局面规则</label>
            <select id="engine-repetition-rule" v-model="engineSettings.repetitionRule" class="select-input">
              <option v-for="name in option('Repetition Rule')?.vars" :key="name" :value="name">{{ name }}</option>
            </select>
          </div>
        </div>

        <div v-show="activeSection === 'info'" class="settings-section">
          <div v-if="desktop" class="field-card external-engine-card">
            <label class="field-label" for="pikafish-executable">选择官方皮卡鱼</label>
            <p class="engine-small-note">
              下载官方 Pikafish 2026-09-06 发行包，将同包的 <code>pikafish.nnue</code> 与可执行文件放在同一文件夹，然后填入完整可执行文件路径。
            </p>
            <input id="pikafish-executable" v-model.trim="externalPath" class="path-input"
              placeholder="D:\Engines\Pikafish-Windows-x86-64-universal.exe" />
            <div class="engine-ctrl-actions external-engine-actions">
              <button type="button" class="secondary-btn" @click="downloadOfficialPikafish">打开官方下载</button>
              <button type="button" class="secondary-btn" :disabled="!externalPath || engineSettings.isApplying"
                @click="applyExternalEngine(externalPath)">验证并启用</button>
              <button type="button" class="secondary-btn" :disabled="engineSettings.isApplying || !engineSettings.configuredEnginePath"
                @click="applyExternalEngine('')">恢复内置</button>
            </div>
            <p v-if="externalFeedback" class="engine-small-note" role="status">{{ externalFeedback }}</p>
          </div>
          <div class="info-grid">
            <div class="info-row">
              <span class="info-label">引擎</span>
              <span class="info-val font-mono">{{ engineSettings.engineName }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">作者</span>
              <span class="info-val">{{ engineSettings.engineAuthor }}</span>
            </div>
            <div class="info-row">
              <span class="info-label">可执行文件</span>
              <span class="info-val path-text" :title="engineSettings.enginePath">
                {{ engineSettings.enginePath || '未检测到引擎' }}
              </span>
            </div>
            <div class="info-row">
              <span class="info-label">NNUE 权重</span>
              <span class="info-val path-text" :title="engineSettings.nnuePath">
                {{ engineSettings.nnuePath ? engineSettings.isEngineReady ? '权重文件已确认' : '已找到，等待验证' : '未挂载' }}
              </span>
            </div>
            <div class="info-row">
              <span class="info-label">状态</span>
              <span class="info-val" :class="engineSettings.isEngineReady ? 'text-green' : 'text-yellow'">
                {{ engineSettings.isEngineReady ? '就绪' : '未就绪' }}
              </span>
            </div>
            <div class="info-row">
              <span class="info-label">UCI 参数</span>
              <span class="info-val">{{ engineSettings.availableOptions.length }}</span>
            </div>
          </div>

          <p v-if="!desktop" class="empty-options">引擎状态仅在桌面版可用。</p>
          <div v-else class="engine-ctrl-actions">
            <button class="secondary-btn" @click="handleRestartEngine" :disabled="!desktop || engineSettings.isApplying">
              <RotateCcw :size="14" />
              <span>重启引擎</span>
            </button>
            <button class="secondary-btn" :disabled="!desktop" @click="handleRefreshStatus">
              <RefreshCw :size="14" />
              <span>刷新状态</span>
            </button>
          </div>
        </div>

        <div v-show="activeSection === 'advanced'" class="settings-section">
          <p v-if="!advancedOptions.length" class="empty-options">当前没有可用的高级参数。</p>
          <div v-else class="advanced-table-box">
            <table class="advanced-table">
              <thead>
                <tr>
                  <th width="140">参数</th>
                  <th width="70">类型</th>
                  <th width="120">默认值</th>
                  <th>当前值</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="opt in advancedOptions" :key="opt.name">
                  <td class="opt-name">{{ opt.name }}</td>
                  <td class="opt-type">{{ opt.option_type }}</td>
                  <td class="opt-default">{{ opt.default || '-' }}</td>
                  <td class="opt-input-td">

                    <input
                      v-if="opt.option_type === 'check'"
                      :aria-label="opt.name"
                      type="checkbox"
                      :checked="getCustomVal(opt.name) === 'true'"
                      @change="(e: any) => setCustomVal(opt.name, e.target.checked ? 'true' : 'false')"
                    />

                    <input
                      v-else-if="opt.option_type === 'spin'"
                      :aria-label="opt.name"
                      type="number"
                      :min="opt.min"
                      :max="opt.max"
                      :value="getCustomVal(opt.name)"
                      @input="(e: any) => setCustomVal(opt.name, e.target.value)"
                      class="adv-input"
                    />

                    <select
                      v-else-if="opt.option_type === 'combo'"
                      :aria-label="opt.name"
                      :value="getCustomVal(opt.name)"
                      @change="(e: any) => setCustomVal(opt.name, e.target.value)"
                      class="adv-select"
                    >
                      <option v-for="v in opt.vars" :key="v" :value="v">{{ v }}</option>
                    </select>

                    <input
                      v-else-if="opt.option_type === 'string'"
                      :aria-label="opt.name"
                      type="text"
                      :value="getCustomVal(opt.name)"
                      @input="(e: any) => setCustomVal(opt.name, e.target.value)"
                      class="adv-input-text"
                    />

                    <button
                      v-else-if="opt.option_type === 'button'"
                      class="adv-btn"
                      @click="triggerButtonOption(opt.name)"
                    >
                      执行
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <footer class="settings-modal-footer">
        <div v-if="engineSettings.lastError || saveSuccessMsg" class="footer-message">
          <p v-if="engineSettings.lastError" class="error-tip" role="alert">{{ engineSettings.lastError }}</p>
          <p v-else class="success-tip" role="status">{{ saveSuccessMsg }}</p>
        </div>
        <div class="footer-buttons">
          <button class="reset-btn" type="button" @click="handleResetDefaults">恢复默认</button>
          <div class="footer-right">
            <button class="cancel-btn" type="button" @click="closeModal">取消</button>
            <button class="save-btn" type="button" @click="handleSaveAndApply" :disabled="engineSettings.isApplying">
              {{ engineSettings.isApplying ? '保存中…' : '保存' }}
            </button>
          </div>
        </div>
      </footer>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { X, RotateCcw, Trash2, RefreshCw } from 'lucide-vue-next';
import { PIKAFISH_OFFICIAL_RELEASE, useEngineSettingsStore } from '../../stores/engineSettingsStore';
import { openUrl } from '@tauri-apps/plugin-opener';

const props = defineProps<{
  modelValue: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:modelValue', val: boolean): void;
}>();

const engineSettings = useEngineSettingsStore();
const desktop = typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const sections = [
  { id: 'resources', label: '资源' },
  { id: 'search', label: '搜索' },
  { id: 'strength', label: '棋力' },
  { id: 'info', label: '安装 / 状态' },
  { id: 'advanced', label: 'UCI' },
] as const;
const activeSection = ref<(typeof sections)[number]['id']>('resources');
const closeButton = ref<HTMLButtonElement>();
let opener: HTMLElement | null = null;
watch(() => props.modelValue, async open => {
  if (!open) return;
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  await nextTick();
  closeButton.value?.focus();
}, { immediate: true });

function keepFocus(event: KeyboardEvent) {
  const card = event.currentTarget as HTMLElement;
  const buttons = [...card.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(el => el.getClientRects().length);
  if (!buttons.length) return;
  const first = buttons[0], last = buttons[buttons.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
  if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
}
const saveSuccessMsg = ref('');
const externalPath = ref(engineSettings.configuredEnginePath);
const externalFeedback = ref('');
const option = (name: string) => engineSettings.availableOptions.find(item => item.name === name);
watch(() => props.modelValue, (open) => {
  if (open) {
    externalPath.value = engineSettings.configuredEnginePath;
    externalFeedback.value = '';
  }
});

const maxHardwareThreads = computed(() => {
  return Math.min(Math.max(2, navigator.hardwareConcurrency || 8), 64);
});

// Advanced options excluding standard ones handled in dedicated tabs
const standardNames = new Set([
  'Threads', 'Hash', 'MultiPV', 'Skill Level',
  'UCI_LimitStrength', 'UCI_Elo', 'Repetition Rule',
  'Clear Hash', 'EvalFile'
]);

const advancedOptions = computed(() => {
  return engineSettings.availableOptions.filter(o => !standardNames.has(o.name));
});

function getCustomVal(name: string): string {
  if (engineSettings.customOptions[name] !== undefined) {
    return engineSettings.customOptions[name];
  }
  const opt = engineSettings.availableOptions.find(o => o.name === name);
  return opt?.default || '';
}

function setCustomVal(name: string, val: string) {
  engineSettings.customOptions[name] = val;
}

function triggerButtonOption(name: string) {
  engineSettings.customOptions[name] = '';
}

function closeModal() {
  emit('update:modelValue', false);
  void nextTick(() => opener?.focus());
}

function setFullStrength() {
  engineSettings.enableFullStrength();
  saveSuccessMsg.value = '已选择全棋力预设，请保存并应用';
}

async function downloadOfficialPikafish() {
  try {
    await openUrl(PIKAFISH_OFFICIAL_RELEASE);
  } catch {
    externalFeedback.value = '未能打开浏览器，请访问：' + PIKAFISH_OFFICIAL_RELEASE;
  }
}

async function applyExternalEngine(path: string) {
  externalFeedback.value = '正在验证可执行文件与 NNUE…';
  const ok = await engineSettings.usePikafishBinary(path);
  if (ok) {
    externalPath.value = engineSettings.configuredEnginePath;
    externalFeedback.value = path ? `已启用 ${engineSettings.engineName}；实测搜索通过。` : '已切回内置皮卡鱼。';
  } else {
    externalFeedback.value = engineSettings.lastError || '无法启用皮卡鱼。';
  }
}

async function handleSaveAndApply() {
  saveSuccessMsg.value = '';
  const success = await engineSettings.applySettings();
  if (success) {
    saveSuccessMsg.value = '设置已保存';
    setTimeout(() => {
      saveSuccessMsg.value = '';
      closeModal();
    }, 1200);
  }
}

async function handleClearHash() {
  await engineSettings.clearHash();
}

async function handleRestartEngine() {
  if (confirm('确定要重新启动皮卡鱼引擎子进程吗？')) {
    const success = await engineSettings.restartEngine();
    if (success) {
      alert('引擎进程已成功重启');
    }
  }
}

async function handleRefreshStatus() {
  await engineSettings.fetchEngineStatus();
}

function handleResetDefaults() {
  if (confirm('确定恢复所有引擎配置为推荐默认值吗？')) {
    engineSettings.resetToDefaults();
    saveSuccessMsg.value = '已恢复默认参数';
    setTimeout(() => { saveSuccessMsg.value = ''; }, 1500);
  }
}
</script>

<style scoped>
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2000;
  display: grid;
  place-items: center;
  padding: 14px;
  background: rgb(31 40 34 / .42);
}

.settings-modal-card {
  width: min(100%, 600px);
  max-height: min(83dvh, 700px);
  min-width: 0;
  display: flex;
  flex-direction: column;
  color: var(--paper-ink);
  background: var(--paper-surface, #fcfaf5);
  color-scheme: light;
  border: 1px solid var(--paper-line);
  border-radius: 14px;
  box-shadow: 0 24px 68px rgb(30 39 34 / .22);
  overflow: hidden;
}

.settings-modal-header, .footer-buttons, .footer-right, .field-title-row,
.slider-row, .sub-input-row, .info-row, .engine-ctrl-actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.settings-modal-header {
  justify-content: space-between;
  padding: 12px 22px 5px;
  flex-shrink: 0;
}

.settings-modal-header h2 { margin: 0; font-size: clamp(18px, 3vw, 21px); font-weight: 650; letter-spacing: -.025em; }

.close-btn {
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  color: var(--paper-muted);
  background: transparent;
  border-radius: 6px;
  cursor: pointer;
}

.settings-tabs {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  border-bottom: 1px solid var(--paper-line);
  padding-inline: 20px;
  flex-shrink: 0;
}

.settings-tab-btn {
  padding: 10px 4px;
  min-height: 43px;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--paper-muted);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}

.settings-tab-btn[aria-pressed="true"] {
  color: var(--paper-accent);
  border-bottom-color: var(--paper-accent);
  font-weight: 650;
}

.settings-modal-body {
  min-height: 0;
  padding: 0 22px;
  overflow: auto;
  overscroll-behavior: contain;
  flex: 1 1 auto;
}

.settings-section { min-width: 0; }
.field-card {
  display: grid;
  gap: 10px;
  padding-block: 16px;
}
.field-card + .field-card { border-top: 1px solid var(--paper-line); }
.field-title-row, .info-row, .footer-buttons { justify-content: space-between; }
.field-label { font-weight: 600; }
.field-label, .sub-input-row, .sub-strength-box, .info-row { font-size: 14px; }
.slider-row { gap: 14px; }
.settings-slider { min-width: 0; width: 100%; margin: 0; cursor: pointer; }
.settings-slider, input[type="checkbox"] { accent-color: var(--paper-accent); }
.checkbox-input { width: 19px; height: 19px; margin: 3px; }

.num-input, .num-input-wide, .select-input, .adv-input, .adv-input-text, .adv-select {
  min-width: 0;
  max-width: 100%;
  border: 1px solid var(--paper-line);
  border-radius: 6px;
  padding: 7px 9px;
  min-height: 37px;
  box-sizing: border-box;
  background: var(--paper);
  color: var(--paper-ink);
  font: inherit;
  font-size: 14px;
  font-variant-numeric: tabular-nums;
}
.num-input { width: 78px; flex-shrink: 0; }
.num-input-wide { width: 110px; }
.select-input { width: 100%; }
.adv-input, .adv-input-text { width: 100%; }
.chip-group, .mode-select-row, .engine-ctrl-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

.chip-btn, .mode-chip, .small-action-btn, .secondary-btn, .adv-btn, .reset-btn, .cancel-btn, .save-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 11px;
  min-height: 36px;
  border: 1px solid var(--paper-line);
  border-radius: 6px;
  background: transparent;
  color: var(--paper-ink);
  font: inherit;
  font-size: 14px;
  cursor: pointer;
}
.chip-btn { min-width: 38px; }
.mode-chip { min-width: 58px; }
.chip-btn[aria-pressed="true"], .mode-chip[aria-pressed="true"] {
  color: var(--paper-accent);
  background: var(--paper-wash);
  border-color: var(--paper-accent);
  font-weight: 650;
}
button:not(:disabled):hover { background: var(--paper-wash); }
button:disabled { opacity: .5; cursor: not-allowed; }
.settings-modal-card :is(button, input, select, [tabindex]):focus-visible {
  outline: 2px solid var(--paper-accent);
  outline-offset: 1px;
}
.settings-tab-btn:focus-visible, .settings-modal-body:focus-visible { outline-offset: -3px; }

.sub-input-row { gap: 8px; flex-wrap: wrap; }
.sub-strength-box { display: grid; gap: 7px; padding-block-start: 6px; }
.unit-text, .info-label, .opt-type, .opt-default { color: var(--paper-muted); }

.info-row { min-height: 44px; padding-block: 8px; border-bottom: 1px solid var(--paper-line); }
.info-row .info-label { flex-shrink: 0; }
.info-val { text-align: end; overflow-wrap: anywhere; }
.path-text { font-size: 13px; }
.text-green { color: var(--paper-accent); }
.text-yellow { color: #72591f; }
.engine-ctrl-actions { padding-block: 16px; }
.external-engine-card { margin-bottom: 10px; }
.external-engine-actions { padding-block: 3px; }
.engine-small-note { color: var(--paper-muted); font-size: 12px; margin: 5px 0; overflow-wrap: anywhere; }
.path-input { box-sizing: border-box; width: 100%; padding: 7px; color: var(--paper-ink); background: transparent; border: 1px solid var(--paper-line); border-radius: 4px; }

.advanced-table-box { overflow: auto; margin-block: 12px; }
.advanced-table { width: 100%; min-width: 420px; border-collapse: collapse; text-align: start; font-size: 13px; }
.advanced-table :is(th, td) { padding: 7px 9px; border-bottom: 1px solid var(--paper-line); }
.advanced-table th { text-align: start; background: var(--paper); }
.empty-options { margin: 0; padding-block: 24px; color: var(--paper-muted); }

.settings-modal-footer { padding: 11px 22px; border-top: 1px solid var(--paper-line); flex-shrink: 0; }
.footer-message { margin-bottom: 8px; }
.footer-message p { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
.error-tip { color: #903523; }
.success-tip { color: var(--paper-accent); }
.reset-btn { border-color: transparent; color: var(--paper-muted); padding-inline: 7px; }
.save-btn { min-width: 70px; background: var(--paper-accent); border-color: var(--paper-accent); color: #fff; font-weight: 600; }
.save-btn:not(:disabled):hover { background: #284738; }

@media (max-width: 460px) {
  .modal-backdrop { padding: 10px; }
  .settings-modal-card { max-height: 91dvh; }
  .settings-modal-header, .settings-modal-body, .settings-modal-footer, .settings-tabs { padding-inline: 15px; }
  .footer-right { gap: 6px; }
}
</style>
