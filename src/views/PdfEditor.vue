<!--
  组件名称: PdfEditor
  功能摘要: PDF编辑器主页面，支持文件堆叠/展开、混合拖拽排序、选择合并
  使用场景: 应用的主视图
-->
<template>
  <PdfPageEditor
    v-if="editingPage"
    :file-name="editingPage.fileName"
    :page-num="editingPage.pageNum"
    :pdf-bytes="editingPage.pdfBytes"
    :elements="editingPage.elements"
    @back="closePageEditor"
    @save="savePageElements"
  />

  <div v-else class="pdf-editor">
    <FileDetail
      v-if="viewingFile"
      :file="viewingFile"
      :originals="originals"
      :loading="loading"
      @close="closeFileDetail"
      @update-pages="(pages) => updatePageOrder(viewingFileId, pages)"
      @edit-page="(pageIndex) => openPageEditor(viewingFileId, pageIndex)"
      @rename="(newName) => renameFile(viewingFileId, newName)"
    />

    <div v-show="!viewingFile">
      <AppHeader
        :undo-disabled="!history.canUndo()"
        :redo-disabled="!history.canRedo()"
        :selected-count="selectedItems.size"
        :missing-count="missingCount"
        :can-merge="canMerge"
        :exportable-count="exportableFileCount"
        :loading="loading"
        :export-disabled="exportableFileCount === 0"
        @undo="undoHistory"
        @redo="redoHistory"
        @clear-selection="clearSelection"
        @select-all="selectAll"
        @merge="mergeFiles"
        @remove-permanent="removeSelectedPermanent"
        @open-restore="restoreDialogVisible = true"
        @clear-missing="removeMissing"
        @export-all="exportAll"
      />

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
            draggable=".grid-item"
            :handle="isMobile ? '.drag-handle' : undefined"
            :animation="200"
            :fallback-tolerance="4"
            :scroll="true"
            :scroll-fn="scrollFn"
            :scroll-sensitivity="scrollSensitivity"
            :scroll-speed="scrollSpeed"
            :force-fallback="isMobile"
            :fallback-on-body="isMobile"
            :disabled="isEditingFile"
            @start="handleDragStart"
            @end="handleDragEnd"
          >
            <template #item="{ element }">
              <div class="grid-item">
                <FileCard
                  v-if="element.pages.length > 1"
                  :name="element.name"
                  :num-pages="element.numPages"
                  :selected="isSelected(element.id)"
                  :missing="element.missingNames.length > 0"
                  :missing-names="element.missingNames"
                  :deleted="element.deleted"
                  :first-page-key="element.coverPageKey"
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
                  :show-edit="true"
                  @render="(canvas) => renderPage(element.id, 1, canvas)"
                  @preview="!element.deleted && element.missingNames.length === 0 && openPreview(element.id, (element.pages[0]?.originalPageIndex ?? 0) + 1)"
                  @edit="!element.deleted && element.missingNames.length === 0 && openPageEditor(element.id, 0)"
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
        :elements="previewPageElements"
        @close="closePreview"
        @edit="openPageEditor(previewFileId, 0)"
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
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue';
import { Loading, Plus, UploadFilled } from '@element-plus/icons-vue';
import draggable from 'vuedraggable';
import AppHeader from '../components/AppHeader.vue';
import FileCard from '../components/FileCard.vue';
import PageThumbnail from '../components/PageThumbnail.vue';
import PdfPreviewDialog from '../components/PdfPreviewDialog.vue';
import RestoreDialog from '../components/RestoreDialog.vue';
import ToastMessage from '../components/ToastMessage.vue';
import FileDetail from './FileDetail.vue';
import PdfPageEditor from './PdfPageEditor.vue';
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
  updatePageElements,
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

// 监听文件列表变化并自动记录历史（除了初始化阶段）。
// 进入页面编辑器时，元素改动由编辑器自身的历史栈管理，这里不再压入全局页面历史，
// 使“页面排序/删除”与“页面内元素编辑”的撤销重做互不干扰。
let initialized = false;
watch(files, (newVal) => {
  if (!initialized) return;
  if (editingPage.value) return;
  history.push(newVal);
}, { deep: true });

const fileInputRef = ref(null);
const isDragover = ref(false);
const restoreDialogVisible = ref(false);
const previewVisible = ref(false);
const previewPageNum = ref(1);
const previewFileId = ref(null);
const editingPage = ref(null);
const dragState = ref({ isDragging: false, draggedId: null, isDraggedSelected: false });
const suppressCardClick = ref(false);
const lastClickedFileId = ref(null);
const isEditingFile = ref(false);
const toastRef = ref(null);
const toastMessage = ref('');
const isMobile = ref(window.innerWidth <= 768);

function updateIsMobile() {
  isMobile.value = window.innerWidth <= 768;
}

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

// 单页文件从入口预览时始终编辑其唯一的页面引用。
const previewPageElements = computed(() => {
  const entry = files.value.find(f => f.id === previewFileId.value);
  return entry?.pages[0]?.elements || [];
});

