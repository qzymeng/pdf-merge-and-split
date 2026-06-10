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
            @focus="disableDrag"
            @keydown.ctrl.a.stop
            @keydown.meta.a.stop
          />
        </div>
        <el-tooltip v-else :content="`${file.name} (${file.numPages} 页)`" placement="bottom">
          <h2 class="file-detail__name" @click="startEdit">
            <span class="file-detail__name-text">{{ file.name }}</span>
            <span class="file-detail__name-pages">({{ file.numPages }} 页)</span>
          </h2>
        </el-tooltip>
      </div>
    </header>

    <main class="file-detail__main">
      <draggable
        v-model="localPages"
        item-key="originalIndex"
        class="file-detail__grid"
        ghost-class="page-ghost"
        :disabled="isInputFocused"
        filter=".file-detail__edit-input"
        @end="handleDragEnd"
      >
        <template #item="{ element }">
          <div @click="openPreview(element.originalIndex + 1)">
            <PageThumbnail
              :page-num="element.originalIndex + 1"
              :file-name="file.name"
              :deleted="element.isDeleted"
              :show-preview="false"
              :editable="false"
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

const emit = defineEmits(['close', 'update-pages', 'rename']);

// 本地页面副本，用于拖拽排序
const localPages = ref(props.file ? [...props.file.pages] : []);

// 编辑状态
const isEditing = ref(false);
const editingName = ref('');
const inputRef = ref(null);
const isInputFocused = ref(false);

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

/**
 * 开始编辑文件名
 */
function startEdit() {
  editingName.value = props.file.name;
  isEditing.value = true;
  nextTick(() => {
    inputRef.value?.focus();
    inputRef.value?.select();
  });
}

/**
 * 取消编辑
 */
function cancelEdit() {
  isEditing.value = false;
  editingName.value = '';
  isInputFocused.value = false;
}

/**
 * 确认重命名
 */
function handleRename() {
  const newName = editingName.value.trim();
  if (newName && newName !== props.file.name) {
    emit('rename', newName);
  }
  isEditing.value = false;
  isInputFocused.value = false;
}

/**
 * 禁用拖拽（输入框获得焦点时）
 */
function disableDrag() {
  isInputFocused.value = true;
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
  flex: 1;
  min-width: 0;
  text-align: right;
}

.file-detail__name-pages {
  flex-shrink: 0;
  color: #909399;
}
</style>
