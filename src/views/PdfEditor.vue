<!--
  组件名称: PdfEditor
  功能摘要: PDF编辑器主页面，支持文件堆叠/展开、混合拖拽排序、选择合并
  使用场景: 应用的主视图
-->
<template>
  <div class="pdf-editor">
    <FileDetail
      v-if="viewingFile"
      :file="viewingFile"
      :originals="originals"
      :loading="loading"
      @close="closeFileDetail"
      @update-pages="(pages) => updatePageOrder(viewingFileId, pages)"
      @rename="(newName) => renameFile(viewingFileId, newName)"
    />

    <div v-show="!viewingFile">
      <header class="pdf-editor__header">
        <div class="pdf-editor__left">
          <h1>PDF 页面编辑器</h1>
          <el-button-group>
            <el-tooltip content="撤销 (Ctrl+Z)" placement="bottom">
              <el-button 
                :disabled="!history.canUndo()" 
                :icon="RefreshLeft"
                @click="history.undo()"
              />
            </el-tooltip>
            <el-tooltip content="重做 (Ctrl+Y)" placement="bottom">
              <el-button 
                :disabled="!history.canRedo()" 
                :icon="RefreshRight"
                @click="history.redo()"
              />
            </el-tooltip>
          </el-button-group>
        </div>

        <div class="pdf-editor__actions">
          <el-tooltip v-if="selectedItems.size > 0" content="取消所有选中的文件" placement="bottom">
            <el-button @click="clearSelection">
              取消选择 ({{ selectedItems.size }})
            </el-button>
          </el-tooltip>
          <el-tooltip v-if="selectedItems.size > 0" content="选中所有文件" placement="bottom">
            <el-button @click="selectAll">
              全选
            </el-button>
          </el-tooltip>
          <el-tooltip v-if="canMerge" content="将选中的文件合并为一个PDF" placement="bottom">
            <el-button type="warning" :loading="loading" @click="mergeFiles">
              合并为一个PDF
            </el-button>
          </el-tooltip>
          <el-tooltip v-if="selectedItems.size > 0" content="彻底删除选中的文件（不可撤销）" placement="bottom">
            <el-button type="danger" @click="removeSelectedPermanent">
              彻底删除 ({{ selectedItems.size }})
            </el-button>
          </el-tooltip>
          <el-tooltip content="导出所有可导出的PDF文件" placement="bottom">
            <el-button
              type="primary"
              :disabled="exportableFileCount === 0"
              :loading="loading"
              @click="exportAll"
            >
              导出所有PDF ({{ exportableFileCount }})
            </el-button>
          </el-tooltip>
          <el-tooltip v-if="missingCount > 0" :content="`有 ${missingCount} 个文件缺失，请重新选择文件恢复`" placement="bottom">
            <el-button type="danger" @click="restoreDialogVisible = true">
              恢复文件 ({{ missingCount }})
            </el-button>
          </el-tooltip>
          <el-tooltip v-if="missingCount > 0" content="清除缺失文件的记录" placement="bottom">
            <el-button @click="removeMissing">
              清除缺失
            </el-button>
          </el-tooltip>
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
          <draggable
            v-model="displayItems"
            item-key="id"
            class="pdf-editor__grid"
            ghost-class="sortable-ghost"
            chosen-class="sortable-chosen"
            drag-class="sortable-drag"
            :animation="200"
            :scroll="true"
            :scroll-fn="scrollFn"
            :scroll-sensitivity="scrollSensitivity"
            :scroll-speed="scrollSpeed"
            :force-fallback="true"
            :fallback-on-body="true"
            :disabled="isEditingFile"
            @start="handleDragStart"
            @end="handleDragEnd"
          >
            <template #item="{ element }">
              <div class="grid-item">
                <FileCard
                  v-if="element.numPages > 1"
                  :name="element.name"
                  :num-pages="element.numPages"
                  :selected="isSelected(element.id)"
                  :missing="element.missingNames.length > 0"
                  :missing-names="element.missingNames"
                  :deleted="element.deleted"
                  :first-page-key="`${element.pages[0]?.originalFileId ?? ''}_${element.pages[0]?.originalPageIndex ?? 0}`"
                  @select="(event) => handleFileClick(element.id, event)"
                  @expand="!element.deleted && element.missingNames.length === 0 && toggleExpand(element.id)"
                  @view="!element.deleted && element.missingNames.length === 0 && openFileDetail(element.id)"
                  @delete="toggleFileDelete(element.id)"
                  @copy="copyFile(element.id)"
                  @render="(canvas) => renderFileCover(element.id, canvas)"
                  @rename="(newName) => renameFile(element.id, newName)"
                  @editing-change="handleEditingChange"
                />

                <PageThumbnail
                  v-else
                  :page-num="(element.pages[0]?.originalPageIndex ?? 0) + 1"
                  :file-name="element.name"
                  :selected="isSelected(element.id)"
                  :missing="element.missingNames.length > 0"
                  :missing-names="element.missingNames"
                  :deleted="element.deleted"
                  :show-actions="true"
                  @render="(canvas) => renderPage(element.id, 1, canvas)"
                  @preview="!element.deleted && element.missingNames.length === 0 && openPreview(element.id, (element.pages[0]?.originalPageIndex ?? 0) + 1)"
                  @click="handleFileClick(element.id, $event)"
                  @toggle-delete="toggleFileDelete(element.id)"
                  @copy="copyFile(element.id)"
                  @rename="(newName) => renameFile(element.id, newName)"
                  @editing-change="handleEditingChange"
                />
              </div>
            </template>
            <template #footer>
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
            </template>
          </draggable>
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

      <RestoreDialog
        :visible="restoreDialogVisible"
        :missing-entries="missingEntries"
        @close="restoreDialogVisible = false"
        @restore="restoreFiles"
      />

      <ToastMessage ref="toastRef" :message="toastMessage" />
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';
import { Loading, Plus, UploadFilled, RefreshLeft, RefreshRight } from '@element-plus/icons-vue';
import draggable from 'vuedraggable';
import FileCard from '../components/FileCard.vue';
import PageThumbnail from '../components/PageThumbnail.vue';
import PdfPreviewDialog from '../components/PdfPreviewDialog.vue';
import RestoreDialog from '../components/RestoreDialog.vue';
import ToastMessage from '../components/ToastMessage.vue';
import FileDetail from './FileDetail.vue';
import { usePdf } from '../composables/usePdf';
import { useDragScroll } from '../composables/useDragScroll';
import { useHistory } from '../composables/useHistory';

