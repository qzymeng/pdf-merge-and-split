<!--
  组件名称: PdfPageEditor
  功能摘要: 独立的 PDF 页面元素编辑工作台，维护文字、图片、签名和矩形遮挡覆盖层。
  使用场景: 从页面预览进入编辑后全屏展示；元素以相对页面尺寸的坐标保存，导出时由 pdfService 写入 PDF。
-->
<template>
  <div class="pdf-page-editor">
    <header class="pdf-page-editor__topbar">
      <div class="pdf-page-editor__identity">
        <el-button class="pdf-page-editor__back" text @click="emit('back')">返回文件</el-button>
        <div class="pdf-page-editor__title">
          <span class="pdf-page-editor__eyebrow">页面编辑</span>
          <h1>{{ fileName || '未命名 PDF' }}</h1>
          <p>第 {{ pageNum }} 页 · {{ localElements.length }} 个页面元素</p>
        </div>
      </div>

      <div class="pdf-page-editor__actions">
        <span class="pdf-page-editor__save-state" :class="{ 'is-sampling': isSampling, 'is-dirty': isDirty }" aria-live="polite">
          {{ saveStateText }}
        </span>
        <el-button type="primary" :loading="isRendering" @click="saveElements">保存编辑</el-button>
      </div>
    </header>

    <main class="pdf-page-editor__workspace">
      <aside class="pdf-page-editor__tools" aria-label="添加页面元素">
        <div class="pdf-page-editor__panel-heading">
          <span>工具</span>
          <small>添加到当前页</small>
        </div>
        <el-button class="pdf-page-editor__tool" type="primary" plain @click="addText">文字</el-button>
        <el-button class="pdf-page-editor__tool" @click="addMask">遮挡块</el-button>
        <el-button class="pdf-page-editor__tool" @click="openImagePicker">图片 / 签名</el-button>
        <input
          ref="imageInputRef"
          class="pdf-page-editor__image-input"
          type="file"
          accept="image/png,image/jpeg"
          @change="handleImageChange"
        />

        <div class="pdf-page-editor__shortcut-note">
          <strong>操作提示</strong>
          <span>拖动移动 · 右下角缩放</span>
          <span>Delete 删除选中元素</span>
        </div>
      </aside>

      <section class="pdf-page-editor__canvas-panel" aria-label="PDF 页面画布">
        <div class="pdf-page-editor__canvas-heading">
          <span>页面画布</span>
          <span>{{ statusText }}</span>
        </div>
        <p v-if="errorText" class="pdf-page-editor__error" role="alert">{{ errorText }}</p>

        <div ref="canvasScrollRef" class="pdf-page-editor__canvas-scroll">
          <div
            ref="pageSurfaceRef"
            class="pdf-page-editor__page-surface"
            :class="{ 'is-sampling': isSampling }"
            :style="pageSurfaceStyle"
            @pointerdown="handleStagePointerDown"
          >
            <canvas ref="canvasRef"></canvas>
            <div class="pdf-page-editor__overlay" aria-label="可编辑页面元素">
              <div
                v-for="element in localElements"
                :key="element.id"
                class="pdf-page-editor__element"
                :class="[
                  `pdf-page-editor__element--${element.type}`,
                  { 'is-selected': element.id === selectedId }
                ]"
                :style="elementStyle(element)"
                tabindex="0"
                :aria-label="elementLabel(element)"
                @pointerdown.stop="startMove($event, element.id)"
                @keydown.delete.prevent="deleteSelected"
                @keydown.backspace.prevent="deleteSelected"
              >
                <span v-if="element.type === 'text'" class="pdf-page-editor__text">{{ element.text }}</span>
                <img v-else-if="element.type === 'image'" :src="element.src" alt="已添加图片元素" />
                <span
                  v-if="element.id === selectedId"
                  class="pdf-page-editor__resize-handle"
                  aria-label="拖动以缩放元素"
                  @pointerdown.stop="startResize($event, element.id)"
                ></span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <aside class="pdf-page-editor__inspector" aria-label="元素属性">
        <div class="pdf-page-editor__panel-heading">
          <span>属性</span>
          <small>{{ selectedElement ? inspectorTitle : '选择元素后编辑' }}</small>
        </div>

        <template v-if="selectedElement">
          <label v-if="selectedElement.type === 'text'" class="pdf-page-editor__field">
            <span>文字内容</span>
            <el-input v-model="selectedElement.text" type="textarea" :rows="5" resize="vertical" />
          </label>

          <label v-if="selectedElement.type === 'text'" class="pdf-page-editor__field">
            <span>字体大小</span>
            <el-input-number
              :model-value="displayFontSize"
              :min="10"
              :max="96"
              :step="1"
              controls-position="right"
              @update:model-value="updateFontSize"
            />
          </label>

          <label v-if="selectedElement.type !== 'image'" class="pdf-page-editor__field">
            <span>{{ selectedElement.type === 'mask' ? '遮挡颜色' : '文字颜色' }}</span>
            <span class="pdf-page-editor__color-control">
              <input v-model="selectedElement.color" type="color" aria-label="选择元素颜色" />
              <el-input v-model="selectedElement.color" maxlength="7" aria-label="输入颜色十六进制值" />
            </span>
          </label>

          <div v-if="selectedElement.type === 'mask'" class="pdf-page-editor__sampler">
            <div>
              <strong>从 PDF 取色</strong>
              <span>适合与原页面背景色对齐</span>
            </div>
            <el-button :type="isSampling ? 'primary' : 'default'" @click="startSampling">
              {{ isSampling ? '点击页面取色' : '使用吸管' }}
            </el-button>
          </div>

          <p v-if="selectedElement.type === 'mask'" class="pdf-page-editor__tip">
            遮挡块会作为不透明覆盖层写入导出的 PDF。
          </p>

          <el-button class="pdf-page-editor__delete" type="danger" plain @click="deleteSelected">删除元素</el-button>
        </template>

        <div v-else class="pdf-page-editor__empty-inspector">
          <strong>从左侧添加元素</strong>
          <p>选中页面上的元素后，可在此修改内容、颜色与大小。</p>
        </div>
      </aside>
    </main>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { renderPageToCanvas } from '../services/pdfService';

