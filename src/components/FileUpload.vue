<!--
  组件名称: FileUpload
  功能摘要: PDF文件上传区域，支持拖拽和点击上传
  使用场景: PDF编辑器的文件输入入口
-->
<template>
  <div
    class="file-upload"
    :class="{ 'is-dragover': isDragover }"
    @dragover.prevent="isDragover = true"
    @dragleave="isDragover = false"
    @drop.prevent="handleDrop"
    @click="triggerInput"
  >
    <input
      ref="inputRef"
      type="file"
      accept="application/pdf"
      class="file-upload__input"
      @change="handleChange"
    />

    <div class="file-upload__content">
      <el-icon class="file-upload__icon" :size="48">
        <UploadFilled />
      </el-icon>
      <p class="file-upload__text">
        将PDF文件拖到此处，或<em>点击上传</em>
      </p>
      <p class="file-upload__tip">仅支持 .pdf 格式文件</p>
    </div>
  </div>
</template>

<script setup>
import { ref } from 'vue';
import { UploadFilled } from '@element-plus/icons-vue';

const emit = defineEmits(['file-selected']);

const inputRef = ref(null);
const isDragover = ref(false);

function triggerInput() {
  inputRef.value?.click();
}

function handleChange(e) {
  const file = e.target.files[0];
  if (file) {
    emit('file-selected', file);
  }
  // 重置input，允许重复选择同一文件
  e.target.value = '';
}

function handleDrop(e) {
  isDragover.value = false;
  const file = e.dataTransfer.files[0];
  if (file && file.type === 'application/pdf') {
    emit('file-selected', file);
  }
}
</script>

<style scoped>
.file-upload {
  border: 2px dashed #dcdfe6;
  border-radius: 8px;
  padding: 40px;
  text-align: center;
  cursor: pointer;
  transition: border-color 0.3s, background-color 0.3s;
}

.file-upload:hover,
.file-upload.is-dragover {
  border-color: #409eff;
  background-color: #ecf5ff;
}

.file-upload__input {
  display: none;
}

.file-upload__icon {
  color: #c0c4cc;
  margin-bottom: 12px;
}

.file-upload__text {
  color: #606266;
  font-size: 14px;
  margin: 0 0 8px;
}

.file-upload__text em {
  color: #409eff;
  font-style: normal;
}

.file-upload__tip {
  color: #909399;
  font-size: 12px;
  margin: 0;
}
</style>
