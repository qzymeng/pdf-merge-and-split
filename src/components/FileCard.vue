<!--
  组件名称: FileCard
  功能摘要: PDF文件卡片，堆叠显示多个页面预览
  使用场景: 文件列表中的单个文件展示
-->
<template>
  <div
    class="file-card"
    :class="{ 'is-selected': selected, 'is-missing': missing, 'is-deleted': deleted }"
    @click="$emit('select', $event)"
  >
    <div class="file-card__stack">
      <div class="file-card__page file-card__page--back"></div>
      <div class="file-card__page file-card__page--middle"></div>
      <div class="file-card__page file-card__page--front">
        <canvas ref="canvasRef"></canvas>
        <div v-if="missing" class="file-card__overlay">
          <span>缺失: {{ missingNames.join(', ') }}</span>
        </div>
        <div v-else-if="deleted" class="file-card__overlay">
          <span>已删除</span>
        </div>
      </div>
    </div>

    <div class="file-card__info">
      <div v-if="isEditing" class="file-card__edit">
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
      <el-tooltip v-else :content="`${name} (${numPages}页)`" placement="bottom">
        <p class="file-card__name" @click.stop="startEdit">
          <span class="file-card__name-text">{{ name }}</span>
          <span class="file-card__name-pages">{{ numPages }}</span>
        </p>
      </el-tooltip>
    </div>

    <div class="file-card__actions">
      <el-tooltip content="展开为单页文件" placement="left">
        <el-button type="success" :icon="Expand" circle size="small" :disabled="missing || deleted" @click.stop="$emit('expand')" />
      </el-tooltip>
      <el-tooltip content="查看详情" placement="left">
        <el-button type="primary" :icon="View" circle size="small" :disabled="missing || deleted" @click.stop="$emit('view')" />
      </el-tooltip>
      <el-tooltip content="复制文件" placement="left">
        <el-button :icon="CopyDocument" circle size="small" @click.stop="$emit('copy')" />
      </el-tooltip>
      <el-tooltip :content="deleted ? '取消删除' : '标记删除'" placement="left">
        <el-button :type="deleted ? 'success' : 'warning'" :icon="Delete" circle size="small" @click.stop="$emit('delete')" />
      </el-tooltip>
    </div>

    <!-- 拖拽手柄: 仅在移动端显式使用，桌面端也可作为视觉提示 -->
    <div class="file-card__handle drag-handle">
      <el-icon><Rank /></el-icon>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, nextTick } from 'vue';
import { Delete, View, Expand, CopyDocument, Rank } from '@element-plus/icons-vue';

const props = defineProps({
  name: { type: String, required: true },
  numPages: { type: Number, required: true },
  selected: { type: Boolean, default: false },
  missing: { type: Boolean, default: false },
  missingNames: { type: Array, default: () => [] },
  deleted: { type: Boolean, default: false },
  firstPageKey: { type: String, default: '' }
});

const emit = defineEmits(['select', 'expand', 'view', 'delete', 'copy', 'render', 'rename', 'editing-change']);

const canvasRef = ref(null);
const hasRendered = ref(false);
const isEditing = ref(false);
const editingName = ref('');
const inputRef = ref(null);

watch(() => props.missing, () => { hasRendered.value = false; nextTick(renderCover); });
watch(() => props.deleted, () => { hasRendered.value = false; nextTick(renderCover); });
watch(() => props.firstPageKey, () => { hasRendered.value = false; nextTick(renderCover); });

onMounted(async () => { await nextTick(); renderCover(); });

function renderCover() {
  if (canvasRef.value && !hasRendered.value && !props.missing && !props.deleted) {
    hasRendered.value = true;
    emit('render', canvasRef.value);
  }
}

function refreshCover() {
  hasRendered.value = false;
  nextTick(renderCover);
}

function startEdit() {
  editingName.value = props.name;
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
  if (newName && newName !== props.name) emit('rename', newName);
  isEditing.value = false;
  emit('editing-change', false);
}

defineExpose({ refreshCover });
</script>

<style scoped>
.file-card {
  position: relative;
  cursor: pointer;
  padding: 16px;
  transition: transform 0.2s, box-shadow 0.2s;
  border: 2px solid transparent;
  border-radius: 8px;
}

.file-card:hover {
  transform: translateY(-4px);
}

.file-card.is-selected {
  border-color: #409eff;
  background-color: #ecf5ff;
}

.file-card.is-missing {
  opacity: 0.6;
  border-color: #f56c6c;
}

.file-card.is-deleted {
  opacity: 0.5;
  border-color: #909399;
  border-style: dashed;
}

.file-card__overlay {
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

.file-card__stack {
  position: relative;
  width: 100%;
  padding-top: 130%;
}

.file-card__page {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: #fff;
  border: 1px solid #dcdfe6;
  border-radius: 4px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.file-card__page--back {
  transform: rotate(-3deg) translateY(-6px);
  background: #f5f7fa;
}

.file-card__page--middle {
  transform: rotate(-1.5deg) translateY(-3px);
  background: #fafafa;
}

.file-card__page--front {
  display: flex;
  justify-content: center;
  align-items: center;
  overflow: hidden;
}

.file-card__page--front canvas {
  max-width: 100%;
  max-height: 100%;
}

.file-card__info {
  margin-top: 12px;
  text-align: center;
}

.file-card__name {
  font-size: 13px;
  color: #303133;
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
}

.file-card__name-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  min-width: 0;
  text-align: right;
}

.file-card__name-pages {
  flex-shrink: 0;
  color: #909399;
}

.file-card__name-pages::before {
  content: "(";
}

.file-card__name-pages::after {
  content: ")";
}

.file-card__actions {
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

.file-card:hover .file-card__actions {
  opacity: 1;
}

.file-card__edit {
  margin-top: 12px;
  text-align: center;
}

.file-card__edit .el-input {
  width: 100%;
}

.file-card__handle {
  position: absolute;
  bottom: 8px;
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

/* 移除这部分，保持桌面端悬停不显示 */
/* .file-card:hover .file-card__handle {
  opacity: 1;
} */

@media (max-width: 768px) {
  .file-card {
    padding: 12px;
  }
  .file-card__actions {
    opacity: 1;
    top: 4px;
    right: 4px;
  }
  .file-card__actions .el-button {
    padding: 6px;
  }
  .file-card__handle {
    opacity: 1;
    pointer-events: auto; /* 移动端恢复可交互 */
    bottom: 4px;
    left: 4px;
  }
}
</style>
