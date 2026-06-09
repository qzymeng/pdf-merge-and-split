<!--
  组件名称: PdfEditor
  功能摘要: PDF编辑器主页面，整合文件上传、页面预览、导出功能
  使用场景: 应用的主视图
-->
<template>
  <div class="pdf-editor">
    <header class="pdf-editor__header">
      <h1>PDF 页面编辑器</h1>
      <div v-if="pdfBytes" class="pdf-editor__actions">
        <el-button @click="reset">重新选择</el-button>
        <el-button
          type="primary"
          :disabled="!canExport"
          :loading="loading"
          @click="handleExport"
        >
          导出PDF ({{ keptIndices.length }} 页)
        </el-button>
      </div>
    </header>

    <main class="pdf-editor__main">
      <!-- 未加载PDF时显示上传区域 -->
      <FileUpload
        v-if="!pdfBytes"
        @file-selected="loadPdf"
      />

      <!-- 加载中 -->
      <div v-else-if="loading" class="pdf-editor__loading">
        <el-icon class="is-loading" :size="32"><Loading /></el-icon>
        <p>处理中...</p>
      </div>

      <!-- 页面网格 -->
      <div v-else class="pdf-editor__grid">
        <PageThumbnail
          v-for="(page, index) in pages"
          :key="page.pageIndex"
          :page-num="page.pageNum"
          :deleted="page.isDeleted"
          @toggle-delete="toggleDelete(index)"
          @render="(canvas) => renderPage(page.pageNum, canvas)"
          @preview="openPreview(page.pageNum)"
        />
      </div>

      <!-- 错误提示 -->
      <el-alert
        v-if="error"
        :title="error"
        type="error"
        show-icon
        closable
        @close="error = null"
      />
    </main>

    <!-- 预览弹窗 -->
    <PdfPreviewDialog
      :visible="previewVisible"
      :page-num="previewPageNum"
      :pdf-bytes="pdfBytes"
      @close="closePreview"
    />
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { Loading } from '@element-plus/icons-vue';
import FileUpload from '../components/FileUpload.vue';
import PageThumbnail from '../components/PageThumbnail.vue';
import PdfPreviewDialog from '../components/PdfPreviewDialog.vue';
import { usePdf } from '../composables/usePdf';

const {
  pdfBytes,
  pages,
  loading,
  error,
  keptIndices,
  canExport,
  loadPdf,
  renderPage,
  toggleDelete,
  exportPdf,
  reset
} = usePdf();

// 预览弹窗状态
const previewVisible = ref(false);
const previewPageNum = ref(1);

function openPreview(pageNum) {
  previewPageNum.value = pageNum;
  previewVisible.value = true;
}

function closePreview() {
  previewVisible.value = false;
}

function handleExport() {
  exportPdf('edited_output.pdf');
}
</script>

<style scoped>
.pdf-editor {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

.pdf-editor__header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #ebeef5;
}

.pdf-editor__header h1 {
  margin: 0;
  font-size: 20px;
  color: #303133;
}

.pdf-editor__actions {
  display: flex;
  gap: 12px;
}

.pdf-editor__loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px;
  color: #909399;
}

.pdf-editor__loading p {
  margin-top: 12px;
}

.pdf-editor__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
}
</style>
