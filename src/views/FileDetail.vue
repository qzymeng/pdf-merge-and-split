<!--
  组件名称: FileDetail
  功能摘要: PDF文件详情页面，显示所有页面，支持排序和删除
  使用场景: 点击查看详情按钮后进入的页面
-->
<template>
  <div v-if="file" class="file-detail">
    <header class="file-detail__header">
      <div class="file-detail__title">
        <el-tooltip content="返回主页" placement="bottom">
          <el-button @click="handleBack">
            <el-icon><ArrowLeft /></el-icon>
            返回
          </el-button>
        </el-tooltip>
        <el-tooltip :content="`${file.name} (${file.numPages} 页)`" placement="bottom">
          <h2>{{ file.name }} ({{ file.numPages }} 页)</h2>
        </el-tooltip>
      </div>
    </header>

    <main class="file-detail__main">
      <draggable
        v-model="localPages"
        item-key="originalIndex"
        class="file-detail__grid"
        ghost-class="page-ghost"
        @end="handleDragEnd"
      >
        <template #item="{ element }">
          <div @click="openPreview(element.originalIndex + 1)">
            <PageThumbnail
              :page-num="element.originalIndex + 1"
              :file-name="file.name"
              :deleted="element.isDeleted"
              :show-preview="false"
              @toggle-delete="handleToggleDelete(element.originalIndex)"
              @render="(canvas) => handleRenderPage(element.originalIndex + 1, canvas)"
            />
          </div>
        </template>
      </draggable>
    </main>

    <!-- 预览弹窗 -->
    <PdfPreviewDialog
      :visible="previewVisible"
      :page-num="previewPageNum"
      :pdf-bytes="file.bytes"
      @close="closePreview"
    />
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { ArrowLeft } from '@element-plus/icons-vue';
import draggable from 'vuedraggable';
import PageThumbnail from '../components/PageThumbnail.vue';
import PdfPreviewDialog from '../components/PdfPreviewDialog.vue';
import { renderPageToCanvas } from '../services/pdfService';

const props = defineProps({
  file: {
    type: Object,
    default: () => ({ name: '', bytes: null, numPages: 0, pages: [] })
  },
  loading: {
    type: Boolean,
    default: false
  }
});

const emit = defineEmits(['close', 'update-pages']);

// 本地页面副本，用于拖拽排序
const localPages = ref(props.file ? [...props.file.pages] : []);

// 监听 file 变化，更新本地页面
watch(() => props.file, (newFile) => {
  if (newFile && newFile.pages) {
    localPages.value = [...newFile.pages];
  }
}, { deep: true });

// 预览弹窗状态
const previewVisible = ref(false);
const previewPageNum = ref(1);

async function handleRenderPage(originalPageNum, canvas) {
  if (!props.file.bytes || !canvas) return;
  try {
    await renderPageToCanvas(props.file.bytes, originalPageNum, canvas, 0.3);
  } catch (e) {
    console.error('页面渲染失败:', originalPageNum, e);
  }
}

function handleDragEnd() {
  // 拖拽后保持原始页码，只更新顺序
  emit('update-pages', [...localPages.value]);
}

function handleToggleDelete(originalIndex) {
  const page = localPages.value.find(p => p.originalIndex === originalIndex);
  if (page) {
    page.isDeleted = !page.isDeleted;
    emit('update-pages', [...localPages.value]);
  }
}

function handleBack() {
  emit('close');
}

function openPreview(originalPageNum) {
  previewPageNum.value = originalPageNum;
  previewVisible.value = true;
}

function closePreview() {
  previewVisible.value = false;
}
</script>

<style scoped>
.file-detail {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

.file-detail__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #ebeef5;
}

.file-detail__title {
  display: flex;
  align-items: center;
  gap: 16px;
}

.file-detail__title h2 {
  margin: 0;
  font-size: 18px;
  color: #303133;
}

.file-detail__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
}

.page-ghost {
  opacity: 0.5;
  border: 2px dashed #409eff;
}
</style>
