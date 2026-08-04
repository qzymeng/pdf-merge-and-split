<!--
  组件名称: PdfPageEditor
  功能摘要: 独立的 PDF 页面元素编辑工作台，维护文字、图片、签名和矩形遮挡覆盖层。
  使用场景: 从页面预览进入编辑后全屏展示；元素以相对页面尺寸的坐标保存，导出时由 pdfService 写入 PDF。
-->
<template>
  <div class="pdf-page-editor">
    <header class="pdf-page-editor__topbar">
      <div class="pdf-page-editor__identity">
        <el-button class="pdf-page-editor__back" text @click="handleBack">返回文件</el-button>
        <div class="pdf-page-editor__title">
          <span class="pdf-page-editor__eyebrow">页面编辑</span>
          <h1>{{ fileName || '未命名 PDF' }}</h1>
          <p>第 {{ pageNum }} 页 · 识别 {{ sourceTextCount }} 个文字块 · {{ savedElementCount }} 项修改</p>
        </div>
      </div>

      <div class="pdf-page-editor__actions">
        <span class="pdf-page-editor__save-state" :class="{ 'is-sampling': isSampling, 'is-dirty': isDirty }" aria-live="polite">
          {{ saveStateText }}
        </span>
        <el-button-group class="pdf-page-editor__history-actions" aria-label="编辑历史操作">
          <el-tooltip content="撤销 (Ctrl+Z)" placement="bottom">
            <el-button :icon="RefreshLeft" :disabled="!canUndoElements" aria-label="撤销" @click="requestHistoryAction('undo')" />
          </el-tooltip>
          <el-tooltip content="重做 (Ctrl+Y 或 Ctrl+Shift+Z)" placement="bottom">
            <el-button :icon="RefreshRight" :disabled="!canRedoElements" aria-label="重做" @click="requestHistoryAction('redo')" />
          </el-tooltip>
        </el-button-group>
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
        <aside class="pdf-page-editor__canvas-float" aria-label="页面操作提示与缩放控制">
          <div class="pdf-page-editor__canvas-float-status" aria-live="polite">
            <span class="pdf-page-editor__canvas-float-label">页面画布</span>
            <span>{{ statusText }}</span>
            <span class="pdf-page-editor__canvas-float-source">{{ sourceTextStatus }}</span>
          </div>
          <p v-if="errorText" class="pdf-page-editor__canvas-float-error" role="alert">{{ errorText }}</p>
          <div class="pdf-page-editor__zoom-control" aria-label="页面缩放控制">
            <el-button text size="small" :disabled="viewZoom <= 50" @click="changeCanvasZoom(-10)">缩小</el-button>
            <strong>{{ viewZoom }}%</strong>
            <el-button text size="small" @click="fitCanvasToWorkspace">适应</el-button>
            <el-button text size="small" :disabled="viewZoom >= 200" @click="changeCanvasZoom(10)">放大</el-button>
          </div>
        </aside>

        <div
          ref="canvasScrollRef"
          class="pdf-page-editor__canvas-scroll"
          :class="{ 'is-zoomed': viewZoom > 100 }"
          @pointerdown="handleScrollPointerDown"
        >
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
                v-show="needsOriginalCover(element)"
                :key="`source-cover-${element.id}`"
                class="pdf-page-editor__source-cover"
                :style="sourceCoverStyle(element)"
                aria-hidden="true"
              ></div>
              <div
                v-for="element in localElements"
                v-show="!element.deleted"
                :key="element.id"
                class="pdf-page-editor__element"
                :class="[
                  `pdf-page-editor__element--${element.type}`,
                  {
                    'is-selected': element.id === selectedId,
                    'is-source-text': Boolean(element.sourceTextId),
                    'is-editing': element.id === editingTextId
                  }
                ]"
                :style="elementStyle(element)"
                tabindex="0"
                :aria-label="elementLabel(element)"
                @pointerdown.stop="startMove($event, element.id)"
                @dblclick.stop="startTextEditing(element.id)"
                @keydown.delete.prevent="deleteSelected"
                @keydown.backspace.prevent="deleteSelected"
              >
                <template v-if="element.type === 'text' && shouldRenderText(element)">
                  <!--
                    编辑态：内容由 startTextEditing 命令式写入，模板不做插值。
                    否则每次输入都会改动 element.text，触发 Vue 重写文本节点，光标被重置到开头。
                  -->
                  <span
                    v-if="element.id === editingTextId"
                    :ref="node => setTextEditorRef(element.id, node)"
                    class="pdf-page-editor__text"
                    contenteditable="true"
                    aria-label="正在编辑 PDF 文字"
                    @pointerdown.stop="handleTextPointerDown($event, element)"
                    @input="updateTextContent($event, element.id)"
                    @blur="finishTextEditing($event, element.id)"
                  ></span>
                  <!-- 展示态：随 element.text 响应式更新，可反映属性面板文本框的修改 -->
                  <span
                    v-else
                    class="pdf-page-editor__text"
                    @pointerdown.stop="handleTextPointerDown($event, element)"
                  >{{ element.text }}</span>
                </template>
                <!--
                  未改动的原图已在底图画布中，不重复渲染 img，只保留透明容器供点选；
                  一旦移动/缩放（hasSourceImageChanges）或为用户新增图片则渲染 img。
                -->
                <img
                  v-else-if="element.type === 'image' && shouldRenderImage(element)"
                  :src="element.src"
                  alt="已添加图片元素"
                />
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
              :min="6"
              :max="160"
              :step="1"
              controls-position="right"
              @update:model-value="updateFontSize"
            />
          </label>

          <label v-if="selectedElement.type === 'text'" class="pdf-page-editor__field">
            <span>字体</span>
            <el-select v-model="selectedElement.fontFamily" aria-label="选择文字字体">
              <el-option label="默认无衬线" value="sans-serif" />
              <el-option label="默认衬线" value="serif" />
              <el-option label="Arial" value="Arial" />
              <el-option label="Microsoft YaHei（微软雅黑）" value="Microsoft YaHei" />
              <el-option label="SimSun（宋体）" value="SimSun" />
              <el-option label="KaiTi（楷体）" value="KaiTi" />
              <el-option label="FangSong（仿宋）" value="FangSong" />
              <el-option label="Times New Roman" value="Times New Roman" />
              <el-option label="Georgia" value="Georgia" />
              <el-option label="Courier New" value="Courier New" />
            </el-select>
          </label>

          <label v-if="selectedElement.type === 'text'" class="pdf-page-editor__field">
            <span>字重</span>
            <el-select v-model="selectedElement.fontWeight" aria-label="选择文字字重">
              <el-option label="细体 300" :value="300" />
              <el-option label="常规 400" :value="400" />
              <el-option label="中等 500" :value="500" />
              <el-option label="半粗 600" :value="600" />
              <el-option label="粗体 700" :value="700" />
              <el-option label="特粗 800" :value="800" />
            </el-select>
          </label>

          <label v-if="selectedElement.type === 'text'" class="pdf-page-editor__field">
            <span>对齐方式</span>
            <el-radio-group v-model="selectedElement.textAlign" aria-label="选择文字对齐方式">
              <el-radio-button label="left">左对齐</el-radio-button>
              <el-radio-button label="center">居中</el-radio-button>
              <el-radio-button label="right">右对齐</el-radio-button>
            </el-radio-group>
          </label>

          <label v-if="selectedElement.type !== 'image'" class="pdf-page-editor__field">
            <span>{{ selectedElement.type === 'mask' ? '遮挡颜色' : '文字颜色' }}</span>
            <span class="pdf-page-editor__color-control">
              <input v-model="selectedElement.color" type="color" aria-label="选择元素颜色" />
              <el-input v-model="selectedElement.color" maxlength="7" aria-label="输入颜色十六进制值" />
            </span>
          </label>

          <label v-if="selectedElement.sourceTextId || selectedElement.sourceImageId" class="pdf-page-editor__field">
            <span>原区域遮挡色</span>
            <span class="pdf-page-editor__color-control">
              <input v-model="selectedElement.backgroundColor" type="color" aria-label="选择原区域背景色" />
              <el-input v-model="selectedElement.backgroundColor" maxlength="7" aria-label="输入原区域背景色十六进制值" />
            </span>
          </label>

          <div v-if="selectedElement.type === 'mask' || selectedElement.sourceTextId || selectedElement.sourceImageId" class="pdf-page-editor__sampler">
            <div>
              <strong>{{ selectedElement.type === 'mask' ? '从 PDF 取色' : '提取原区域背景色' }}</strong>
              <span>点击页面任意位置取色，让遮挡层与原页面背景对齐</span>
            </div>
            <el-button :type="isSampling ? 'primary' : 'default'" @click="startSampling">
              {{ isSampling ? '点击页面取色' : '使用吸管' }}
            </el-button>
          </div>

          <p v-if="selectedElement.type === 'mask' || selectedElement.sourceTextId || selectedElement.sourceImageId" class="pdf-page-editor__tip">
            {{ sourceCoverTip }}
          </p>

          <el-button class="pdf-page-editor__delete" type="danger" plain @click="deleteSelected">删除元素</el-button>
        </template>

        <div v-else class="pdf-page-editor__empty-inspector">
          <strong>从左侧添加元素</strong>
          <p>选中页面上的元素后，可在此修改内容、颜色与大小。</p>
        </div>
      </aside>
    </main>

    <!--
      小屏遮罩：编辑页依赖三栏布局与精细指针操作，窄屏无法胜任。
      显隐完全交给 CSS 媒体查询（≤860px，与工作区塌成单列的断点一致），
      无需 JS 监听，避免额外状态。
    -->
    <div class="pdf-page-editor__mobile-guard" role="alertdialog" aria-modal="true" aria-labelledby="editor-guard-title">
      <div class="pdf-page-editor__mobile-guard-card">
        <span class="pdf-page-editor__mobile-guard-icon">
          <el-icon><Monitor /></el-icon>
        </span>
        <h2 id="editor-guard-title">请使用电脑或大屏幕设备</h2>
        <p>页面编辑需要更宽的屏幕来精确操作元素，请切换到电脑或平板横屏后再进入编辑。</p>
        <el-button type="primary" plain @click="emit('back')">返回文件</el-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { RefreshLeft, RefreshRight, Monitor } from '@element-plus/icons-vue';
