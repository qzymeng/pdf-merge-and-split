<!--
  组件名称: PageThumbnail
  功能摘要: 单个PDF页面的缩略图展示，支持删除/恢复、复制和点击预览
  使用场景: PDF编辑器的页面网格列表
-->
<template>
  <div
    class="page-thumbnail"
    :class="{ 'is-deleted': deleted, 'is-selected': selected, 'is-missing': missing }"
  >
    <div class="page-thumbnail__canvas-wrapper">
      <canvas ref="canvasRef"></canvas>
      <div v-if="missing" class="page-thumbnail__overlay">
        <span>缺失: {{ missingNames.join(', ') }}</span>
      </div>
      <div v-else-if="deleted" class="page-thumbnail__overlay">
        <span>已删除</span>
      </div>
    </div>

    <!--
      右上角按钮竖列：单文件模式下依次为 编辑、预览、复制、删除。
      各按钮独立显隐——编辑/预览需页面未缺失且未删除，复制/删除随 showActions。
    -->
    <div class="page-thumbnail__tool-stack">
      <el-tooltip v-if="showEdit && !missing && !deleted" content="编辑页面" placement="left">
        <el-button type="success" :icon="Edit" circle size="small" @click.stop="$emit('edit')" />
      </el-tooltip>
      <el-tooltip v-if="showPreview && !missing && !deleted" content="预览页面" placement="left">
        <el-button type="primary" :icon="ZoomIn" circle size="small" @click.stop="$emit('preview')" />
      </el-tooltip>
      <el-tooltip v-if="showActions" content="复制" placement="left">
        <el-button :icon="CopyDocument" circle size="small" @click.stop="$emit('copy')" />
      </el-tooltip>
      <el-tooltip v-if="showActions" :content="deleted ? '取消删除' : '标记删除'" placement="left">
        <el-button :type="deleted ? 'success' : 'warning'" :icon="Delete" circle size="small" @click.stop="$emit('toggle-delete')" />
      </el-tooltip>
    </div>

    <!-- 拖拽手柄: 仅在移动端显式使用，桌面端也可作为视觉提示 -->
    <div class="page-thumbnail__handle drag-handle">
      <el-icon><Rank /></el-icon>
    </div>

    <div class="page-thumbnail__footer">
      <div v-if="isEditing && editable" class="page-thumbnail__edit">
        <el-input
          ref="inputRef"
          v-model="editingName"
          size="small"
          @blur="handleRename"
          @keyup.enter="handleRename"
          @keyup.escape="cancelEdit"
          @click.stop
        />
      </div>
      <el-tooltip v-else :content="fileName ? `${fileName} 第${pageNum}页` : `第 ${pageNum} 页`" placement="bottom">
        <span class="page-thumbnail__label" :class="{ 'page-thumbnail__label--editable': editable }" @click.stop="editable && startEdit()">
          <template v-if="fileName">
            <span class="page-thumbnail__name">{{ fileName }}</span>
            <span class="page-thumbnail__page">{{ pageNum }}</span>
          </template>
          <template v-else>第 {{ pageNum }} 页</template>
        </span>
      </el-tooltip>
      <div v-if="!showActions" class="page-thumbnail__btns">
        <el-tooltip :content="deleted ? '取消删除' : '标记删除'" placement="bottom">
          <el-button
            :type="deleted ? 'success' : 'danger'"
            size="small"
            link
            :disabled="missing"
            @click.stop="$emit('toggle-delete')"
          >
            {{ deleted ? '恢复' : '删除' }}
          </el-button>
        </el-tooltip>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick } from 'vue';
import { ZoomIn, Edit, Delete, CopyDocument, Rank } from '@element-plus/icons-vue';

const props = defineProps({
  pageNum: { type: Number, required: true },
  fileName: { type: String, default: '' },
  deleted: { type: Boolean, default: false },
  selected: { type: Boolean, default: false },
  missing: { type: Boolean, default: false },
  missingNames: { type: Array, default: () => [] },
  showPreview: { type: Boolean, default: true },
  showEdit: { type: Boolean, default: false },
  showActions: { type: Boolean, default: false },
  editable: { type: Boolean, default: true }
});

const emit = defineEmits(['toggle-delete', 'copy', 'render', 'preview', 'edit', 'rename', 'editing-change']);

const canvasRef = ref(null);
const isEditing = ref(false);
const editingName = ref('');
const inputRef = ref(null);