const props = defineProps({
  fileName: { type: String, default: '' },
  pageNum: { type: Number, required: true },
  pdfBytes: { type: Object, default: null },
  elements: { type: Array, default: () => [] }
});

const emit = defineEmits(['back', 'save']);

const canvasRef = ref(null);
const pageSurfaceRef = ref(null);
const canvasScrollRef = ref(null);
const imageInputRef = ref(null);
const localElements = ref([]);
const selectedId = ref(null);
const isSampling = ref(false);
const isRendering = ref(false);
const errorText = ref('');
const transformState = ref(null);
const pageDisplayWidth = ref(600);
const renderedCanvasWidth = ref(0);
const availableCanvasWidth = ref(0);
let pageResizeObserver = null;
let canvasViewportObserver = null;

const selectedElement = computed(() =>
  localElements.value.find(element => element.id === selectedId.value) || null
);
const inspectorTitle = computed(() => {
  const type = selectedElement.value?.type;
  return type === 'text' ? '文字属性' : type === 'mask' ? '遮挡块属性' : '图片 / 签名属性';
});
const isDirty = computed(() => JSON.stringify(localElements.value) !== JSON.stringify(props.elements || []));
const saveStateText = computed(() => {
  if (isSampling.value) return '取色中';
  return isDirty.value ? '未保存的编辑' : '已保存';
});
const statusText = computed(() => {
  if (isSampling.value) return '取色中：点击页面任意像素，按 Esc 取消。';
  if (selectedElement.value) return '拖动元素移动，拖动右下角控制点缩放。';
  return '从左侧添加元素，选中后在右侧编辑属性。';
});
const displayFontSize = computed(() => {
  if (!selectedElement.value) return 18;
  return Math.round(selectedElement.value.fontSize * pageDisplayWidth.value);
});
const pageSurfaceStyle = computed(() => {
  if (!renderedCanvasWidth.value || !availableCanvasWidth.value) return {};
  return { width: `${Math.min(renderedCanvasWidth.value, availableCanvasWidth.value)}px` };
});