const { scrollFn, scrollSensitivity, scrollSpeed, onDragStart: scrollDragStart, onDragEnd: scrollDragEnd } = useDragScroll();

const {
  originals,
  files,
  loading,
  error,
  selectedItems,
  canMerge,
  viewingFileId,
  viewingFile,
  missingCount,
  getMissingOriginalNames,
  addFiles,
  toggleExpand,
  toggleFileDelete,
  copyFile,
  removeSelectedPermanent,
  toggleSelect,
  isSelected,
  clearSelection,
  selectAll,
  selectRange,
  mergeFiles,
  renderPage,
  renderFileCover,
  updatePageOrder,
  renameFile,
  openFileDetail,
  closeFileDetail,
  exportAll,
  initFromStorage,
  restoreFiles,
  removeMissing,
  setFiles
} = usePdf();

const history = useHistory(files, setFiles);

// 监听文件列表变化并自动记录历史（除了初始化阶段）
let initialized = false;
watch(files, (newVal) => {
  if (!initialized) return;
  history.push(newVal);
}, { deep: true });

const fileInputRef = ref(null);
const isDragover = ref(false);
const restoreDialogVisible = ref(false);
const previewVisible = ref(false);
const previewPageNum = ref(1);
const previewFileId = ref(null);
const dragState = ref({ isDragging: false, draggedId: null, isDraggedSelected: false });
const lastClickedFileId = ref(null);
const isEditingFile = ref(false);
const toastRef = ref(null);
const toastMessage = ref('');

function handleEditingChange(editing) {
  isEditingFile.value = editing;
}

const exportableFileCount = computed(() =>
  files.value.filter(e => !e.deleted && getMissingOriginalNames(e).length === 0).length
);

const missingEntries = computed(() =>
  files.value
    .filter(entry => getMissingOriginalNames(entry).length > 0)
    .map(entry => ({
      id: entry.id,
      name: entry.name,
      numPages: entry.pages.length,
      missingNames: getMissingOriginalNames(entry)
    }))
);

const previewPdfBytes = computed(() => {
  const entry = files.value.find(f => f.id === previewFileId.value);
  if (!entry || entry.pages.length === 0) return null;
  const orig = originals.value.get(entry.pages[0].originalFileId);
  return orig?.bytes || null;
});