import { getPageImages, getPageTextBlocks, inferTextBlockColors, renderPageToCanvas } from '../services/pdfService';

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
const sourceTextBlocks = ref([]);
const sourceImageBlocks = ref([]);
const selectedId = ref(null);
const editingTextId = ref(null);
const isSampling = ref(false);
const panState = ref(null);
const isRendering = ref(false);
const isExtractingText = ref(false);
const isExtractingImage = ref(false);
const errorText = ref('');
const transformState = ref(null);
const pageDisplayWidth = ref(600);
const renderedCanvasWidth = ref(0);
const availableCanvasWidth = ref(0);
const viewZoom = ref(100);
let pageResizeObserver = null;
let canvasViewportObserver = null;
const textEditorRefs = new Map();
// 复用同一离屏画布测量文字宽度，避免每次输入新建 canvas。
const measureCanvas = document.createElement('canvas');

// 页面元素的撤销/重做独立于主页面的文件排序历史：只记录当前页可持久化元素的快照。
// 每次打开页面重建，不写 localStorage，退出即释放。
const elementUndoStack = ref([]);
const elementRedoStack = ref([]);
let isHistoryRestoring = false;
const canUndoElements = computed(() => elementUndoStack.value.length > 1);
const canRedoElements = computed(() => elementRedoStack.value.length > 0);