async function initializeEditor() {
  localElements.value = cloneElements(props.elements);
  selectedId.value = null;
  isSampling.value = false;
  errorText.value = '';
  await nextTick();
  await renderPage();
}

watch(() => props.elements, elements => {
  localElements.value = cloneElements(elements);
}, { deep: true });

watch(() => [props.pdfBytes, props.pageNum], initializeEditor);

onMounted(async () => {
  window.addEventListener('keydown', handleWindowKeyDown);
  observeCanvasViewport();
  await initializeEditor();
});
onUnmounted(() => {
  pageResizeObserver?.disconnect();
  canvasViewportObserver?.disconnect();
  window.removeEventListener('keydown', handleWindowKeyDown);
  window.removeEventListener('pointermove', handlePointerMove);
  window.removeEventListener('pointerup', finishTransform);
});

/**
 * 重新渲染当前 PDF 页面。画布保持原始像素数据，供吸管直接读取颜色。
 * @returns {Promise<void>}
 */
async function renderPage() {
  if (!canvasRef.value || !props.pdfBytes || !props.pageNum || isRendering.value) return;
  isRendering.value = true;
  try {
    await renderPageToCanvas(props.pdfBytes, props.pageNum, canvasRef.value, 1.45);
    renderedCanvasWidth.value = canvasRef.value.width;
    await nextTick();
    observeCanvasViewport();
    observePageSurface();
  } catch (error) {
    errorText.value = `页面加载失败：${error.message}`;
  } finally {
    isRendering.value = false;
  }
}

function addText() {
  const element = {
    id: createElementId(),
    type: 'text',
    x: 0.18,
    y: 0.18,
    width: 0.42,
    height: 0.12,
    text: '输入文字',
    color: '#111827',
    fontSize: 0.03
  };
  localElements.value.push(element);
  selectedId.value = element.id;
}

function addMask() {
  const element = {
    id: createElementId(),
    type: 'mask',
    x: 0.22,
    y: 0.22,
    width: 0.3,
    height: 0.09,
    color: '#ffffff'
  };
  localElements.value.push(element);
  selectedId.value = element.id;
}

function openImagePicker() {
  errorText.value = '';
  imageInputRef.value?.click();
}

/**
 * 读取用户选择的图片，将其作为可编辑图片或签名元素保存在当前页面。
 * @param {Event} event - 文件输入框 change 事件。
 * @returns {Promise<void>}
 */
async function handleImageChange(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (!['image/png', 'image/jpeg'].includes(file.type)) {
    errorText.value = '仅支持 PNG 或 JPG 图片。';
    return;
  }
  if (file.size > 5 * 1024 * 1024) {
    errorText.value = '图片不能超过 5 MB，以免影响本地保存和导出速度。';
    return;
  }

  let source;
  try {
    source = await readFileAsDataUrl(file);
  } catch (error) {
    errorText.value = error.message || '图片读取失败，请重试。';
    return;
  }
  const element = {
    id: createElementId(),
    type: 'image',
    x: 0.2,
    y: 0.2,
    width: 0.26,
    height: 0.16,
    src: source
  };
  localElements.value.push(element);
  selectedId.value = element.id;
}

function startSampling() {
  if (selectedElement.value?.type !== 'mask') return;
  isSampling.value = true;
}

function handleStagePointerDown(event) {
  if (isSampling.value) {
    samplePageColor(event);
    return;
  }
  if (event.target === event.currentTarget || event.target === canvasRef.value) selectedId.value = null;
}

