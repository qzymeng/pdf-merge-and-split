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
        <div v-if="isEditing" class="file-detail__edit">
          <input
            ref="inputRef"
            v-model="editingName"
            class="file-detail__edit-input"
            @blur="handleRename"
            @keyup.enter="handleRename"
            @keyup.escape="cancelEdit"
            @mousedown.stop
            @click.stop
            @keydown.ctrl.a.stop
            @keydown.meta.a.stop
          />
        </div>
        <el-tooltip v-else :content="`${file.name} (${activePageCount} 页)`" placement="bottom">
          <h2 class="file-detail__name" @click="startEdit">
            <span class="file-detail__name-text">{{ file.name }}</span>
            <span class="file-detail__name-pages">({{ activePageCount }} 页)</span>
          </h2>
        </el-tooltip>
      </div>
    </header>

    <main class="file-detail__main">
      <draggable
        v-model="localPages"
        :item-key="(el) => `${el.originalFileId}_${el.originalPageIndex}`"
        class="file-detail__grid"
        ghost-class="page-ghost"
        drag-class="page-drag"
        :disabled="isEditing"
        :handle="isMobile ? '.drag-handle' : undefined"
        filter=".file-detail__edit-input"
        :fallback-tolerance="4"
        :scroll="true"
        :scroll-fn="scrollFn"
        :scroll-sensitivity="scrollSensitivity"
        :scroll-speed="scrollSpeed"
        :force-fallback="isMobile"
        :fallback-on-body="isMobile"
        @start="handleDragStart"
        @end="handleDragEnd"
      >
        <template #item="{ element, index }">
          <div class="file-detail__page" @click="handlePageClick(index)">
            <PageThumbnail
              :page-num="element.originalPageIndex + 1"
              :file-name="file.name"
              :show-preview="false"
              :show-edit="true"
              :editable="false"
              :deleted="element.deleted || false"
              :missing="isPageMissing(element)"
              :missing-names="getPageMissingNames(element)"
              @toggle-delete="handleToggleDelete(index)"
              @edit="handleEditPage(index)"
              @render="(canvas) => handleRenderPage(element, canvas)"
            />
          </div>
        </template>
      </draggable>
    </main>

    <!-- 预览弹窗 -->
    <PdfPreviewDialog
      :visible="previewVisible"
      :page-num="previewPageNum"
      :pdf-bytes="previewPdfBytes"
      :elements="previewPageElements"
      @close="closePreview"
      @edit="$emit('edit-page', previewPageIndex)"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, nextTick, onMounted, onUnmounted } from 'vue';
import { ArrowLeft } from '@element-plus/icons-vue';
import draggable from 'vuedraggable';
import PageThumbnail from '../components/PageThumbnail.vue';
import PdfPreviewDialog from '../components/PdfPreviewDialog.vue';
import { drawPageElementsToCanvas, renderPageToCanvas } from '../services/pdfService';
import { useDragScroll } from '../composables/useDragScroll';

const { scrollFn, scrollSensitivity, scrollSpeed, onDragStart: scrollDragStart, onDragEnd: scrollDragEnd } = useDragScroll();

const props = defineProps({
  file: {
    type: Object,
    default: () => ({ name: '', pages: [] })
  },
  originals: {
    type: Map,
    default: () => new Map()
  },
  loading: {
    type: Boolean,
    default: false
  }
});

const emit = defineEmits(['close', 'update-pages', 'edit-page', 'rename']);

// 本地页面副本，用于拖拽排序
const localPages = ref(props.file ? [...props.file.pages] : []);
const activePageCount = computed(() =>
  localPages.value.filter(page => !page.deleted).length
);

// 编辑状态
const isEditing = ref(false);
const editingName = ref('');
const inputRef = ref(null);

// 预览弹窗状态
const previewVisible = ref(false);
const previewPageNum = ref(1);
const previewPageIndex = ref(0);
const isMobile = ref(window.innerWidth <= 768);
const isDragging = ref(false);
const suppressClick = ref(false);

function updateIsMobile() {
  isMobile.value = window.innerWidth <= 768;
}

onMounted(() => {
  updateIsMobile();
  window.addEventListener('resize', updateIsMobile);
});

onUnmounted(() => {
  window.removeEventListener('resize', updateIsMobile);
});

// 监听 file 变化，更新本地页面
watch(() => props.file, (newFile) => {
  if (newFile && newFile.pages) {
    localPages.value = [...newFile.pages];
  }
}, { deep: true });

const previewPdfBytes = computed(() => {
  if (!props.file || !props.file.pages) return null;
  const pageRef = props.file.pages[previewPageIndex.value];
  if (!pageRef) return null;
  const orig = props.originals.get(pageRef.originalFileId);
  return orig?.bytes || null;
});

