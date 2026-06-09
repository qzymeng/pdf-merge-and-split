<!--
  组件名称: PdfEditor
  功能摘要: PDF编辑器主页面，支持文件堆叠/展开、混合拖拽排序、选择合并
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
      @update-pages="(pages) => updatePageOrder(viewingFileId, pages)"
    />

    <!-- 主页面 -->
    <div v-show="!viewingFile">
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
        <div v-if="loading" class="pdf-editor__loading">
          <el-icon class="is-loading" :size="32"><Loading /></el-icon>
          <p>处理中...</p>
        </div>

        <div
          v-else
          class="pdf-editor__content"
          :class="{ 'is-dragover': isDragover }"
          @dragenter="handleContentDragEnter"
          @dragover="handleContentDragOver"
          @dragleave="handleContentDragLeave"
          @drop="handleContentDrop"
        >
          <!-- 统一的可拖拽列表 -->
          <draggable
            v-model="displayItems"
            item-key="key"
            class="pdf-editor__grid"
            ghost-class="sortable-ghost"
            chosen-class="sortable-chosen"
            drag-class="sortable-drag"
            :animation="200"
            @end="handleDragEnd"
          >
            <template #item="{ element }">
              <div class="grid-item">
                <!-- 堆叠卡片 -->
                <FileCard
                  v-if="element.type === 'file'"
                  :name="element.name"
                  :num-pages="element.numPages"
                  :selected="isSelected(element.fileId)"
                  @select="toggleSelect(element.fileId)"
                  @expand="toggleExpand(element.fileId)"
                  @view="openFileDetail(element.fileId)"
                  @remove="removeFile(element.fileId)"
                  @render="(canvas) => renderFileCover(element.fileId, canvas)"
                />

                <!-- 展开的页面 -->
                <PageThumbnail
                  v-else-if="element.type === 'page'"
                  :page-num="element.originalIndex + 1"
                  :file-name="element.fileName"
                  :deleted="element.isDeleted"
                  :selected="isSelected(element.fileId, element.pageIndex)"
                  @toggle-delete="togglePageDelete(element.fileId, element.pageIndex)"
                  @render="(canvas) => renderPage(element.fileId, element.originalIndex + 1, canvas)"
                  @preview="openPreview(element.fileId, element.originalIndex + 1)"
                  @click="toggleSelect(element.fileId, element.pageIndex)"
                />
              </div>
            </template>
          </draggable>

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

        <div v-if="isDragover" class="drag-overlay">
          <el-icon :size="64"><UploadFilled /></el-icon>
          <p>松开鼠标添加PDF文件</p>
        </div>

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

      <PdfPreviewDialog
        :visible="previewVisible"
        :page-num="previewPageNum"
        :pdf-bytes="previewPdfBytes"
        @close="closePreview"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue';
import { Loading, Plus, UploadFilled } from '@element-plus/icons-vue';
import draggable from 'vuedraggable';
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
  exportAll
} = usePdf();

const fileInputRef = ref(null);
const isDragover = ref(false);

const previewVisible = ref(false);
const previewPageNum = ref(1);
const previewFileId = ref(null);

const previewPdfBytes = computed(() => {
  const file = files.value.find(f => f.id === previewFileId.value);
  return file?.bytes || null;
});

/**
 * 计算显示列表：堆叠卡片 + 展开的页面（扁平化）
 */
const displayItems = computed({
  get() {
    const items = [];

    files.value.forEach(file => {
      if (file.isExpanded) {
        // 展开状态：添加所有页面
        file.pages.forEach((page, index) => {
          items.push({
            type: 'page',
            key: `page-${file.id}-${page.originalIndex}`,
            fileId: file.id,
            fileName: file.name,
            pageIndex: index,
            originalIndex: page.originalIndex,
            isDeleted: page.isDeleted
          });
        });
      } else {
        // 堆叠状态：添加文件卡片
        items.push({
          type: 'file',
          key: `file-${file.id}`,
          fileId: file.id,
          name: file.name,
          numPages: file.numPages
        });
      }
    });

    return items;
  },
  set(newItems) {
    // 拖拽结束后，根据新的顺序更新文件和页面
    const newFiles = [];
    const pagesByFile = {};

    newItems.forEach(item => {
      if (item.type === 'file') {
        // 保持文件的原始数据
        const originalFile = files.value.find(f => f.id === item.fileId);
        if (originalFile) {
          newFiles.push(originalFile);
        }
      } else if (item.type === 'page') {
        // 收集页面，按文件分组
        if (!pagesByFile[item.fileId]) {
          pagesByFile[item.fileId] = [];
        }
        const originalFile = files.value.find(f => f.id === item.fileId);
        if (originalFile) {
          const originalPage = originalFile.pages.find(p => p.originalIndex === item.originalIndex);
          if (originalPage) {
            pagesByFile[item.fileId].push({ ...originalPage });
          }
        }
      }
    });

    // 更新文件顺序
    // 注意：这里需要保留所有文件，包括展开的文件
    const expandedFileIds = new Set(Object.keys(pagesByFile));
    const orderedFiles = [];

    // 先添加堆叠的文件
    newFiles.forEach(f => {
      if (!expandedFileIds.has(f.id)) {
        orderedFiles.push(f);
      }
    });

    // 再添加展开的文件（保持原顺序）
    files.value.forEach(f => {
      if (expandedFileIds.has(f.id)) {
        orderedFiles.push(f);
      }
    });

    // 更新展开文件的页面顺序
    Object.keys(pagesByFile).forEach(fileId => {
      const file = orderedFiles.find(f => f.id === fileId);
      if (file) {
        file.pages = pagesByFile[fileId];
      }
    });

    files.value = orderedFiles;
  }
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

function handleDragEnd() {
  // 拖拽结束后的处理已在 displayItems setter 中完成
}

function openPreview(fileId, pageNum) {
  previewFileId.value = fileId;
  previewPageNum.value = pageNum;
  previewVisible.value = true;
}

function closePreview() {
  previewVisible.value = false;
}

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
  margin-bottom: 20px;
}

.grid-item {
  min-width: 0;
}

/* 拖拽样式 */
.sortable-ghost {
  opacity: 0.4;
  border: 2px dashed #409eff !important;
  border-radius: 4px;
}

.sortable-chosen {
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

.sortable-drag {
  opacity: 0.8;
  transform: rotate(2deg);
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