const selectedElement = computed(() =>
  localElements.value.find(element => element.id === selectedId.value) || null
);
const inspectorTitle = computed(() => {
  if (selectedElement.value?.sourceTextId) return '原 PDF 文字属性';
  if (selectedElement.value?.sourceImageId) return '原 PDF 图片属性';
  const type = selectedElement.value?.type;
  return type === 'text' ? '文字属性' : type === 'mask' ? '遮挡块属性' : '图片 / 签名属性';
});
// 属性面板遮挡说明：遮挡块、原文字、原图片三种情形文案不同。
const sourceCoverTip = computed(() => {
  if (selectedElement.value?.sourceTextId) return '保存后将遮挡原文字区域，再以当前样式绘制新文字。';
  if (selectedElement.value?.sourceImageId) return '移动或缩放原图后，将用遮挡色盖住原始位置，再在新位置绘制图片。';
  return '遮挡块会作为不透明覆盖层写入导出的 PDF。';
});
const sourceTextCount = computed(() => sourceTextBlocks.value.length);
const sourceImageCount = computed(() => sourceImageBlocks.value.length);
const persistedElements = computed(() => localElements.value.filter(shouldPersistElement));
const savedElementCount = computed(() => persistedElements.value.length);
const isDirty = computed(() => JSON.stringify(persistedElements.value) !== JSON.stringify(props.elements || []));
const saveStateText = computed(() => {
  if (isSampling.value) return '取色中';
  return isDirty.value ? '正在自动保存…' : '已自动保存';
});
const statusText = computed(() => {
  if (isSampling.value) return '取色中 · 点击页面取色，Esc 取消';
  if (editingTextId.value) return '正在编辑文字';
  if (selectedElement.value) return '拖动移动 · 右下角缩放';
  return sourceTextCount.value ? '双击原文字即可修改' : '从左侧添加元素后编辑';
});
const sourceTextStatus = computed(() => {
  if (isExtractingText.value || isExtractingImage.value) return '正在识别原文字与图片';
  const parts = [];
  if (sourceTextCount.value) parts.push(`${sourceTextCount.value} 个文字块`);
  if (sourceImageCount.value) parts.push(`${sourceImageCount.value} 张图片`);
  return parts.length ? `已识别 ${parts.join(' · ')}` : '未识别可编辑原文字或图片';
});
const displayFontSize = computed(() => {
  if (!selectedElement.value) return 18;
  return Math.round(selectedElement.value.fontSize * pageDisplayWidth.value);
});
const pageSurfaceStyle = computed(() => {
  if (!renderedCanvasWidth.value || !availableCanvasWidth.value) return {};
  const fittedWidth = Math.min(renderedCanvasWidth.value, availableCanvasWidth.value);
  return { width: `${Math.round(fittedWidth * viewZoom.value / 100)}px` };
});

async function initializeEditor() {
  sourceTextBlocks.value = [];
  sourceImageBlocks.value = [];
  localElements.value = mergeWithSourceElements(props.elements);
  selectedId.value = null;
  editingTextId.value = null;
  isSampling.value = false;
  viewZoom.value = 100;
  errorText.value = '';
  resetElementHistory();
  await nextTick();
  await renderPage();
  await loadSourceTextBlocks();
  await loadSourceImages();
}

watch(() => props.elements, elements => {
  // 撤销/重做由本组件内部驱动，回灌 props 时不重复合并，避免覆盖刚恢复的快照。
  if (isHistoryRestoring) return;
  localElements.value = mergeWithSourceElements(elements);
}, { deep: true });

watch(() => [props.pdfBytes, props.pageNum], initializeEditor);

// 自动保存 + 元素历史：任何改动都在防抖后落盘并记录一次快照。
// 元素拖动会连续触发，防抖避免刷屏式写历史与刷屏式保存。
let autoSaveTimer = null;
const AUTO_SAVE_DELAY = 400;
const MAX_ELEMENT_HISTORY = 50;
watch(persistedElements, () => {
  // 撤销/重做回灌期间不再记录历史，避免把恢复动作本身又压入栈造成回环。
  if (isHistoryRestoring) return;
  if (autoSaveTimer) clearTimeout(autoSaveTimer);
  autoSaveTimer = setTimeout(commitElementChange, AUTO_SAVE_DELAY);
}, { deep: true });

/**
 * 防抖结束后提交一次元素改动：先记录历史快照，再按需落盘。
 * @returns {void}
 */
function commitElementChange() {
  autoSaveTimer = null;
  pushElementHistory();
  if (isDirty.value) saveElements();
}

/**
 * 将当前可持久化元素压入编辑器内部撤销栈。与栈顶一致则跳过，避免重复快照。
 * @returns {void}
 */
function pushElementHistory() {
  const snapshot = cloneElements(persistedElements.value);
  const top = elementUndoStack.value[elementUndoStack.value.length - 1];
  if (top && JSON.stringify(top) === JSON.stringify(snapshot)) return;
  elementUndoStack.value.push(snapshot);
  if (elementUndoStack.value.length > MAX_ELEMENT_HISTORY) elementUndoStack.value.shift();
  elementRedoStack.value = [];
}

/**
 * 重建编辑器内部历史栈，以当前页面的可持久化元素作为唯一基线。
 * 每次切换页面调用，确保不同页面的撤销互不干扰。
 * @returns {void}
 */
function resetElementHistory() {
  elementUndoStack.value = [cloneElements(persistedElements.value)];
  elementRedoStack.value = [];
}

/**
 * 立即落盘尚未写入的改动，取消待触发的防抖计时。
 * 撤销/重做与离开编辑页前调用，确保历史与父级都拿到最新快照。
 * @returns {void}
 */
function flushAutoSave() {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    commitElementChange();
  } else if (isDirty.value) {
    saveElements();
  }
}

onMounted(async () => {
  window.addEventListener('keydown', handleWindowKeyDown);
  observeCanvasViewport();
  await initializeEditor();
});
onUnmounted(() => {
  flushAutoSave();
  pageResizeObserver?.disconnect();
  canvasViewportObserver?.disconnect();
  window.removeEventListener('keydown', handleWindowKeyDown);
  finishTransform();
  finishPan();
});

/**
 * 返回文件列表前先落盘未保存的改动，避免防抖计时未触发就离开导致丢失。
 * @returns {void}
 */
function handleBack() {
  flushAutoSave();
  emit('back');
}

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

/**
 * 提取原 PDF 中可直接编辑的横排文字块，并与已保存的改动合并。
 * 已保存的原文字改动会覆盖同 ID 的识别块，避免再次进入页面后出现两层文字。
 * @returns {Promise<void>}
 */
async function loadSourceTextBlocks() {
  if (!props.pdfBytes || !props.pageNum) return;
  isExtractingText.value = true;
  try {
    const extractedBlocks = await getPageTextBlocks(props.pdfBytes, props.pageNum);
    const blocks = inferTextBlockColors(canvasRef.value, extractedBlocks);
    sourceTextBlocks.value = blocks.map((block, index) => createSourceTextElement(block, index));
    localElements.value = mergeWithSourceElements(props.elements);
  } catch (error) {
    sourceTextBlocks.value = [];
    errorText.value = `文字识别失败：${error.message}`;
  } finally {
    isExtractingText.value = false;
  }
}

/**
 * 提取原 PDF 页面中的内嵌图片，作为可移动/缩放/删除的图片元素识别出来。
 * 与原文字块同一套机制：未改动的图片不落盘（原图已在底图与导出页中），
 * 一旦移动、缩放或删除，则遮挡原位置并在新位置绘制。
 * @returns {Promise<void>}
 */