function samplePageColor(event) {
  const canvas = canvasRef.value;
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const x = Math.min(canvas.width - 1, Math.max(0, Math.floor((event.clientX - rect.left) * canvas.width / rect.width)));
  const y = Math.min(canvas.height - 1, Math.max(0, Math.floor((event.clientY - rect.top) * canvas.height / rect.height)));
  const pixel = canvas.getContext('2d').getImageData(x, y, 1, 1).data;
  const color = `#${[pixel[0], pixel[1], pixel[2]].map(value => value.toString(16).padStart(2, '0')).join('')}`;

  if (selectedElement.value?.type === 'mask') selectedElement.value.color = color;
  isSampling.value = false;
}

function startMove(event, elementId) {
  if (isSampling.value) {
    samplePageColor(event);
    return;
  }
  const element = findElement(elementId);
  if (!element) return;
  selectedId.value = elementId;
  beginTransform(event, 'move', element);
}

function startResize(event, elementId) {
  const element = findElement(elementId);
  if (!element) return;
  beginTransform(event, 'resize', element);
}

function beginTransform(event, mode, element) {
  const surface = pageSurfaceRef.value;
  if (!surface) return;
  event.preventDefault();
  transformState.value = {
    mode,
    elementId: element.id,
    startX: event.clientX,
    startY: event.clientY,
    origin: { x: element.x, y: element.y, width: element.width, height: element.height },
    rect: surface.getBoundingClientRect()
  };
  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', finishTransform, { once: true });
}

function handlePointerMove(event) {
  const state = transformState.value;
  const element = state && findElement(state.elementId);
  if (!state || !element) return;
  const deltaX = (event.clientX - state.startX) / state.rect.width;
  const deltaY = (event.clientY - state.startY) / state.rect.height;

  if (state.mode === 'move') {
    element.x = clamp(state.origin.x + deltaX, 0, 1 - element.width);
    element.y = clamp(state.origin.y + deltaY, 0, 1 - element.height);
  } else {
    element.width = clamp(state.origin.width + deltaX, 0.05, 1 - element.x);
    element.height = clamp(state.origin.height + deltaY, 0.04, 1 - element.y);
  }
}

function finishTransform() {
  transformState.value = null;
  window.removeEventListener('pointermove', handlePointerMove);
}

function updateFontSize(value) {
  if (!selectedElement.value) return;
  selectedElement.value.fontSize = clamp(Number(value) / pageDisplayWidth.value, 0.012, 0.14);
}

function deleteSelected() {
  if (!selectedId.value) return;
  localElements.value = localElements.value.filter(element => element.id !== selectedId.value);
  selectedId.value = null;
  isSampling.value = false;
}

function handleWindowKeyDown(event) {
  const tagName = event.target?.tagName;
  if (tagName === 'INPUT' || tagName === 'TEXTAREA') return;
  if (event.key === 'Escape') {
    if (isSampling.value) {
      isSampling.value = false;
    } else {
      selectedId.value = null;
    }
  }
  if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId.value) {
    event.preventDefault();
    deleteSelected();
  }
}

function saveElements() {
  const elements = cloneElements(localElements.value).map(element => ({
    ...element,
    color: element.type === 'text'
      ? normalizeColor(element.color, '#111827')
      : element.type === 'mask'
        ? normalizeColor(element.color, '#ffffff')
        : element.color
  }));
  emit('save', elements);
}

function elementStyle(element) {
  return {
    left: `${element.x * 100}%`,
    top: `${element.y * 100}%`,
    width: `${element.width * 100}%`,
    height: `${element.height * 100}%`,
    color: element.color || '#111827',
    backgroundColor: element.type === 'mask' ? normalizeColor(element.color) : 'transparent',
    fontSize: `${Math.max(10, (element.fontSize || 0.03) * pageDisplayWidth.value)}px`
  };
}

function elementLabel(element) {
  if (element.type === 'text') return `文字元素：${element.text || '空文字'}`;
  if (element.type === 'mask') return '矩形遮挡块';
  return '图片或签名元素';
}