onMounted(async () => {
  await nextTick();
  if (canvasRef.value && !props.missing && !props.deleted) {
    emit('render', canvasRef.value);
  }
});

function startEdit() {
  if (!props.fileName) return;
  editingName.value = props.fileName;
  isEditing.value = true;
  emit('editing-change', true);
  nextTick(() => { inputRef.value?.focus(); inputRef.value?.select(); });
}

function cancelEdit() {
  isEditing.value = false;
  editingName.value = '';
  emit('editing-change', false);
}

function handleRename() {
  const newName = editingName.value.trim();
  if (newName && newName !== props.fileName) emit('rename', newName);
  isEditing.value = false;
  emit('editing-change', false);
}
</script>

<style scoped>
.page-thumbnail {
  position: relative;
  cursor: pointer;
  padding: 16px;
  transition: transform 0.2s, box-shadow 0.2s;
  border: 2px solid transparent;
  border-radius: 8px;
}

.page-thumbnail:hover {
  transform: translateY(-4px);
}

.page-thumbnail.is-deleted {
  opacity: 0.5;
  border-color: #909399;
  border-style: dashed;
}

.page-thumbnail.is-selected {
  border-color: #409eff;
  background-color: #ecf5ff;
}

.page-thumbnail.is-missing {
  opacity: 0.6;
  border-color: #f56c6c;
}

.page-thumbnail__canvas-wrapper {
  position: relative;
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 200px;
  padding: 8px;
  background: #fff;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  overflow: hidden;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.page-thumbnail__canvas-wrapper canvas {
  max-width: 100%;
  height: auto;
}

.page-thumbnail__overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  justify-content: center;
  align-items: center;
  background: rgba(0, 0, 0, 0.5);
  color: #fff;
  font-size: 12px;
  border-radius: 4px;
  padding: 8px;
  text-align: center;
  word-break: break-all;
}

/*
  右上角按钮竖列：tools（编辑/预览）与 actions（复制/删除）在同一竖列内自上而下堆叠，
  最终顺序为 编辑、预览、复制、删除。悬停时整列淡入。
*/
.page-thumbnail__tool-stack {
  position: absolute;
  top: 8px;
  right: 8px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  opacity: 0;
  transition: opacity 0.2s;
  z-index: 5;
}

.page-thumbnail:hover .page-thumbnail__tool-stack {
  opacity: 1;
}

.page-thumbnail__footer {
  margin-top: 12px;
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.page-thumbnail__label {
  font-size: 13px;
  color: #303133;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
  margin-right: 8px;
}

.page-thumbnail__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
  text-align: right;
}

.page-thumbnail__page {
  flex-shrink: 0;
  color: #303133;
}

.page-thumbnail__page::before {
  content: "_";
}

.page-thumbnail__btns {
  display: flex;
  gap: 4px;
  align-items: center;
}

.page-thumbnail__edit {
  flex: 1;
  margin-right: 8px;
}

.page-thumbnail__edit .el-input {
  width: 100%;
}

.page-thumbnail__handle {
  position: absolute;
  bottom: 48px;
  left: 8px;
  width: 28px;
  height: 28px;
  display: flex;
  justify-content: center;
  align-items: center;
  background: #409eff;
  border: none;
  border-radius: 50%;
  color: #fff;
  cursor: move;
  z-index: 5;
  opacity: 0;
  pointer-events: none; /* 桌面端不仅隐藏，还防止遮挡事件 */
  transition: opacity 0.2s, background-color 0.2s;
  box-shadow: 0 2px 8px rgba(64, 158, 255, 0.4);
}

/* 移除桌面端悬停显示 */
/* .page-thumbnail:hover .page-thumbnail__handle {
  opacity: 1;
} */

.page-thumbnail__label--editable {
  cursor: pointer;
}

.page-thumbnail__label--editable:hover {
  color: #409eff;
}

@media (max-width: 768px) {
  .page-thumbnail {
    padding: 12px;
  }
  /* 移动端按钮竖列常驻显示，无悬停机制 */
  .page-thumbnail__tool-stack {
    opacity: 1;
    top: 4px;
    right: 4px;
  }
  .page-thumbnail__tool-stack .el-button {
    padding: 6px;
  }
  .page-thumbnail__canvas-wrapper {
    min-height: 140px;
  }
  .page-thumbnail__handle {
    opacity: 1;
    pointer-events: auto; /* 移动端恢复可交互 */
    bottom: 44px;
    left: 4px;
  }
}
</style>
