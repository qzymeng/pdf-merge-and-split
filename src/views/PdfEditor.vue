<!--
  组件名称: PdfEditor
  功能摘要: PDF编辑器主页面，支持文件堆叠/展开、选择合并、查看详情
  使用场景: 应用的主视图
-->
<template>
  <div class="pdf-editor">
    <!-- 文件详情页面 -->
    <FileDetail
      v-if="viewingFile"
      :file="viewingFile"
      :loading="loading"
      @close="closeFileDetail"
      @update-pages="handleUpdatePages"
    />

    <!-- 主页面 -->
    <template v-else>
      <header class="pdf-editor__header">
        <h1>PDF 页面编辑器</h1>
        <div class="pdf-editor__actions">
          <el-button
            v-if="selectedItems.size > 0"
            @click="clearSelection"
          >
            取消选择 ({{ selectedItems.size }})
          </el-button>
          <el-button
            v-if="canMerge"
            type="warning"
            :loading="loading"
            @click="mergeFiles"
          >
            合并为一个PDF
          </el-button>
          <el-button
            type="primary"
            :disabled="files.length === 0"
            :loading="loading"
            @click="exportAll"
          >
            导出所有PDF
          </el-button>
        </div>
      </header>

      <main class="pdf-editor__main">
        <!-- 加载中 -->
        <div v-if="loading" class="pdf-editor__loading">
          <el-icon class="is-loading" :size="32"><Loading /></el-icon>
          <p>处理中...</p>
        </div>

        <!-- 混合网格 -->
        <div
          v-else
          class="pdf-editor__content"
          :class="{ 'is-dragover': isDragover }"
          @dragenter="handleContentDragEnter"
          @dragover="handleContentDragOver"
          @dragleave="handleContentDragLeave"
          @drop="handleContentDrop"
        >
          <div class="pdf-editor__grid">
            <template v-for="file in files" :key="file.id">
              <!-- 展开的页面（独立的单页面） -->
              <template v-if="file.isExpanded">
                <PageThumbnail
                  v-for="(page, index) in file.pages"
                  :key="`${file.id}-${page.originalIndex}`"
                  :page-num="page.originalIndex + 1"
                  :file-name="file.name"
                  :deleted="page.isDeleted"
                  :selected="isSelected(file.id, index)"
                  @toggle-delete="togglePageDeleteForFile(file.id, index)"
                  @render="(canvas) => renderPage(file.id, page.originalIndex + 1, canvas)"
                  @preview="openPreview(file.id, page.originalIndex + 1)"
                  @click="toggleSelect(file.id, index)"
                />
              </template>

              <!-- 堆叠卡片 -->
              <FileCard
                v-else
                :key="`card-${file.id}-${file.updateKey || 0}`"
                :name="file.name"
                :num-pages="file.numPages"
                :selected="isSelected(file.id)"
                @select="toggleSelect(file.id)"
                @expand="toggleExpand(file.id)"
                @view="openFileDetail(file.id)"
                @remove="removeFile(file.id)"
                @render="(canvas) => renderFileCover(file.id, canvas)"
              />
            </template>

            <!-- 添加文件按钮 -->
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
          </div>
        </div>

        <!-- 拖拽提示遮罩 -->
        <div v-if="isDragover" class="drag-overlay">
          <el-icon :size="64"><UploadFilled /></el-icon>
          <p>松开鼠标添加PDF文件</p>
        </div>

        <!-- 错误提示 -->
        <el-alert
          v-if="error"
          :title="error"
          type="error"
          show-icon
          closable
          @close="error = null"
          class="pdf-editor__error"
        />
      </main>

      <!-- 预览弹窗 -->
      <PdfPreviewDialog
        :visible="previewVisible"
        :page-num="previewPageNum"
        :pdf-bytes="previewPdfBytes"
        @close="closePreview"
      />
    </template>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { Loading, Plus, UploadFilled } from '@element-plus/icons-vue';
import FileCard from '../components/FileCard.vue';
import PageThumbnail from '../components/PageThumbnail.vue';
import PdfPreviewDialog from '../components/PdfPreviewDialog.vue';
import FileDetail from './FileDetail.vue';
import { usePdf } from '../composables/usePdf';

const {
  files,
  loading,
  error,
  selectedItems,
  canMerge,
  viewingFileId,
  viewingFile,
  addFile,
  toggleExpand,
  removeFile,
  toggleSelect,
  isSelected,
  clearSelection,
  mergeFiles,
  togglePageDelete,
  renderPage,
  renderFileCover,
  updatePageOrder,
  openFileDetail,
  closeFileDetail,
  exportFile,
  exportAll
} = usePdf();

const fileInputRef = ref(null);
const isDragover = ref(false);

// 预览弹窗状态
const previewVisible = ref(false);
const previewPageNum = ref(1);
const previewFileId = ref(null);

const previewPdfBytes = computed(() => {
  const file = files.value.find(f => f.id === previewFileId.value);
  return file?.bytes || null;
});

function triggerFileInput() {
  fileInputRef.value?.click();
}

function handleContentDragEnter(e) {
  if (e.dataTransfer.types.includes('Files')) {
    isDragover.value = true;
  }
}

function handleContentDragOver(e) {
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault();
  }
}

function handleContentDragLeave(e) {
  if (e.relatedTarget === null || !e.currentTarget.contains(e.relatedTarget)) {
    isDragover.value = false;
  }
}

async function handleContentDrop(e) {
  isDragover.value = false;
  e.preventDefault();
  e.stopPropagation();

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

function togglePageDeleteForFile(fileId, pageIndex) {
  const file = files.value.find(f => f.id === fileId);
  if (file && file.pages[pageIndex]) {
    file.pages[pageIndex].isDeleted = !file.pages[pageIndex].isDeleted;
  }
}

function handleUpdatePages(newPages) {
  if (viewingFile.value) {
    viewingFile.value.pages = newPages;
    // 增加 updateKey 强制封面重新渲染
    viewingFile.value.updateKey = (viewingFile.value.updateKey || 0) + 1;
  }
}

function openPreview(fileId, pageNum) {
  previewFileId.value = fileId;
  previewPageNum.value = pageNum;
  previewVisible.value = true;
}

function closePreview() {
  previewVisible.value = false;
}

// 阻止浏览器默认的拖拽行为
function preventDragDefaults(e) {
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault();
  }
}

onMounted(() => {
  window.addEventListener('dragover', preventDragDefaults);
  window.addEventListener('drop', preventDragDefaults);
});

onUnmounted(() => {
  window.removeEventListener('dragover', preventDragDefaults);
  window.removeEventListener('drop', preventDragDefaults);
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
  flex-wrap: wrap;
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

.pdf-editor__main {
  position: relative;
  min-height: 300px;
}

.pdf-editor__content {
  min-height: 300px;
  padding: 4px;
  border: 2px dashed transparent;
  border-radius: 8px;
  transition: border-color 0.3s, background-color 0.3s;
}

.pdf-editor__content.is-dragover {
  border-color: #409eff;
  background-color: rgba(64, 158, 255, 0.05);
}

.pdf-editor__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(160px, 1fr));
  gap: 20px;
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

.pdf-editor__error {
  margin-top: 16px;
}
</style>
