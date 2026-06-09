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
    top="5vh"
    @close="$emit('close')"
  >
    <div class="preview-container">
      <canvas ref="canvasRef"></canvas>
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
import { ref, watch, nextTick, computed } from 'vue';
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

// 根据缩放百分比计算弹窗宽度
const dialogWidth = computed(() => `${zoomPercent.value}%`);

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
.preview-container {
  display: flex;
  justify-content: center;
  align-items: flex-start;
  background: #f5f7fa;
  border-radius: 4px;
  padding: 16px;
}

.preview-container canvas {
  width: 100%;
  height: auto;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
}

.zoom-control {
  position: fixed;
  bottom: 40px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: #303133;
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
</style>
