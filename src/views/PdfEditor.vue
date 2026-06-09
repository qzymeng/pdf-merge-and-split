<!--
  组件名称: PdfEditor
  功能摘要: PDF编辑器主页面，文件列表和页面编辑两种视图
  使用场景: 应用的主视图
-->
<template>
  <div class="pdf-editor">
    <header class="pdf-editor__header">
      <h1>PDF 页面编辑器</h1>
      <div v-if="activeFile" class="pdf-editor__actions">
        <el-button @click="closeFile">返回列表</el-button>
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
      <!-- 加载中 -->
      <div v-if="loading" class="pdf-editor__loading">
        <el-icon class="is-loading" :size="32"><Loading /></el-icon>
        <p>处理中...</p>
      </div>

      <!-- 文件列表视图 -->
      <div
        v-else-if="!activeFile"
        ref="dropZoneRef"
        class="pdf-editor__file-list"
        :class="{ 'is-dragover': isDragover }"
        @dragenter.prevent="handleDragEnter"
        @dragover.prevent
        @drop.prevent="handleDrop"
      >
        <FileCard
          v-for="(file, index) in files"
          :key="index"
          :name="file.name"
          :num-pages="file.numPages"
          @open="openFile(index)"
          @remove="removeFile(index)"
          @render="(canvas) => renderFileCover(index, canvas)"
        />

        <!-- 添加文件卡片 -->
        <div class="add-card" @click="triggerFileInput">
          <input
            ref="fileInputRef"
            type="file"
            accept="application/pdf"
            multiple
            class="add-card__input"
            @change="handleFileChange"
          />
          <el-icon :size="48"><Plus /></el-icon>
          <p>添加PDF文件</p>
        </div>

        <!-- 拖拽提示遮罩 -->
        <div v-if="isDragover" class="drag-overlay">
          <el-icon :size="64"><UploadFilled /></el-icon>
          <p>松开鼠标添加PDF文件</p>
        </div>
      </div>

      <!-- 页面编辑视图 -->
      <draggable
        v-else-if="activeFile"
        :list="activeFile.pages"
        item-key="originalIndex"
        class="pdf-editor__grid"
        ghost-class="page-ghost"
        @change="handleDragChange"
      >
        <template #item="{ element, index }">
          <PageThumbnail
            :page-num="element.pageNum"
            :deleted="element.isDeleted"
            @toggle-delete="toggleDelete(index)"
            @render="(canvas) => renderPage(element.pageNum, canvas)"
            @preview="openPreview(element.pageNum)"
          />
        </template>
      </draggable>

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
import { ref, onMounted, onUnmounted } from 'vue';
import { Loading, Plus, UploadFilled, Rank } from '@element-plus/icons-vue';
import draggable from 'vuedraggable';
import FileCard from '../components/FileCard.vue';
import PageThumbnail from '../components/PageThumbnail.vue';
import PdfPreviewDialog from '../components/PdfPreviewDialog.vue';
import { usePdf } from '../composables/usePdf';

const {
  files,
  activeFile,
  pages,
  pdfBytes,
  loading,
  error,
  keptIndices,
  canExport,
  addFile,
  openFile,
  closeFile,
  removeFile,
  renderPage,
  renderFileCover,
  toggleDelete,
  updatePageOrder,
  exportPdf
} = usePdf();

const fileInputRef = ref(null);
const dropZoneRef = ref(null);
const isDragover = ref(false);

// 预览弹窗状态
const previewVisible = ref(false);
const previewPageNum = ref(1);

function triggerFileInput() {
  fileInputRef.value?.click();
}

function handleDragEnter(e) {
  isDragover.value = true;
}

function handleGlobalDragLeave(e) {
  // 只有当鼠标真正离开浏览器窗口时才重置
  if (e.relatedTarget === null) {
    isDragover.value = false;
  }
}

async function handleDrop(e) {
  isDragover.value = false;
  const fileList = e.dataTransfer.files;
  for (const file of fileList) {
    if (file.type === 'application/pdf') {
      await addFile(file);
    }
  }
}

async function handleFileChange(e) {
  const fileList = e.target.files;
  for (const file of fileList) {
    await addFile(file);
  }
  e.target.value = '';
}

function openPreview(pageNum) {
  previewPageNum.value = pageNum;
  previewVisible.value = true;
}

function closePreview() {
  previewVisible.value = false;
}

function handleExport() {
  exportPdf();
}

function handleDragChange() {
  // 列表已由 draggable 自动更新，只需更新页码
  if (activeFile.value) {
    activeFile.value.pages.forEach((page, i) => {
      page.pageIndex = i;
      page.pageNum = i + 1;
    });
  }
}

// 阻止浏览器默认的拖拽行为
function preventDragDefaults(e) {
  e.preventDefault();
}

onMounted(() => {
  window.addEventListener('dragover', preventDragDefaults);
  window.addEventListener('drop', preventDragDefaults);
  window.addEventListener('dragleave', handleGlobalDragLeave);
});

onUnmounted(() => {
  window.removeEventListener('dragover', preventDragDefaults);
  window.removeEventListener('drop', preventDragDefaults);
  window.removeEventListener('dragleave', handleGlobalDragLeave);
});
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

.pdf-editor__file-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 20px;
  position: relative;
  min-height: 300px;
  padding: 20px;
  border: 2px dashed transparent;
  border-radius: 8px;
  transition: border-color 0.3s, background-color 0.3s;
}

.pdf-editor__file-list.is-dragover {
  border-color: #409eff;
  background-color: rgba(64, 158, 255, 0.05);
}

.pdf-editor__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
}

.page-ghost {
  opacity: 0.5;
  border: 2px dashed #409eff;
}

.add-card {
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  min-height: 200px;
  border: 2px dashed #dcdfe6;
  border-radius: 8px;
  cursor: pointer;
  transition: border-color 0.3s, background-color 0.3s;
  color: #909399;
}

.add-card:hover {
  border-color: #409eff;
  background-color: #ecf5ff;
  color: #409eff;
}

.add-card p {
  margin: 8px 0 0;
  font-size: 14px;
}

.add-card__input {
  display: none;
}

.drag-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  background: rgba(64, 158, 255, 0.1);
  backdrop-filter: blur(4px);
  z-index: 1000;
  color: #409eff;
  pointer-events: none;
}

.drag-overlay p {
  margin: 16px 0 0;
  font-size: 18px;
}
</style>
