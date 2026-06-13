<!--
  组件名称: PdfPreviewDialog
  功能摘要: PDF页面放大预览弹窗，支持缩放控制
  使用场景: 点击缩略图后弹出大图预览
-->
<template>
  <el-dialog
    :model-value="visible"
    :title="`第 ${pageNum} 页预览`"
    :width="dialogWidth"
    top="0"
    class="pdf-preview-dialog"
    :fullscreen="isMobile"
    @close="$emit('close')"
  >
    <div class="preview-container">
      <div class="preview-scroll">
        <canvas ref="canvasRef"></canvas>
      </div>
    </div>

    <!-- 固定在右下角的缩放控制条 -->
    <div class="zoom-control">
      <span class="zoom-control__label">-</span>
      <el-slider
        v-model="zoomPercent"
        :min="30"
        :max="100"
        :step="1"
        :show-tooltip="false"
        class="zoom-control__slider"
        @input="handleZoomInput"
      />
      <span class="zoom-control__label">+</span>
      <span class="zoom-control__value">{{ zoomPercent }}%</span>
    </div>
  </el-dialog>
</template>

<script setup>
import { ref, watch, nextTick, computed, onMounted, onUnmounted } from 'vue';
import { renderPageToCanvas } from '../services/pdfService';

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  pageNum: {
    type: Number,
    required: true
  },
  pdfBytes: {
    type: Object,
    default: null
  }
});

const emit = defineEmits(['close']);

const canvasRef = ref(null);
const zoomPercent = ref(80);
const isRendering = ref(false);
const isMobile = ref(false);

const updateIsMobile = () => {
  isMobile.value = window.innerWidth <= 768;
};

onMounted(() => {
  updateIsMobile();
  window.addEventListener('resize', updateIsMobile);
});

onUnmounted(() => {
  window.removeEventListener('resize', updateIsMobile);
});

// 根据缩放百分比计算弹窗宽度
const dialogWidth = computed(() => {
  if (isMobile.value) return '95%';
  return `${zoomPercent.value}%`;
});

watch(() => props.visible, async (newVal) => {
  if (newVal && props.pdfBytes && props.pageNum) {
    zoomPercent.value = 80;
    await nextTick();
    await renderPreview();
  }
});

// 实时响应滑动条变化
function handleZoomInput() {
  // 弹窗大小由dialogWidth自动控制，无需额外操作
}

async function renderPreview() {
  if (!canvasRef.value || !props.pdfBytes || isRendering.value) return;

  isRendering.value = true;
  try {
    // 使用固定缩放比例渲染，让canvas自适应容器
    await renderPageToCanvas(props.pdfBytes, props.pageNum, canvasRef.value, 1.5);
  } finally {
    isRendering.value = false;
  }
}
</script>

<style scoped>
/* 深度选择器修改 el-dialog 内部样式实现垂直居中 */
:deep(.el-dialog.pdf-preview-dialog) {
  display: flex;
  flex-direction: column;
  margin: 0 !important;
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  max-height: 90vh;
}

:deep(.el-dialog.pdf-preview-dialog.is-fullscreen) {
  width: 100% !important;
  height: 100% !important;
  max-height: none;
  transform: none;
  top: 0;
  left: 0;
}

:deep(.el-dialog__body) {
  flex: 1;
  overflow: hidden;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.preview-container {
  flex: 1;
  display: flex;
  justify-content: center;
  align-items: center;
  background: #f5f7fa;
  overflow: hidden;
  padding: 20px;
}

.preview-scroll {
  width: 100%;
  height: 100%;
  overflow: auto;
  display: flex;
  justify-content: center;
  align-items: center;
}

.preview-container canvas {
  max-width: 100%;
  height: auto;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  background: white;
}

.zoom-control {
  position: fixed;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: rgba(48, 49, 51, 0.9);
  backdrop-filter: blur(4px);
  border-radius: 8px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.3);
  z-index: 9999;
}

.zoom-control__label {
  color: #fff;
  font-size: 16px;
  font-weight: bold;
  user-select: none;
}

.zoom-control__slider {
  width: 160px;
}

.zoom-control__value {
  color: #409eff;
  font-size: 14px;
  font-weight: 500;
  min-width: 40px;
  text-align: center;
}

/* 覆盖Element Plus滑动条样式 */
.zoom-control :deep(.el-slider__runway) {
  background-color: #4c4d4f;
}

.zoom-control :deep(.el-slider__bar) {
  background-color: #409eff;
}

.zoom-control :deep(.el-slider__button) {
  border-color: #409eff;
}

@media (max-width: 768px) {
  .preview-container {
    padding: 10px;
  }
  .zoom-control {
    bottom: 20px;
    width: 90%;
    max-width: 320px;
  }
  .zoom-control__slider {
    flex: 1;
    width: auto;
  }
}
</style>
