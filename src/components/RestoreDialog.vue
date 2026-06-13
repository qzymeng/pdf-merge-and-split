<!--
  组件名称: RestoreDialog
  功能摘要: 恢复缺失文件的弹窗，显示缺失的原始文件列表，支持上传和拖拽恢复
  使用场景: 有缺失文件时，点击"恢复文件"按钮打开
-->
<template>
  <el-dialog
    :model-value="visible"
    title="恢复缺失文件"
    :width="dialogWidth"
    :close-on-click-modal="false"
    class="restore-dialog-root"
    @close="$emit('close')"
  >
    <div class="restore-dialog">
      <!-- 缺失的原始文件列表（去重） -->
      <div class="restore-dialog__list">
        <div
          v-for="name in uniqueMissingNames"
          :key="name"
          class="restore-dialog__item"
        >
          <div class="restore-dialog__item-info">
            <span class="restore-dialog__item-name">{{ name }}</span>
          </div>
          <el-tag type="danger" size="small">缺失</el-tag>
        </div>
      </div>

      <!-- 上传区域 -->
      <div
        class="restore-dialog__upload"
        :class="{ 'is-dragover': isDragover }"
        @dragenter="handleDragEnter"
        @dragover="handleDragOver"
        @dragleave="handleDragLeave"
        @drop="handleDrop"
      >
        <el-icon :size="32"><UploadFilled /></el-icon>
        <p>将文件拖拽到此处，或</p>
        <el-button type="primary" @click="triggerInput">选择文件</el-button>
        <input
          ref="inputRef"
          type="file"
          accept="application/pdf"
          multiple
          style="display: none"
          @change="handleChange"
        />
      </div>
    </div>

    <template #footer>
      <el-button @click="$emit('close')">关闭</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, ref, onMounted, onUnmounted } from 'vue';
import { UploadFilled } from '@element-plus/icons-vue';

const props = defineProps({
  visible: {
    type: Boolean,
    default: false
  },
  missingEntries: {
    type: Array,
    default: () => []
  }
});

const emit = defineEmits(['close', 'restore']);

const inputRef = ref(null);
const isDragover = ref(false);
const isMobile = ref(false);

const updateIsMobile = () => {
  isMobile.value = window.innerWidth <= 768;
};

onMounted(() => {
  updateIsMobile();
  window.addEventListener('resize', updateIsMobile);
});

onUnmounted(() => {
  window.removeEventListener('resize', updateIsMobile);
});

const dialogWidth = computed(() => isMobile.value ? '90%' : '500px');

// 从所有缺失条目中提取去重的原始文件名
const uniqueMissingNames = computed(() => {
  const names = new Set();
  for (const entry of props.missingEntries) {
    for (const name of entry.missingNames) {
      names.add(name);
    }
  }
  return [...names];
});

function triggerInput() {
  inputRef.value?.click();
}

function handleChange(e) {
  emit('restore', e.target.files);
  e.target.value = '';
}

function handleDragEnter(e) {
  if (e.dataTransfer.types.includes('Files')) {
    isDragover.value = true;
  }
}

function handleDragOver(e) {
  if (e.dataTransfer.types.includes('Files')) {
    e.preventDefault();
  }
}

function handleDragLeave(e) {
  if (e.relatedTarget === null || !e.currentTarget.contains(e.relatedTarget)) {
    isDragover.value = false;
  }
}

function handleDrop(e) {
  isDragover.value = false;
  e.preventDefault();
  e.stopPropagation();
  emit('restore', e.dataTransfer.files);
}
</script>

<style scoped>
.restore-dialog__list {
  max-height: 300px;
  overflow-y: auto;
  margin-bottom: 16px;
}

.restore-dialog__item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid #ebeef5;
  border-radius: 4px;
  margin-bottom: 8px;
}

.restore-dialog__item-info {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  flex: 1;
  margin-right: 12px;
}

.restore-dialog__item-name {
  font-size: 14px;
  color: #303133;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.restore-dialog__upload {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  border: 2px dashed #dcdfe6;
  border-radius: 8px;
  transition: border-color 0.3s, background-color 0.3s;
  color: #909399;
}

.restore-dialog__upload.is-dragover {
  border-color: #409eff;
  background-color: rgba(64, 158, 255, 0.05);
}

.restore-dialog__upload p {
  margin: 8px 0;
  font-size: 14px;
}
</style>