const previewPageElements = computed(() =>
  localPages.value[previewPageIndex.value]?.elements || []
);

function isPageMissing(pageRef) {
  const orig = props.originals.get(pageRef.originalFileId);
  return !orig || !orig.bytes;
}

function getPageMissingNames(pageRef) {
  const orig = props.originals.get(pageRef.originalFileId);
  if (!orig || !orig.bytes) {
    return [orig ? orig.name : '未知文件'];
  }
  return [];
}

async function handleRenderPage(pageRef, canvas) {
  if (!canvas) return;
  const orig = props.originals.get(pageRef.originalFileId);
  if (!orig || !orig.bytes) return;
  try {
    await renderPageToCanvas(orig.bytes, pageRef.originalPageIndex + 1, canvas, 0.3);
    await drawPageElementsToCanvas(canvas, pageRef.elements);
  } catch (e) {
    console.error('页面渲染失败:', pageRef.originalPageIndex + 1, e);
  }
}

function handleDragStart() {
  isDragging.value = true;
  suppressClick.value = true;
  scrollDragStart();
}

function handleDragEnd() {
  scrollDragEnd();
  emit('update-pages', [...localPages.value]);
  isDragging.value = false;
  window.setTimeout(() => {
    suppressClick.value = false;
  }, 0);
}

function handleToggleDelete(pageIndex) {
  const page = localPages.value[pageIndex];
  if (page) {
    page.deleted = !page.deleted;
    emit('update-pages', [...localPages.value]);
  }
}

function handleBack() {
  emit('close');
}

function openPreview(pageIndex) {
  const pageRef = localPages.value[pageIndex];
  previewPageIndex.value = pageIndex;
  previewPageNum.value = pageRef.originalPageIndex + 1;
  previewVisible.value = true;
}

function handlePageClick(pageIndex) {
  if (isDragging.value || suppressClick.value) return;
  openPreview(pageIndex);
}

/**
 * 进入独立页面编辑工作台。缺失或已删除页面不允许编辑，避免拿不到原始 PDF 字节。
 * @param {number} pageIndex - 页面在当前文件中的索引。
 * @returns {void}
 */
function handleEditPage(pageIndex) {
  const pageRef = localPages.value[pageIndex];
  if (!pageRef || pageRef.deleted || isPageMissing(pageRef)) return;
  emit('edit-page', pageIndex);
}

function closePreview() {
  previewVisible.value = false;
}


function startEdit() {
  editingName.value = props.file.name;
  isEditing.value = true;
  nextTick(() => {
    inputRef.value?.focus();
    inputRef.value?.select();
  });
}

function cancelEdit() {
  isEditing.value = false;
  editingName.value = '';
}

function handleRename() {
  const newName = editingName.value.trim();
  if (newName && newName !== props.file.name) {
    emit('rename', newName);
  }
  isEditing.value = false;
}
</script>

<style scoped>
.file-detail {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

@media (max-width: 768px) {
  .file-detail {
    padding: 12px;
  }
}

.file-detail__header {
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

@media (max-width: 768px) {
  .file-detail__header {
    padding-left: 12px;
    padding-right: 12px;
    margin-left: -12px;
    margin-right: -12px;
    padding-top: 12px;
    margin-top: -12px;
    margin-bottom: 16px;
  }
}

.file-detail__title {
  display: flex;
  align-items: center;
  gap: 16px;
  width: 100%;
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

.file-detail__page {
  min-width: 0;
}

@media (max-width: 768px) {
  .file-detail__grid {
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 12px;
  }

  .file-detail__page {
    touch-action: pan-y;
  }

  .file-detail__page :deep(.drag-handle) {
    touch-action: none;
  }
}

@media (max-width: 360px) {
  .file-detail__grid {
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  }
}

.page-ghost {
  opacity: 0.5;
  border: 2px dashed #409eff;
}

.file-detail__edit {
  flex: 1;
  min-width: 0;
  max-width: 100%;
}

.file-detail__edit-input {
  width: 100%;
  margin: 0;
  padding: 0;
  border: none;
  outline: none;
  font-size: 18px;
  font-weight: inherit;
  color: #303133;
  background: transparent;
  border-bottom: 2px solid #409eff;
  box-sizing: border-box;
}

.file-detail__name {
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  flex: 1;
  min-width: 0;
}

.file-detail__name:hover {
  color: #409eff;
}

.file-detail__name-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
  text-align: left;
}

.file-detail__name-pages {
  flex-shrink: 0;
  color: #909399;
}
</style>