async function loadSourceImages() {
  if (!props.pdfBytes || !props.pageNum) return;
  isExtractingImage.value = true;
  try {
    const extractedImages = await getPageImages(props.pdfBytes, props.pageNum);
    sourceImageBlocks.value = extractedImages.map((image, index) => createSourceImageElement(image, index));
    localElements.value = mergeWithSourceElements(props.elements);
  } catch (error) {
    sourceImageBlocks.value = [];
    errorText.value = `图片识别失败：${error.message}`;
  } finally {
    isExtractingImage.value = false;
  }
}

function addText() {
  const width = 0.42;
  const height = 0.12;
  const { x, y } = placeInView(width, height);
  const element = {
    id: createElementId(),
    type: 'text',
    x,
    y,
    width,
    height,
    text: '输入文字',
    color: '#111827',
    fontSize: 0.03,
    fontFamily: 'Arial',
    fontWeight: 400,
    textAlign: 'left',
    lineHeight: 1.35
  };
  localElements.value.push(element);
  selectedId.value = element.id;
}

function addMask() {
  const width = 0.3;
  const height = 0.09;
  const { x, y } = placeInView(width, height);
  const element = {
    id: createElementId(),
    type: 'mask',
    x,
    y,
    width,
    height,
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
  const width = 0.26;
  const height = 0.16;
  const { x, y } = placeInView(width, height);
  const element = {
    id: createElementId(),
    type: 'image',
    x,
    y,
    width,
    height,
    src: source
  };
  localElements.value.push(element);
  selectedId.value = element.id;
}

/**
 * 计算新元素的落点，使其出现在用户当前可见的画布中央。
 * 放大后页面会纵向滚动，若仍固定在文档顶部添加，用户在底部时看不到新元素。
 * 以画布滚动容器的可视区域中心换算成页面相对坐标（0-1），再夹取避免越界。
 * @param {number} width - 元素相对宽度（占页面宽度比例）。
 * @param {number} height - 元素相对高度（占页面高度比例）。
 * @returns {{ x: number, y: number }} 元素左上角的相对坐标。
 */
function placeInView(width, height) {
  const scroll = canvasScrollRef.value;
  const surface = pageSurfaceRef.value;
  if (!scroll || !surface) return { x: 0.18, y: 0.18 };

  const scrollRect = scroll.getBoundingClientRect();
  const surfaceRect = surface.getBoundingClientRect();
  // 可视区域中心相对页面左上角的像素偏移（考虑页面可能只有部分在视口内）。
  const centerX = scrollRect.left + scrollRect.width / 2 - surfaceRect.left;
  const centerY = scrollRect.top + scrollRect.height / 2 - surfaceRect.top;
  const relX = surfaceRect.width ? centerX / surfaceRect.width - width / 2 : 0.18;
  const relY = surfaceRect.height ? centerY / surfaceRect.height - height / 2 : 0.18;
  return {
    x: clamp(relX, 0, Math.max(0, 1 - width)),
    y: clamp(relY, 0, Math.max(0, 1 - height))
  };
}

function startSampling() {
  const element = selectedElement.value;
  // 取色仅用于遮挡块颜色、原文字/原图被移动后遮挡原位置的底色。
  if (element?.type !== 'mask' && !element?.sourceTextId && !element?.sourceImageId) return;
  isSampling.value = true;
}

function handleStagePointerDown(event) {
  if (isSampling.value) {
    samplePageColor(event);
    return;
  }
  // 元素与其手柄均已 .stop 阻止冒泡，事件能到达此处即代表点在页面空白区。
  beginPan(event);
}

/**
 * 点击画布滚动区（页面周围的灰底空白）时开始拖动平移。
 * 页面本体的空白点击由 handleStagePointerDown 处理，这里补上页面之外的区域。
 * @param {PointerEvent} event - 指针事件。
 * @returns {void}
 */
function handleScrollPointerDown(event) {
  if (isSampling.value) return;
  beginPan(event);
}

/**
 * 开始在空白处拖动平移画布：记录起点与容器初始滚动位置。
 * 若指针基本未移动，则在结束时视为空白点击，取消选中高亮。
 * @param {PointerEvent} event - 指针事件。
 * @returns {void}
 */
/**
 * 开始拖动平移画布。
 * @param {PointerEvent} event - 指针事件。
 * @param {boolean} [clearOnClick=true] - 静态点击（几乎未拖动）时是否取消选中。
 *   从空白处触发时为 true；从选中元素触发时为 false，避免刚选中又被清除。
 * @returns {void}
 */
function beginPan(event, clearOnClick = true) {
  const scroll = canvasScrollRef.value;
  // pointerdown 会先后冒泡到页面 surface 与滚动容器两个处理器，已在平移中则忽略重复调用。
  if (!scroll || panState.value) return;
  event.preventDefault();
  panState.value = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    scrollLeft: scroll.scrollLeft,
    scrollTop: scroll.scrollTop,
    moved: false,
    clearOnClick
  };
  // 指针捕获到滚动容器，保证拖动经过元素或移出容器时仍持续收到 move/up。
  scroll.setPointerCapture?.(event.pointerId);
  scroll.addEventListener('pointermove', handlePanMove);
  scroll.addEventListener('pointerup', finishPan);
  scroll.addEventListener('pointercancel', finishPan);
}

function handlePanMove(event) {
  const state = panState.value;
  const scroll = canvasScrollRef.value;
  if (!state || !scroll) return;
  const deltaX = event.clientX - state.startX;
  const deltaY = event.clientY - state.startY;
  if (!state.moved && Math.hypot(deltaX, deltaY) > 4) state.moved = true;
  scroll.scrollLeft = state.scrollLeft - deltaX;
  scroll.scrollTop = state.scrollTop - deltaY;
}

function finishPan() {
  const scroll = canvasScrollRef.value;
  // 空白处的静态点击（几乎未拖动）取消选中；从选中元素触发的平移不清除选中。
  if (panState.value && !panState.value.moved && panState.value.clearOnClick) {
    selectedId.value = null;
    editingTextId.value = null;
  }
  if (scroll) {
    if (panState.value) scroll.releasePointerCapture?.(panState.value.pointerId);
    scroll.removeEventListener('pointermove', handlePanMove);
    scroll.removeEventListener('pointerup', finishPan);
    scroll.removeEventListener('pointercancel', finishPan);
  }
  panState.value = null;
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
  // 原文字、原图片被移动后都以 backgroundColor 遮挡原位置，取色统一写入该字段。
  if (selectedElement.value?.sourceTextId || selectedElement.value?.sourceImageId) selectedElement.value.backgroundColor = color;
  isSampling.value = false;
}