const displayItems = computed({
  get() {
    return files.value.map(entry => ({
      id: entry.id,
      name: entry.name,
      numPages: entry.pages.length,
      pages: entry.pages,
      deleted: entry.deleted || false,
      missingNames: getMissingOriginalNames(entry)
    }));
  },
  set(newItems) {
    if (dragState.value.isDraggedSelected && dragState.value.isDragging) {
      const draggedId = dragState.value.draggedId;
      const selectedIds = new Set();
      selectedItems.value.forEach(key => {
        if (key.startsWith('file:')) selectedIds.add(key.replace('file:', ''));
      });

      const targetIndex = newItems.findIndex(item => item.id === draggedId);
      if (targetIndex === -1) return;

      const selectedItemsList = [];
      const otherItems = [];
      newItems.forEach(item => {
        if (selectedIds.has(item.id)) selectedItemsList.push(item);
        else otherItems.push(item);
      });

      const result = [];
      let inserted = false;
      for (let i = 0; i < otherItems.length; i++) {
        if (!inserted && i >= targetIndex) {
          selectedItemsList.forEach(item => result.push(item));
          inserted = true;
        }
        result.push(otherItems[i]);
      }
      if (!inserted) selectedItemsList.forEach(item => result.push(item));

      const orderedFiles = [];
      result.forEach(item => {
        const file = files.value.find(f => f.id === item.id);
        if (file) orderedFiles.push(file);
      });
      files.value = orderedFiles;
    } else {
      const orderedFiles = [];
      newItems.forEach(item => {
        const file = files.value.find(f => f.id === item.id);
        if (file) orderedFiles.push(file);
      });
      files.value = orderedFiles;
    }
  }
});

function triggerFileInput() {
  fileInputRef.value?.click();
}

function handleContentDragEnter(e) {
  if (e.dataTransfer.types.includes('Files')) isDragover.value = true;
}

function handleContentDragOver(e) {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
}

function handleContentDragLeave(e) {
  if (e.relatedTarget === null || !e.currentTarget.contains(e.relatedTarget)) isDragover.value = false;
}

async function handleContentDrop(e) {
  isDragover.value = false;
  e.preventDefault();
  e.stopPropagation();
  const duplicates = await addFiles(e.dataTransfer.files);
  showDuplicateToast(duplicates);
  if (missingCount.value > 0) restoreDialogVisible.value = true;
}

async function handleFileChange(e) {
  const duplicates = await addFiles(e.target.files);
  showDuplicateToast(duplicates);
  e.target.value = '';
  if (missingCount.value > 0) restoreDialogVisible.value = true;
}

function showDuplicateToast(duplicates) {
  if (duplicates.length === 0) return;
  if (duplicates.length === 1) {
    toastMessage.value = `文件 "${duplicates[0]}" 已经添加过，无需重复添加`;
  } else {
    toastMessage.value = `${duplicates.length} 个文件已经添加过，无需重复添加`;
  }
}

function handleDragStart(evt) {
  const draggedId = displayItems.value[evt.oldIndex]?.id;
  dragState.value = {
    isDragging: true,
    draggedId,
    isDraggedSelected: selectedItems.value.has(`file:${draggedId}`)
  };
  scrollDragStart();
}

function handleDragEnd() {
  dragState.value = { isDragging: false, draggedId: null, isDraggedSelected: false };
  scrollDragEnd();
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
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
}

function handleKeyDown(e) {
  if (isEditingFile.value) return;

  // 撤销 Ctrl + Z
  if ((e.ctrlKey || e.metaKey) && e.key === 'z') {
    e.preventDefault();
    history.undo();
    return;
  }

  // 重做 Ctrl + Y 或 Ctrl + Shift + Z
  if ((e.ctrlKey || e.metaKey) && (e.key === 'y' || (e.shiftKey && e.key === 'z'))) {
    e.preventDefault();
    history.redo();
    return;
  }

  if ((e.ctrlKey || e.metaKey) && e.key === 'a') {
    e.preventDefault();
    selectAll();
  }
}

function handleFileClick(fileId, event) {
  if (event.shiftKey && lastClickedFileId.value) {
    selectRange(lastClickedFileId.value, fileId);
  } else {
    toggleSelect(fileId);
  }
  lastClickedFileId.value = fileId;
}

onMounted(() => {
  window.addEventListener('dragover', preventDragDefaults);
  window.addEventListener('drop', preventDragDefaults);
  window.addEventListener('keydown', handleKeyDown);
  
  // 初始化数据
  initFromStorage();
  
  // 初始化历史栈并标记为已完成初始化，开始监听变更
  history.init(files.value);
  initialized = true;
});

onUnmounted(() => {
  window.removeEventListener('dragover', preventDragDefaults);
  window.removeEventListener('drop', preventDragDefaults);
  window.removeEventListener('keydown', handleKeyDown);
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
  position: sticky;
  top: 0;
  background-color: #fff;
  z-index: 10;
  padding-top: 16px;
  margin-top: -20px;
  padding-left: 20px;
  padding-right: 20px;
  margin-left: -20px;
  margin-right: -20px;
}

.pdf-editor__left {
  display: flex;
  align-items: center;
  gap: 20px;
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
