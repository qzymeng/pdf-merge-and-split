<!--
  组件名称: PdfEditor
  功能摘要: PDF编辑器主页面，支持文件堆叠/展开混合显示、跨文件拖拽、导出合并
  使用场景: 应用的主视图
-->
<template>
  <div class="pdf-editor">
    <header class="pdf-editor__header">
      <h1>PDF 页面编辑器</h1>
      <div class="pdf-editor__actions">
        <el-button
          type="primary"
          :disabled="!canExport"
          :loading="loading"
          @click="handleExport"
        >
          导出合并PDF ({{ allPages.length }} 页)
        </el-button>
      </div>
    </header>

    <main class="pdf-editor__main">
      <!-- 加载中 -->
      <div v-if="loading" class="pdf-editor__loading">
        <el-icon class="is-loading" :size="32"><Loading /></el-icon>
        <p>处理中...</p>
      </div>

      <!-- 混合网格：堆叠卡片 + 展开的页面 -->
      <div
        v-else
        class="pdf-editor__content"
        :class="{ 'is-dragover': isDragover }"
        @dragenter="handleContentDragEnter"
        @dragover="handleContentDragOver"
        @dragleave="handleContentDragLeave"
        @drop="handleContentDrop"
      >
        <draggable
          :list="displayItems"
          item-key="key"
          class="pdf-editor__grid"
          ghost-class="item-ghost"
          :group="{ name: 'pdf-pages' }"
          @start="isDragging = true"
          @end="isDragging = false"
          @change="handleDragChange"
        >
          <template #item="{ element }">
            <div class="grid-item">
              <!-- 堆叠卡片 -->
              <FileCard
                v-if="element.type === 'stack'"
                :name="element.name"
                :num-pages="element.numPages"
                @expand="toggleExpand(element.fileId)"
                @remove="removeFile(element.fileId)"
                @render="(canvas) => renderFileCover(element.fileId, canvas)"
              />

              <!-- 单个页面 -->
              <PageThumbnail
                v-else-if="element.type === 'page'"
                :page-num="element.pageNum"
                :file-name="element.fileName"
                :deleted="element.isDeleted"
                @toggle-delete="toggleDelete(element.fileId, element.pageIndex)"
                @render="(canvas) => renderPage(element.fileId, element.pageNum, canvas)"
                @preview="openPreview(element.fileId, element.pageNum)"
              />

              <!-- 添加文件按钮 -->
              <div v-else-if="element.type === 'add'" class="add-card" @click="triggerFileInput">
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
          </template>
        </draggable>
      </div>

      <!-- 拖拽提示遮罩 -->
      <div v-if="isDragover && !isDragging" class="drag-overlay">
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
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { Loading, Plus, UploadFilled } from '@element-plus/icons-vue';
import draggable from 'vuedraggable';
import FileCard from '../components/FileCard.vue';
import PageThumbnail from '../components/PageThumbnail.vue';
import PdfPreviewDialog from '../components/PdfPreviewDialog.vue';
import { usePdf } from '../composables/usePdf';

const {
  files,
  loading,
  error,
  allPages,
  canExport,
  addFile,
  toggleExpand,
  removeFile,
  toggleDelete,
  renderPage,
  renderFileCover,
  reorderPages,
  exportPdf
} = usePdf();

const fileInputRef = ref(null);
const isDragover = ref(false);
const isDragging = ref(false); // 标记是否在拖拽页面排序

// 预览弹窗状态
const previewVisible = ref(false);
const previewPageNum = ref(1);
const previewFileId = ref(null);

const previewPdfBytes = computed(() => {
  const file = files.value.find(f => f.id === previewFileId.value);
  return file?.bytes || null;
});

// 计算显示列表：堆叠卡片 + 展开的页面 + 添加按钮
const displayItems = computed(() => {
  const items = [];

  files.value.forEach(file => {
    if (file.isExpanded) {
      // 展开状态：添加该文件的所有页面
      file.pages.forEach((page, index) => {
        items.push({
          type: 'page',
          key: `page-${file.id}-${page.originalIndex}`,
          fileId: file.id,
          fileName: file.name,
          pageIndex: index,
          originalIndex: page.originalIndex,
          pageNum: page.pageNum,
          isDeleted: page.isDeleted
        });
      });
    } else {
      // 堆叠状态：添加一个堆叠卡片
      items.push({
        type: 'stack',
        key: `stack-${file.id}`,
        fileId: file.id,
        name: file.name,
        numPages: file.numPages
      });
    }
  });

  // 最后添加"添加文件"按钮
  items.push({
    type: 'add',
    key: 'add-file'
  });

  return items;
});

function triggerFileInput() {
  fileInputRef.value?.click();
}

// 区分文件拖拽和页面拖拽
function handleContentDragEnter(e) {
  // 如果是内部页面拖拽，不处理
  if (isDragging.value) return;

  // 检查是否包含文件
  if (e.dataTransfer.types.includes('Files')) {
    isDragover.value = true;
  }
}

function handleContentDragOver(e) {
  // 如果是内部页面拖拽，不阻止默认行为
  if (isDragging.value) return;

  // 如果是文件拖拽，阻止默认行为以允许放置
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault();
  }
}

function handleContentDragLeave(e) {
  if (isDragging.value) return;

  if (e.relatedTarget === null || !e.currentTarget.contains(e.relatedTarget)) {
    isDragover.value = false;
  }
}

async function handleContentDrop(e) {
  if (isDragging.value) return;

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

function handleDragChange() {
  // 根据拖拽后的顺序更新各文件的页面顺序（过滤掉add类型）
  const pageItems = displayItems.value.filter(item => item.type === 'page');
  reorderPages(pageItems);
}

function openPreview(fileId, pageNum) {
  previewFileId.value = fileId;
  previewPageNum.value = pageNum;
  previewVisible.value = true;
}

function closePreview() {
  previewVisible.value = false;
}

function handleExport() {
  exportPdf();
}

// 阻止浏览器默认的拖拽行为（仅针对外部文件拖拽）
function preventDragDefaults(e) {
  // 如果是内部拖拽，不阻止
  if (isDragging.value) return;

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
  margin-bottom: 20px;
}

.grid-item {
  min-width: 0;
}

.item-ghost {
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

.pdf-editor__error {
  margin-top: 16px;
}
</style>