function startMove(event, elementId) {
  if (isSampling.value) {
    samplePageColor(event);
    return;
  }
  const element = findElement(elementId);
  if (!element || element.id === editingTextId.value) return;
  // 需求：元素默认不可直接拖动。首次按下只选中，拖动交给页面平移；
  // 只有该元素已处于选中态时，再次按下拖动才移动元素本身。
  if (selectedId.value === elementId) {
    beginTransform(event, 'move', element);
  } else {
    selectedId.value = elementId;
    beginPan(event, false);
  }
}

function startResize(event, elementId) {
  const element = findElement(elementId);
  if (!element || element.id === editingTextId.value) return;
  beginTransform(event, 'resize', element);
}

function beginTransform(event, mode, element) {
  const surface = pageSurfaceRef.value;
  if (!surface) return;
  event.preventDefault();
  transformState.value = {
    mode,
    elementId: element.id,
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    moved: false,
    origin: { x: element.x, y: element.y, width: element.width, height: element.height },
    rect: surface.getBoundingClientRect()
  };
  // 指针捕获到稳定的页面 surface：选中元素触发的重渲染会替换元素节点，
  // 监听挂在 surface 上并捕获指针，拖动才不会因节点替换而中断（首次点击即可拖动）。
  surface.setPointerCapture?.(event.pointerId);
  surface.addEventListener('pointermove', handlePointerMove);
  surface.addEventListener('pointerup', finishTransform);
  surface.addEventListener('pointercancel', finishTransform);
}

function handlePointerMove(event) {
  const state = transformState.value;
  const element = state && findElement(state.elementId);
  if (!state || !element) return;
  if (Math.abs(event.clientX - state.startX) > 3 || Math.abs(event.clientY - state.startY) > 3) state.moved = true;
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
  const state = transformState.value;
  const surface = pageSurfaceRef.value;
  if (surface) {
    if (state) surface.releasePointerCapture?.(state.pointerId);
    surface.removeEventListener('pointermove', handlePointerMove);
    surface.removeEventListener('pointerup', finishTransform);
    surface.removeEventListener('pointercancel', finishTransform);
  }
  transformState.value = null;
  // 已选中元素上的静态点击（几乎未拖动）：文字元素直接进入编辑并显示光标。
  if (state && state.mode === 'move' && !state.moved) {
    const element = findElement(state.elementId);
    if (element?.type === 'text') startTextEditing(element.id);
  }
}

function updateFontSize(value) {
  if (!selectedElement.value) return;
  selectedElement.value.fontSize = clamp(Number(value) / pageDisplayWidth.value, 0.006, 0.28);
}

function changeCanvasZoom(delta) {
  viewZoom.value = clamp(viewZoom.value + delta, 50, 200);
}

function fitCanvasToWorkspace() {
  viewZoom.value = 100;
}

function deleteSelected() {
  if (!selectedId.value) return;
  const element = findElement(selectedId.value);
  // 原文字、原图删除只做标记：删除动作需落盘并遮挡原位置，直接移除会在下次合并时被未改动块重新补回。
  if (element?.sourceTextId || element?.sourceImageId) {
    element.deleted = true;
  } else {
    localElements.value = localElements.value.filter(item => item.id !== selectedId.value);
  }
  selectedId.value = null;
  editingTextId.value = null;
  isSampling.value = false;
}

function handleWindowKeyDown(event) {
  const shortcutKey = event.key.toLowerCase();
  if ((event.ctrlKey || event.metaKey) && shortcutKey === 'z') {
    event.preventDefault();
    requestHistoryAction(event.shiftKey ? 'redo' : 'undo');
    return;
  }
  if ((event.ctrlKey || event.metaKey) && shortcutKey === 'y') {
    event.preventDefault();
    requestHistoryAction('redo');
    return;
  }

  const tagName = event.target?.tagName;
  if (event.target?.isContentEditable) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.target.blur();
    }
    return;
  }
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
  const elements = cloneElements(persistedElements.value).map(element => ({
    ...element,
    color: element.type === 'text'
      ? normalizeColor(element.color, '#111827')
      : element.type === 'mask'
        ? normalizeColor(element.color, '#ffffff')
        : element.color,
    backgroundColor: element.sourceTextId
      ? normalizeColor(element.backgroundColor, '#ffffff')
      : element.backgroundColor
  }));
  emit('save', elements);
}

/**
 * 在编辑器内部历史栈上执行撤销或重做，只影响当前页面元素，不触碰主页面的文件排序历史。
 * 先提交待记录的改动，确保撤销/重做针对最新快照执行。
 * @param {'undo' | 'redo'} action - 要执行的历史操作。
 * @returns {void}
 */
function requestHistoryAction(action) {
  // 若有防抖中的改动，先立即提交一次快照，避免撤销跳过最近一步。
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    commitElementChange();
  }

  if (action === 'undo') {
    if (elementUndoStack.value.length <= 1) return;
    elementRedoStack.value.push(elementUndoStack.value.pop());
    applyElementHistory(elementUndoStack.value[elementUndoStack.value.length - 1]);
  } else {
    if (elementRedoStack.value.length === 0) return;
    const next = elementRedoStack.value.pop();
    elementUndoStack.value.push(next);
    applyElementHistory(next);
  }
}

/**
 * 把历史快照恢复到画布，并同步给父级保存。恢复期间抑制历史记录，避免回环。
 * 快照仅含可持久化元素，需与当前识别出的原文字块、图片重新合并，保持未改动原元素可见。
 * @param {Array} snapshot - 可持久化元素快照。
 * @returns {void}
 */
function applyElementHistory(snapshot) {
  isHistoryRestoring = true;
  localElements.value = mergeWithSourceElements(snapshot);
  selectedId.value = null;
  editingTextId.value = null;
  saveElements();
  nextTick(() => { isHistoryRestoring = false; });
}

function elementStyle(element) {
  return {
    left: `${element.x * 100}%`,
    top: `${element.y * 100}%`,
    width: `${element.width * 100}%`,
    height: `${element.height * 100}%`,
    color: element.color || '#111827',
    backgroundColor: element.type === 'mask' ? normalizeColor(element.color) : 'transparent',
    fontSize: `${Math.max(10, (element.fontSize || 0.03) * pageDisplayWidth.value)}px`,
    fontFamily: element.fontFamily || 'Arial',
    fontWeight: element.fontWeight || 400,
    textAlign: element.textAlign || 'left',
    lineHeight: element.lineHeight || 1.35
  };
}

