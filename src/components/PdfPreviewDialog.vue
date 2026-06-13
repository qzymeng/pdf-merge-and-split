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
    @close="$emit('close')"
  >
    <div class="preview-container">
      <div class="preview-scroll">
        <canvas ref="canvasRef" :style="canvasStyle"></canvas>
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

// 桌面端缩放：改变弹窗宽度；移动端：弹窗固定95%，缩放内部canvas
const dialogWidth = computed(() => {
  if (isMobile.value) return '95%';
  return `${zoomPercent.value}%`;
});

// 移动端内部缩放样式
const canvasStyle = computed(() => {
  if (isMobile.value) {
    // 30 -> 100%, 100 -> 250%
    const scale = 100 + ((zoomPercent.value - 30) / 70) * 150;
    return `width: ${scale}% !important; max-width: none !important;`;
  }
  return '';
});

watch(() => props.visible, async (newVal) => {
  if (newVal && props.pdfBytes && props.pageNum) {
    // 打开时默认缩放
    zoomPercent.value = isMobile.value ? 30 : 80; 
    await nextTick();
    await renderPreview();
  }
});

function handleZoomInput() {
  // 响应滑动条变化
}

async function renderPreview() {
  if (!canvasRef.value || !props.pdfBytes || isRendering.value) return;

  isRendering.value = true;
  try {
    // 使用更高清的缩放比例渲染基础画布，避免放大后模糊
    await renderPageToCanvas(props.pdfBytes, props.pageNum, canvasRef.value, 1.5);
  } finally {
    isRendering.value = false;
  }
}
</script>

<style scoped>
/* 强制弹窗垂直居中，高度自适应内容 */
:deep(.el-dialog.pdf-preview-dialog) {
  display: flex;
  flex-direction: column;
  margin: 0 !important;
  position: absolute;
  top: 50%;
  left: 50%;
  transform: translate(-50%, -50%);
  max-height: 90vh; /* 限制最大高度 */
  border-radius: 8px;
}

:deep(.el-dialog__body) {
  overflow: hidden;
  padding: 0;
  display: flex;
  flex-direction: column;
}

.preview-container {
  display: flex;
  justify-content: center;
  align-items: flex-start;
  background: #f5f7fa;
  overflow: hidden;
  padding: 16px;
  border-radius: 0 0 8px 8px;
}

.preview-scroll {
  width: 100%;
  max-height: calc(90vh - 120px); /* 限制内部滚动，留出头部和缩放条空间 */
  overflow: auto;
  text-align: center; /* 使较小的 canvas 居中 */
  -webkit-overflow-scrolling: touch;
}

.preview-container canvas {
  max-width: 100%;
  height: auto;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  background: white;
  transition: width 0.1s ease;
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