const displayItems = computed({
  get() {
    return files.value.map(entry => {
      // 软删除页面不计入展示页数，封面跟随当前第一个未删除页面。
      const activePages = entry.pages.filter(page => !page.deleted);
      const coverPage = activePages[0] || entry.pages[0];

      return {
        id: entry.id,
        name: entry.name,
        numPages: activePages.length,
        pages: entry.pages,
        coverPageKey: coverPage
          ? `${coverPage.originalFileId}_${coverPage.originalPageIndex}`
          : '',
        deleted: entry.deleted || false,
        missingNames: getMissingOriginalNames(entry)
      };
    });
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
  suppressCardClick.value = true;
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
  window.setTimeout(() => {
    suppressCardClick.value = false;
  }, 0);
}

function openPreview(fileId, pageNum) {
  previewFileId.value = fileId;
  previewPageNum.value = pageNum;
  previewVisible.value = true;
}

function closePreview() {
  previewVisible.value = false;
}

/**
 * 进入独立页面编辑工作台。页面引用保存的是当前文件中的位置，原始 PDF 字节由原始文件映射提供。
 * @param {string} fileId - 当前编辑文件的 ID。
 * @param {number} pageIndex - 页面在当前文件中的索引。
 * @returns {void}
 */
function openPageEditor(fileId, pageIndex) {
  const file = files.value.find(entry => entry.id === fileId);
  const page = file?.pages?.[pageIndex];
  const original = page && originals.value.get(page.originalFileId);
  if (!file || !page || !original?.bytes) return;

  editingPage.value = {
    fileId,
    pageIndex,
    pageNum: page.originalPageIndex + 1,
    pdfBytes: original.bytes,
    elements: page.elements || [],
    fileName: file.name
  };
  closePreview();
}

/**
 * 保存独立工作台提交的页面元素，并保持在编辑页以便继续调整。
 * @param {Array} elements - 已规范化的页面覆盖元素。
 * @returns {void}
 */
function savePageElements(elements) {
  if (!editingPage.value) return;
  updatePageElements(editingPage.value.fileId, editingPage.value.pageIndex, elements);
  editingPage.value = { ...editingPage.value, elements };
}

/**
 * 将全局历史栈恢复后的当前页元素同步给独立编辑页，保证编辑画布立即反映撤销或重做结果。
 * @returns {void}
 */
function syncEditingPageElements() {
  if (!editingPage.value) return;
  const page = files.value.find(entry => entry.id === editingPage.value.fileId)?.pages[editingPage.value.pageIndex];
  if (!page) return;
  editingPage.value = { ...editingPage.value, elements: page.elements || [] };
}

async function undoHistory() {
  // 编辑页可能刚提交元素；先等待其触发的 files 监听器把快照写入历史栈。
  await nextTick();
  if (!history.canUndo()) return;
  history.undo();
  syncEditingPageElements();
}

async function redoHistory() {
  await nextTick();
  if (!history.canRedo()) return;
  history.redo();
  syncEditingPageElements();
}

function closePageEditor() {
  editingPage.value = null;
  // 编辑器内的元素改动已写入 files 但未进全局历史，退出时把最新 files 更新为历史栈基线，
  // 之后对页面排序/删除执行撤销时才不会连带回退这些元素改动。
  history.replaceTop(files.value);
}

function preventDragDefaults(e) {
  if (e.dataTransfer.types.includes('Files')) e.preventDefault();
}

function handleKeyDown(e) {
  if (isEditingFile.value || editingPage.value) return;
  const shortcutKey = e.key.toLowerCase();

  // 撤销 Ctrl + Z
  if ((e.ctrlKey || e.metaKey) && shortcutKey === 'z') {
    e.preventDefault();
    if (e.shiftKey) redoHistory();
    else undoHistory();
    return;
  }

  // 重做 Ctrl + Y 或 Ctrl + Shift + Z
  if ((e.ctrlKey || e.metaKey) && shortcutKey === 'y') {
    e.preventDefault();
    redoHistory();
    return;
  }

  if (editingPage.value) return;

  if ((e.ctrlKey || e.metaKey) && shortcutKey === 'a') {
    e.preventDefault();
    selectAll();
  }
}

function handleFileClick(fileId, event) {
  if (dragState.value.isDragging || suppressCardClick.value) return;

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
  window.addEventListener('resize', updateIsMobile);
  updateIsMobile();
  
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
  window.removeEventListener('resize', updateIsMobile);
});
</script>

<style scoped>
.pdf-editor {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

@media (max-width: 768px) {
  .pdf-editor {
    padding: 12px;
  }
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

@media (max-width: 768px) {
  .pdf-editor__grid {
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 12px;
  }
}

@media (max-width: 360px) {
  .pdf-editor__grid {
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  }
}

.grid-item {
  min-width: 0;
}

@media (max-width: 768px) {
  .grid-item {
    touch-action: pan-y;
  }

  .grid-item :deep(.drag-handle) {
    touch-action: none;
  }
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

@media (max-width: 768px) {
  .add-card {
    min-height: 160px;
  }
  .add-card .el-icon {
    font-size: 32px !important;
  }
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
