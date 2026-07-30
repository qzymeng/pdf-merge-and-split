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
    class="pdf-preview-dialog"
    :align-center="isMobile"
    destroy-on-close
    @close="$emit('close')"
  >
    <div class="preview-container">
      <div class="preview-actions">
        <el-button type="primary" @click="emit('edit')">编辑页面元素</el-button>
        <span v-if="elements.length > 0">已保存 {{ elements.length }} 个元素，导出时会写入 PDF</span>
      </div>
      <div class="preview-scroll">
        <canvas ref="canvasRef" :style="canvasStyle"></canvas>
      </div>
    </div>
  </el-dialog>

  <!-- 挂载到 body，确保缩放条始终相对浏览器视口固定。 -->
  <teleport to="body">
    <div v-if="visible" class="zoom-control">
      <span class="zoom-control__label">-</span>
      <el-slider
        v-model="zoomPercent"
        :min="30"
        :max="100"
        :step="1"
        :show-tooltip="false"
        class="zoom-control__slider"
      />
      <span class="zoom-control__label">+</span>
      <span class="zoom-control__value">{{ zoomPercent }}%</span>
    </div>
  </teleport>
</template>

<script setup>
import { ref, watch, nextTick, computed, onMounted, onUnmounted } from 'vue';
import { drawPageElementsToCanvas, renderPageToCanvas } from '../services/pdfService';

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
  },
  elements: {
    type: Array,
    default: () => []
  }
});

const emit = defineEmits(['close', 'edit']);

const canvasRef = ref(null);
const zoomPercent = ref(80);
const isRendering = ref(false);
const isMobile = ref(window.innerWidth <= 768);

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

// 桌面端通过弹窗宽度呈现缩放，移动端固定弹窗宽度并允许画布横向滚动。
const dialogWidth = computed(() => {
  if (isMobile.value) return 'calc(100vw - 24px)';
  return `${Math.min(1120, Math.max(560, window.innerWidth * zoomPercent.value / 100))}px`;
});

const canvasStyle = computed(() => {
  if (isMobile.value) {
    const scale = 100 + ((zoomPercent.value - 30) / 70) * 150;
    return {
      width: `${scale}%`,
      maxWidth: 'none'
    };
  }
  return {};
});

watch(() => props.visible, async (newVal) => {
  if (newVal && props.pdfBytes && props.pageNum) {
    updateIsMobile();
    zoomPercent.value = isMobile.value ? 30 : 80;
    await nextTick();
    await renderPreview();
  }
});

watch(() => props.elements, async () => {
  if (!props.visible) return;
  await nextTick();
  await renderPreview();
}, { deep: true });

async function renderPreview() {
  if (!canvasRef.value || !props.pdfBytes || isRendering.value) return;

  isRendering.value = true;
  try {
    // 使用更高清的缩放比例渲染基础画布，避免放大后模糊
    await renderPageToCanvas(props.pdfBytes, props.pageNum, canvasRef.value, 1.5);
    await drawPageElementsToCanvas(canvasRef.value, props.elements);
  } finally {
    isRendering.value = false;
  }
}
</script>

<style scoped>
:global(.el-dialog.pdf-preview-dialog) {
  max-width: calc(100vw - 32px);
  border-radius: 8px;
  overflow: hidden;
}

:global(.pdf-preview-dialog .el-dialog__header) {
  margin-right: 0;
  padding: 16px 20px;
  border-bottom: 1px solid #ebeef5;
}

:global(.pdf-preview-dialog .el-dialog__body) {
  padding: 0;
}

.preview-container {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  background: #f5f7fa;
  padding: 16px;
}

.preview-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  width: 100%;
  margin-bottom: 12px;
  color: #606266;
  font-size: 13px;
  line-height: 1.5;
}

.preview-scroll {
  width: 100%;
  overflow: visible;
  padding-bottom: 72px;
  text-align: center;
  box-sizing: border-box;
}

.preview-container canvas {
  display: inline-block;
  max-width: 100%;
  height: auto;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  background: white;
  transition: width 0.1s ease;
}

.zoom-control {
  position: fixed;
  left: 50%;
  bottom: 24px;
  z-index: 3000;
  display: flex;
  align-items: center;
  gap: 8px;
  width: min(calc(100vw - 32px), 360px);
  padding: 8px 16px;
  background: rgba(48, 49, 51, 0.92);
  backdrop-filter: blur(6px);
  border-radius: 10px;
  box-shadow: 0 4px 18px rgba(0, 0, 0, 0.28);
  transform: translateX(-50%);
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
  min-width: 44px;
  text-align: center;
}

.zoom-control :deep(.el-slider__runway) {
  background-color: #606266;
}

.zoom-control :deep(.el-slider__bar) {
  background-color: #409eff;
}

.zoom-control :deep(.el-slider__button) {
  border-color: #409eff;
}

@media (max-width: 768px) {
  :global(.el-dialog.pdf-preview-dialog) {
    display: flex;
    flex-direction: column;
    max-width: none;
    height: calc(100dvh - 24px);
    max-height: calc(100dvh - 24px);
    margin: auto;
    border-radius: 10px;
  }

  :global(.pdf-preview-dialog .el-dialog__header) {
    padding: 14px 16px;
  }

  :global(.pdf-preview-dialog .el-dialog__body) {
    min-height: 0;
    flex: 1;
    overflow: hidden;
    display: flex;
    flex-direction: column;
  }

  .preview-container {
    min-height: 0;
    flex: 1;
    overflow: hidden;
    padding: 8px;
  }

  .preview-actions {
    align-items: flex-start;
    flex-direction: column;
    gap: 6px;
  }

  .preview-scroll {
    height: 100%;
    overflow: auto;
    padding-bottom: 72px;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
  }

  .zoom-control {
    bottom: calc(16px + env(safe-area-inset-bottom));
    width: min(calc(100vw - 32px), 360px);
  }

  .zoom-control__slider {
    flex: 1;
    width: auto;
  }
}
</style>
