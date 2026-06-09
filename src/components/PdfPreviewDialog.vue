<!--
  组件名称: PdfPreviewDialog
  功能摘要: PDF页面放大预览弹窗
  使用场景: 点击缩略图后弹出大图预览
-->
<template>
  <el-dialog
    :model-value="visible"
    :title="`第 ${pageNum} 页预览`"
    width="80%"
    top="5vh"
    @close="$emit('close')"
  >
    <div class="preview-container">
      <canvas ref="canvasRef"></canvas>
    </div>
  </el-dialog>
</template>

<script setup>
import { ref, watch, nextTick } from 'vue';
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

watch(() => props.visible, async (newVal) => {
  if (newVal && props.pdfBytes && props.pageNum) {
    await nextTick();
    await renderPreview();
  }
});

async function renderPreview() {
  if (!canvasRef.value || !props.pdfBytes) return;

  // 计算适合弹窗的缩放比例
  const containerWidth = canvasRef.value.parentElement?.clientWidth || 800;
  // 使用较大的缩放比例预览，最大2倍
  const scale = Math.min(containerWidth / 612, 2); // 612是A4宽度(8.5英寸*72dpi)

  await renderPageToCanvas(props.pdfBytes, props.pageNum, canvasRef.value, scale);
}
</script>

<style scoped>
.preview-container {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 400px;
  background: #f5f7fa;
  border-radius: 4px;
  padding: 16px;
}

.preview-container canvas {
  max-width: 100%;
  height: auto;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
}
</style>