function elementLabel(element) {
  if (element.sourceTextId) return `原 PDF 文字：${element.text || '已删除文字'}`;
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

/**
 * 合并已保存改动与识别出的原 PDF 文字块、图片。
 * 已保存的同 ID 原元素改动覆盖识别块，避免再次进入页面后出现两层。
 * 渲染顺序：图片在最底、文字居中、用户新增元素在最上，保证文字与新元素点击优先级更高。
 * @param {Array} elements - 已保存的可持久化元素。
 * @returns {Array} 合并后的完整元素列表。
 */
function mergeWithSourceElements(elements) {
  const savedElements = cloneElements(elements);
  const savedTextIds = new Set(savedElements.filter(element => element.sourceTextId).map(element => element.sourceTextId));
  const savedImageIds = new Set(savedElements.filter(element => element.sourceImageId).map(element => element.sourceImageId));

  const untouchedImages = sourceImageBlocks.value
    .filter(element => !savedImageIds.has(element.sourceImageId))
    .map(element => ({ ...element, originalBounds: { ...element.originalBounds } }));
  const untouchedTexts = sourceTextBlocks.value
    .filter(element => !savedTextIds.has(element.sourceTextId))
    .map(element => ({ ...element, originalBounds: { ...element.originalBounds } }));

  return [...untouchedImages, ...untouchedTexts, ...savedElements];
}

function createSourceTextElement(block, index) {
  const sourceTextId = `source_text_${props.pageNum}_${index}`;
  const originalBounds = {
    x: block.x,
    y: block.y,
    width: block.width,
    height: block.height
  };
  return {
    id: sourceTextId,
    sourceTextId,
    type: 'text',
    text: block.text,
    originalText: block.text,
    x: block.x,
    y: block.y,
    width: block.width,
    height: block.height,
    originalBounds,
    fontSize: block.fontSize,
    originalFontSize: block.fontSize,
    fontFamily: block.fontFamily || 'Arial',
    originalFontFamily: block.fontFamily || 'Arial',
    fontWeight: block.fontWeight || 400,
    originalFontWeight: block.fontWeight || 400,
    lineHeight: block.lineHeight || 1.35,
    originalLineHeight: block.lineHeight || 1.35,
    textAlign: 'left',
    originalTextAlign: 'left',
    color: block.color || '#111827',
    originalColor: block.color || '#111827',
    backgroundColor: block.backgroundColor || '#ffffff',
    originalBackgroundColor: block.backgroundColor || '#ffffff',
    deleted: false
  };
}

function shouldPersistElement(element) {
  if (element.sourceTextId) return hasSourceTextChanges(element);
  if (element.sourceImageId) return hasSourceImageChanges(element);
  return true;
}

function hasSourceTextChanges(element) {
  if (!element.sourceTextId) return false;
  const originalBounds = element.originalBounds || {};
  return element.deleted
    || element.text !== element.originalText
    || element.color !== element.originalColor
    || element.backgroundColor !== element.originalBackgroundColor
    || element.fontFamily !== element.originalFontFamily
    || element.fontWeight !== element.originalFontWeight
    || Math.abs((element.lineHeight || 0) - (element.originalLineHeight || 0)) > 0.0001
    || element.textAlign !== element.originalTextAlign
    || Math.abs((element.fontSize || 0) - (element.originalFontSize || 0)) > 0.0001
    || Math.abs((element.x || 0) - (originalBounds.x || 0)) > 0.0001
    || Math.abs((element.y || 0) - (originalBounds.y || 0)) > 0.0001
    || Math.abs((element.width || 0) - (originalBounds.width || 0)) > 0.0001
    || Math.abs((element.height || 0) - (originalBounds.height || 0)) > 0.0001;
}

function needsOriginalCover(element) {
  if (element.sourceTextId) return hasSourceTextChanges(element) || element.id === editingTextId.value;
  // 原图被移动、缩放或删除后，用遮挡色盖住底图上的原始位置，避免出现两张图片。
  if (element.sourceImageId) return hasSourceImageChanges(element);
  return false;
}

function sourceCoverStyle(element) {
  const bounds = element.originalBounds || element;
  return {
    left: `${bounds.x * 100}%`,
    top: `${bounds.y * 100}%`,
    width: `${bounds.width * 100}%`,
    height: `${bounds.height * 100}%`,
    backgroundColor: normalizeColor(element.backgroundColor, '#ffffff')
  };
}

function shouldRenderText(element) {
  return !element.deleted && (!element.sourceTextId || hasSourceTextChanges(element) || element.id === editingTextId.value);
}

/**
 * 由 getPageImages 提取的内嵌图片构造可编辑图片元素。
 * 与原文字块同一套“未改动不落盘”的机制：originalBounds 记录识别时的原始位置，
 * backgroundColor 用于图片被移动/删除后遮挡底图上的原始位置（默认白色，可用吸管取色）。
 * @param {Object} image - getPageImages 返回的图片，含 src 与归一化坐标。
 * @param {number} index - 页内序号，用于生成稳定 ID。
 * @returns {Object} 图片型原元素。
 */
function createSourceImageElement(image, index) {
  const sourceImageId = `source_image_${props.pageNum}_${index}`;
  const originalBounds = {
    x: image.x,
    y: image.y,
    width: image.width,
    height: image.height
  };
  return {
    id: sourceImageId,
    sourceImageId,
    type: 'image',
    src: image.src,
    x: image.x,
    y: image.y,
    width: image.width,
    height: image.height,
    originalBounds,
    backgroundColor: '#ffffff',
    deleted: false
  };
}

/**
 * 判断原图元素相对识别时是否有改动：被删除或位置/尺寸变化即视为已改动，需落盘并遮挡原位置。
 * @param {Object} element - 图片型原元素。
 * @returns {boolean}
 */
function hasSourceImageChanges(element) {
  if (!element.sourceImageId) return false;
  const originalBounds = element.originalBounds || {};
  return element.deleted
    || Math.abs((element.x || 0) - (originalBounds.x || 0)) > 0.0001
    || Math.abs((element.y || 0) - (originalBounds.y || 0)) > 0.0001
    || Math.abs((element.width || 0) - (originalBounds.width || 0)) > 0.0001
    || Math.abs((element.height || 0) - (originalBounds.height || 0)) > 0.0001;
}

/**
 * 是否绘制图片本体。未改动的原图已存在于底图与导出页中，无需覆盖层再画一遍，
 * 但仍保留透明的元素容器以供点击选中；用户新增图片始终绘制。
 * @param {Object} element - 图片元素。
 * @returns {boolean}
 */
function shouldRenderImage(element) {
  return !element.deleted && (!element.sourceImageId || hasSourceImageChanges(element));
}

function setTextEditorRef(elementId, node) {
  if (node) textEditorRefs.set(elementId, node);
  else textEditorRefs.delete(elementId);
}

function handleTextPointerDown(event, element) {
  if (element.id !== editingTextId.value) startMove(event, element.id);
}

async function startTextEditing(elementId) {
  const element = findElement(elementId);
  if (!element || element.type !== 'text' || element.deleted) return;
  selectedId.value = elementId;
  editingTextId.value = elementId;
  await nextTick();
  const textEditor = textEditorRefs.get(elementId);
  // 命令式写入初始文本：编辑态节点不做插值，需手动同步一次当前内容。
  if (textEditor) textEditor.innerText = element.text || '';
  fitTextElementWidth(element);
  await nextTick();
  textEditorRefs.get(elementId)?.focus();
  selectTextContents(textEditorRefs.get(elementId));
}

function updateTextContent(event, elementId) {
  const element = findElement(elementId);
  if (!element) return;
  element.text = event.currentTarget.innerText.replace(/\r/g, '');
  // 输入时优先横向扩宽，让单行文字不换行；触及页面右边界后再由 CSS 自动换行并增高。
  fitTextElementWidth(element);
  resizeTextElement(element, event.currentTarget);
}

function finishTextEditing(event, elementId) {
  const element = findElement(elementId);
  if (element) {
    element.text = event.currentTarget.innerText.replace(/\r/g, '');
    resizeTextElement(element, event.currentTarget);
  }
  if (editingTextId.value === elementId) editingTextId.value = null;
}

function resizeTextElement(element, textEditor) {
  const surfaceHeight = pageSurfaceRef.value?.clientHeight;
  if (!surfaceHeight || !textEditor) return;
  const requiredHeight = textEditor.scrollHeight / surfaceHeight;
  element.height = clamp(Math.max(element.height, requiredHeight), 0.04, 1 - element.y);
}

/**
 * 按浏览器实际字体度量，向右扩宽文字框以容纳最长一行，避免过早换行。
 * 扩宽以页面右边界为上限（不移动左边缘），触界后剩余文字交由 CSS 自动换行。
 * PDF 内嵌字体与本地替代字体字宽可能不同，不能只依赖 PDF 文本项的原始宽度。
 * @param {Object} element - 当前文字元素。
 * @param {HTMLElement | undefined} textEditor - 内容可编辑文字节点。
 * @returns {void}
 */
function fitTextElementWidth(element) {
  const surface = pageSurfaceRef.value;
  const surfaceWidth = surface?.clientWidth;
  if (!surfaceWidth || !element.text) return;

  // 用元素自身属性拼字体，与 elementStyle 的渲染字号保持一致；
  // 不读 getComputedStyle，避免其返回值拼进 canvas.font 时解析失败退化为 10px 而严重低估宽度。
  const context = measureCanvas.getContext('2d');
  if (!context) return;
  const fontSize = Math.max(10, (element.fontSize || 0.03) * pageDisplayWidth.value);
  const fontFamily = element.fontFamily || 'Arial';
  context.font = `${element.fontWeight || 400} ${fontSize}px ${fontFamily}`;
  const longestLine = Math.max(...String(element.text).split('\n').map(line => context.measureText(line).width));
  const requiredWidth = Math.ceil(longestLine + 2);
  if (requiredWidth <= element.width * surfaceWidth) return;

  // 右边界为 1 - x：宽度增长到页面边缘即止，之后文字换行而非越界。
  const maxWidth = 1 - element.x;
  element.width = Math.min(maxWidth, requiredWidth / surfaceWidth);
}

function selectTextContents(node) {
  if (!node) return;
  const selection = window.getSelection();
  const range = document.createRange();
  range.selectNodeContents(node);
  selection?.removeAllRanges();
  selection?.addRange(range);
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
  --editor-topbar-height: 72px;
  display: flex;
  flex-direction: column;
  height: 100dvh;
  min-height: 0;
  overflow: hidden;
  color: var(--editor-ink);
  background: #f8fafc;
  font-family: Inter, "PingFang SC", "Microsoft YaHei", sans-serif;
}

.pdf-page-editor__topbar {
  position: relative;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  flex: 0 0 var(--editor-topbar-height);
  min-height: 0;
  padding: 8px clamp(16px, 3vw, 40px);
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
.pdf-page-editor__canvas-float-label {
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

.pdf-page-editor__actions > :deep(.el-button) {
  min-width: 96px;
  min-height: 36px;
  font-weight: 600;
}

.pdf-page-editor__history-actions :deep(.el-button) {
  min-width: 38px;
  min-height: 36px;
  padding-inline: 10px;
}

.pdf-page-editor__workspace {
  display: grid;
  flex: 1;
  grid-template-columns: 188px minmax(0, 1fr) 288px;
  height: auto;
  min-height: 0;
  overflow: hidden;
}

.pdf-page-editor__tools,
.pdf-page-editor__inspector {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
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
  position: relative;
  min-width: 0;
  min-height: 0;
  overflow: hidden;
  padding: 18px clamp(16px, 2.4vw, 32px) 28px;
  background-color: var(--editor-surface);
  background-image: radial-gradient(#c8d2de 0.8px, transparent 0.8px);
  background-size: 16px 16px;
}

.pdf-page-editor__canvas-float {
  position: fixed;
  z-index: 20;
  top: calc(var(--editor-topbar-height) + 12px);
  left: 50%;
  display: flex;
  align-items: center;
  gap: 12px;
  max-width: calc(100vw - 48px);
  min-height: 42px;
  padding: 3px 4px 3px 12px;
  border: 1px solid rgba(203, 213, 225, 0.92);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.94);
  box-shadow: 0 8px 22px rgba(15, 23, 42, 0.12);
  backdrop-filter: blur(12px);
  transform: translateX(-50%);
}

.pdf-page-editor__canvas-float-status {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.pdf-page-editor__canvas-float-status > span {
  overflow: hidden;
  color: #667085;
  font-size: 12px;
  line-height: 1.4;
  text-align: right;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pdf-page-editor__canvas-float-label {
  flex: none;
}

.pdf-page-editor__canvas-float-source {
  flex: none;
  max-width: 176px;
  padding-left: 8px;
  border-left: 1px solid #d9e0ea;
}

.pdf-page-editor__canvas-float-error {
  max-width: 260px;
  margin: 0;
  overflow: hidden;
  color: #b42318;
  font-size: 12px;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.pdf-page-editor__zoom-control {
  display: flex;
  flex: none;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border: 1px solid #d7e1ee;
  border-radius: 8px;
  background: rgba(255, 255, 255, 0.82);
}

.pdf-page-editor__zoom-control strong {
  min-width: 42px;
  color: #344054;
  font-size: 12px;
  font-weight: 700;
  line-height: 28px;
  text-align: center;
}

.pdf-page-editor__zoom-control :deep(.el-button) {
  min-height: 28px;
  padding: 4px 7px;
  color: #475467;
  font-size: 12px;
  font-weight: 600;
}

.pdf-page-editor__canvas-scroll {
  display: flex;
  flex: 1;
  align-items: flex-start;
  justify-content: center;
  min-height: 0;
  overflow: auto;
  overscroll-behavior: contain;
  padding: 22px;
  /* 隐藏滚动条：空白处按住拖动即可平移页面（见 beginPan） */
  cursor: grab;
  scrollbar-width: none;
  -ms-overflow-style: none;
}

/* 隐藏 WebKit 内核滚动条，滚动能力保留 */
.pdf-page-editor__canvas-scroll::-webkit-scrollbar {
  width: 0;
  height: 0;
}

/* 拖动平移进行中：光标反馈为抓取态 */
.pdf-page-editor__canvas-scroll:active {
  cursor: grabbing;
}

.pdf-page-editor__canvas-scroll.is-zoomed {
  justify-content: flex-start;
}

.pdf-page-editor__page-surface {
  position: relative;
  display: inline-block;
  flex: none;
  line-height: 0;
  vertical-align: top;
  background: #fff;
  max-width: none;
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

.pdf-page-editor__source-cover {
  position: absolute;
  pointer-events: none;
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

.pdf-page-editor__element.is-source-text {
  cursor: text;
  padding: 0;
}

.pdf-page-editor__element.is-source-text:hover {
  outline: 1px dashed rgba(37, 99, 235, 0.7);
}

.pdf-page-editor__element.is-editing {
  z-index: 3;
  cursor: text;
}

.pdf-page-editor__element--text {
  padding: 0;
  white-space: pre-wrap;
  word-break: break-word;
  background: rgba(255, 255, 255, 0.08);
}

.pdf-page-editor__text {
  display: block;
  width: 100%;
  min-height: 100%;
  overflow: hidden;
  white-space: pre-wrap;
  word-break: break-word;
}

.pdf-page-editor__text[contenteditable='true'] {
  padding: 0;
  outline: 0;
  caret-color: var(--editor-accent);
  cursor: text;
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

.pdf-page-editor__field :deep(.el-select) {
  width: 100%;
}

.pdf-page-editor__field :deep(.el-radio-group) {
  display: flex;
}

.pdf-page-editor__field :deep(.el-radio-button) {
  flex: 1;
}

.pdf-page-editor__field :deep(.el-radio-button__inner) {
  width: 100%;
  padding-inline: 6px;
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

/*
  小屏遮罩：默认隐藏，仅在 ≤860px 媒体查询中显示。
  基础规则须写在该媒体查询之前，避免同优先级下覆盖显示状态。
*/
.pdf-page-editor__mobile-guard {
  display: none;
  position: fixed;
  inset: 0;
  z-index: 3000;
  padding: 24px;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.55);
  backdrop-filter: blur(6px);
}

.pdf-page-editor__mobile-guard-card {
  width: 100%;
  max-width: 320px;
  padding: 32px 28px;
  text-align: center;
  background: var(--editor-panel);
  border: 1px solid var(--editor-line);
  border-radius: 16px;
  box-shadow: 0 24px 60px rgba(15, 23, 42, 0.28);
}

.pdf-page-editor__mobile-guard-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 60px;
  height: 60px;
  margin-bottom: 18px;
  font-size: 30px;
  color: var(--editor-accent);
  background: var(--editor-surface);
  border-radius: 50%;
}

.pdf-page-editor__mobile-guard-card h2 {
  margin: 0 0 10px;
  font-size: 18px;
  font-weight: 600;
  color: var(--editor-ink);
}

.pdf-page-editor__mobile-guard-card p {
  margin: 0 0 22px;
  font-size: 13px;
  line-height: 1.6;
  color: var(--editor-muted);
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
  .pdf-page-editor__mobile-guard {
    display: flex;
    animation: editor-guard-fade 240ms ease both;
  }

  .pdf-page-editor__mobile-guard-card {
    animation: editor-guard-rise 320ms cubic-bezier(0.22, 1, 0.36, 1) both;
  }

  .pdf-page-editor {
    height: auto;
    min-height: 100dvh;
    overflow: visible;
  }

  .pdf-page-editor__topbar {
    position: sticky;
    top: 0;
    flex-basis: auto;
    min-height: var(--editor-topbar-height);
  }

  .pdf-page-editor__workspace {
    height: auto;
    min-height: 0;
    overflow: visible;
    grid-template-columns: minmax(0, 1fr);
  }

  .pdf-page-editor__tools,
  .pdf-page-editor__inspector {
    overflow: visible;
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

  .pdf-page-editor__canvas-float {
    top: calc(var(--editor-topbar-height) + 12px);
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

  .pdf-page-editor__canvas-float {
    top: 112px;
    right: 12px;
    left: 12px;
    justify-content: flex-end;
    max-width: none;
    transform: none;
  }

  .pdf-page-editor__canvas-float-status > span:not(.pdf-page-editor__canvas-float-label) {
    display: none;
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

/* 遮罩入场动画：背景淡入 + 卡片轻微上浮，克制不夸张 */
@keyframes editor-guard-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes editor-guard-rise {
  from { opacity: 0; transform: translateY(12px) scale(0.98); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

/* 尊重系统减少动效偏好：直接呈现，不做位移/缩放 */
@media (prefers-reduced-motion: reduce) {
  .pdf-page-editor__mobile-guard,
  .pdf-page-editor__mobile-guard-card {
    animation: none;
  }
}
</style>