function findElement(elementId) {
  return localElements.value.find(element => element.id === elementId);
}

function createElementId() {
  return `element_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function cloneElements(elements) {
  return JSON.parse(JSON.stringify(elements || []));
}

function normalizeColor(value, fallback = '#ffffff') {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('图片读取失败'));
    reader.readAsDataURL(file);
  });
}

function observePageSurface() {
  pageResizeObserver?.disconnect();
  if (!pageSurfaceRef.value) return;
  const updateWidth = () => {
    pageDisplayWidth.value = pageSurfaceRef.value?.clientWidth || 600;
  };
  updateWidth();
  pageResizeObserver = new ResizeObserver(updateWidth);
  pageResizeObserver.observe(pageSurfaceRef.value);
}

/**
 * 监听工作台中间画布区域的可用宽度。横向 PDF 会按该宽度缩放显示，保留纵向滚动而不产生横向裁切。
 * @returns {void}
 */
function observeCanvasViewport() {
  canvasViewportObserver?.disconnect();
  if (!canvasScrollRef.value) return;

  const updateAvailableWidth = () => {
    const container = canvasScrollRef.value;
    const styles = window.getComputedStyle(container);
    const horizontalPadding = parseFloat(styles.paddingLeft) + parseFloat(styles.paddingRight);
    availableCanvasWidth.value = Math.max(1, container.clientWidth - horizontalPadding);
  };

  updateAvailableWidth();
  canvasViewportObserver = new ResizeObserver(updateAvailableWidth);
  canvasViewportObserver.observe(canvasScrollRef.value);
}
</script>

<style scoped>
.pdf-page-editor {
  --editor-ink: #172033;
  --editor-muted: #667085;
  --editor-line: #d9e0ea;
  --editor-panel: #ffffff;
  --editor-surface: #eaf0f6;
  --editor-accent: #2563eb;
  min-height: 100dvh;
  color: var(--editor-ink);
  background: #f8fafc;
  font-family: Inter, "PingFang SC", "Microsoft YaHei", sans-serif;
}

.pdf-page-editor__topbar {
  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  min-height: 80px;
  padding: 12px clamp(16px, 3vw, 40px);
  border-bottom: 1px solid var(--editor-line);
  background: rgba(255, 255, 255, 0.94);
  backdrop-filter: blur(14px);
}

.pdf-page-editor__identity,
.pdf-page-editor__actions {
  display: flex;
  align-items: center;
  gap: 16px;
  min-width: 0;
}

.pdf-page-editor__back {
  flex: none;
  color: #344054;
  font-weight: 600;
}

.pdf-page-editor__title {
  min-width: 0;
}

.pdf-page-editor__eyebrow,
.pdf-page-editor__panel-heading > span,
.pdf-page-editor__canvas-heading > span:first-child {
  color: var(--editor-accent);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
}

.pdf-page-editor__title h1 {
  overflow: hidden;
  max-width: min(48vw, 640px);
  margin: 2px 0;
  font-size: 17px;
  font-weight: 700;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pdf-page-editor__title p,
.pdf-page-editor__panel-heading small {
  margin: 0;
  color: var(--editor-muted);
  font-size: 12px;
  line-height: 1.4;
}

.pdf-page-editor__save-state {
  color: var(--editor-muted);
  font-size: 13px;
}

.pdf-page-editor__save-state.is-dirty {
  color: #b54708;
}

.pdf-page-editor__save-state.is-sampling {
  color: var(--editor-accent);
  font-weight: 600;
}

.pdf-page-editor__actions :deep(.el-button) {
  min-width: 96px;
  min-height: 40px;
  font-weight: 600;
}

.pdf-page-editor__workspace {
  display: grid;
  grid-template-columns: 188px minmax(0, 1fr) 288px;
  min-height: calc(100dvh - 81px);
}

.pdf-page-editor__tools,
.pdf-page-editor__inspector {
  padding: 24px 16px;
  background: var(--editor-panel);
}

.pdf-page-editor__tools {
  display: flex;
  flex-direction: column;
  gap: 10px;
  border-right: 1px solid var(--editor-line);
}

.pdf-page-editor__inspector {
  border-left: 1px solid var(--editor-line);
}

.pdf-page-editor__panel-heading {
  display: grid;
  gap: 4px;
  margin: 0 4px 10px;
}

.pdf-page-editor__tool {
  justify-content: flex-start;
  width: 100%;
  min-height: 42px;
  margin: 0;
  color: #344054;
  border-color: transparent;
  background: #f8fafc;
  font-weight: 600;
}

.pdf-page-editor__tool:first-of-type {
  color: var(--editor-accent);
  border-color: #bfd5ff;
  background: #eff6ff;
}

.pdf-page-editor__image-input {
  display: none;
}

.pdf-page-editor__shortcut-note {
  display: grid;
  gap: 5px;
  margin-top: 14px;
  padding: 16px 4px 0;
  border-top: 1px solid var(--editor-line);
  color: var(--editor-muted);
  font-size: 12px;
  line-height: 1.55;
}

.pdf-page-editor__shortcut-note strong {
  color: #475467;
  font-size: 12px;
}

.pdf-page-editor__canvas-panel {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 18px clamp(16px, 2.4vw, 32px) 28px;
  background-color: var(--editor-surface);
  background-image: radial-gradient(#c8d2de 0.8px, transparent 0.8px);
  background-size: 16px 16px;
}

.pdf-page-editor__canvas-heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 20px;
  min-height: 26px;
  margin-bottom: 10px;
}

.pdf-page-editor__canvas-heading > span:last-child {
  overflow: hidden;
  color: #667085;
  font-size: 12px;
  line-height: 1.4;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pdf-page-editor__error {
  margin: 0 0 12px;
  color: #b42318;
  font-size: 13px;
}

.pdf-page-editor__canvas-scroll {
  display: flex;
  flex: 1;
  align-items: flex-start;
  justify-content: center;
  min-height: 540px;
  overflow-x: hidden;
  overflow-y: auto;
  padding: 22px;
}

.pdf-page-editor__page-surface {
  position: relative;
  display: inline-block;
  flex: none;
  line-height: 0;
  vertical-align: top;
  background: #fff;
  max-width: 100%;
  box-shadow: 0 16px 36px rgba(15, 23, 42, 0.18), 0 2px 8px rgba(15, 23, 42, 0.08);
}

.pdf-page-editor__page-surface.is-sampling,
.pdf-page-editor__page-surface.is-sampling * {
  cursor: crosshair !important;
}

.pdf-page-editor__page-surface canvas {
  display: block;
  width: 100%;
  max-width: none;
  height: auto;
  background: #fff;
}

.pdf-page-editor__overlay {
  position: absolute;
  inset: 0;
  line-height: 1.35;
}

.pdf-page-editor__element {
  position: absolute;
  display: flex;
  box-sizing: border-box;
  align-items: flex-start;
  overflow: visible;
  cursor: move;
  outline: 1px solid transparent;
  touch-action: none;
}

.pdf-page-editor__element:focus-visible,
.pdf-page-editor__element.is-selected {
  z-index: 2;
  outline: 2px solid var(--editor-accent);
  box-shadow: 0 0 0 3px rgba(37, 99, 235, 0.18);
}

.pdf-page-editor__element--text {
  padding: 2px 4px;
  white-space: pre-wrap;
  word-break: break-word;
  background: rgba(255, 255, 255, 0.08);
}

.pdf-page-editor__text {
  width: 100%;
}

.pdf-page-editor__element--image img {
  width: 100%;
  height: 100%;
  object-fit: fill;
  pointer-events: none;
}

.pdf-page-editor__resize-handle {
  position: absolute;
  right: -7px;
  bottom: -7px;
  width: 14px;
  height: 14px;
  border: 2px solid #fff;
  border-radius: 50%;
  background: var(--editor-accent);
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.35);
  cursor: nwse-resize;
}

.pdf-page-editor__field {
  display: grid;
  gap: 7px;
  margin: 0 0 18px;
  color: #344054;
  font-size: 13px;
  font-weight: 600;
}

.pdf-page-editor__field :deep(.el-input-number) {
  width: 100%;
}

.pdf-page-editor__color-control {
  display: grid;
  grid-template-columns: 40px minmax(0, 1fr);
  gap: 8px;
  align-items: center;
}

.pdf-page-editor__color-control input[type='color'] {
  width: 40px;
  height: 36px;
  padding: 2px;
  border: 1px solid var(--editor-line);
  border-radius: 6px;
  cursor: pointer;
}

.pdf-page-editor__sampler {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  margin: 2px 0 12px;
  padding: 12px 0;
  border-top: 1px solid var(--editor-line);
  border-bottom: 1px solid var(--editor-line);
}

.pdf-page-editor__sampler div {
  display: grid;
  gap: 3px;
}

.pdf-page-editor__sampler strong {
  color: #344054;
  font-size: 13px;
}

.pdf-page-editor__sampler span,
.pdf-page-editor__tip,
.pdf-page-editor__empty-inspector p {
  margin: 0;
  color: var(--editor-muted);
  font-size: 12px;
  line-height: 1.55;
}

.pdf-page-editor__sampler :deep(.el-button) {
  margin: 0;
}

.pdf-page-editor__tip {
  margin-bottom: 18px;
}

.pdf-page-editor__delete {
  width: 100%;
  min-height: 40px;
  margin-top: 4px;
}

.pdf-page-editor__empty-inspector {
  padding-top: 8px;
}

.pdf-page-editor__empty-inspector strong {
  display: block;
  margin-bottom: 6px;
  color: #344054;
  font-size: 14px;
}

@media (max-width: 1024px) {
  .pdf-page-editor__workspace {
    grid-template-columns: 156px minmax(0, 1fr) 256px;
  }

  .pdf-page-editor__canvas-scroll {
    padding: 14px;
  }
}

@media (max-width: 860px) {
  .pdf-page-editor__workspace {
    grid-template-columns: minmax(0, 1fr);
  }

  .pdf-page-editor__tools {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    padding: 16px;
    border-right: 0;
    border-bottom: 1px solid var(--editor-line);
  }

  .pdf-page-editor__tools .pdf-page-editor__panel-heading,
  .pdf-page-editor__shortcut-note {
    grid-column: 1 / -1;
  }

  .pdf-page-editor__shortcut-note {
    display: none;
  }

  .pdf-page-editor__canvas-scroll {
    min-height: 480px;
  }

  .pdf-page-editor__inspector {
    padding: 22px 16px;
    border-top: 1px solid var(--editor-line);
    border-left: 0;
  }
}

@media (max-width: 560px) {
  .pdf-page-editor__topbar {
    align-items: stretch;
    flex-direction: column;
    gap: 10px;
    min-height: auto;
  }

  .pdf-page-editor__identity,
  .pdf-page-editor__actions {
    justify-content: space-between;
  }

  .pdf-page-editor__title h1 {
    max-width: 58vw;
  }

  .pdf-page-editor__save-state {
    display: none;
  }

  .pdf-page-editor__tools {
    grid-template-columns: 1fr;
  }

  .pdf-page-editor__canvas-panel {
    padding: 14px 0 18px;
  }

  .pdf-page-editor__canvas-heading {
    padding: 0 16px;
  }

  .pdf-page-editor__canvas-heading > span:last-child {
    max-width: 58vw;
  }

  .pdf-page-editor__canvas-scroll {
    min-height: 360px;
    padding: 14px 10px;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .pdf-page-editor__element,
  .pdf-page-editor__tool,
  .pdf-page-editor :deep(.el-button) {
    transition: box-shadow 160ms ease, border-color 160ms ease, background-color 160ms ease, color 160ms ease;
  }
}
</style>
