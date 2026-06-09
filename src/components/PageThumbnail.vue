<!--
  组件名称: PageThumbnail
  功能摘要: 单个PDF页面的缩略图展示，支持删除/恢复和点击预览
  使用场景: PDF编辑器的页面网格列表
-->
<template>
  <div
    class="page-thumbnail"
    :class="{ 'is-deleted': deleted }"
    @click="$emit('preview')"
  >
    <div class="page-thumbnail__canvas-wrapper">
      <canvas ref="canvasRef"></canvas>
    </div>

    <div class="page-thumbnail__footer">
      <span class="page-thumbnail__label">
        <template v-if="fileName">{{ fileName }}_{{ pageNum }}</template>
        <template v-else>第 {{ pageNum }} 页</template>
      </span>
      <el-button
        :type="deleted ? 'success' : 'danger'"
        size="small"
        link
        @click.stop="$emit('toggle-delete')"
      >
        {{ deleted ? '恢复' : '删除' }}
      </el-button>
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick } from 'vue';

const props = defineProps({
  pageNum: {
    type: Number,
    required: true
  },
  fileName: {
    type: String,
    default: ''
  },
  deleted: {
    type: Boolean,
    default: false
  }
});

const emit = defineEmits(['toggle-delete', 'render', 'preview']);

const canvasRef = ref(null);

onMounted(async () => {
  await nextTick();
  if (canvasRef.value) {
    emit('render', canvasRef.value);
  }
});
</script>

<style scoped>
.page-thumbnail {
  border: 1px solid #ebeef5;
  border-radius: 4px;
  overflow: hidden;
  transition: opacity 0.3s, border-color 0.3s;
  background: #fff;
  cursor: pointer;
}

.page-thumbnail:hover {
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.1);
  border-color: #409eff;
}

.page-thumbnail.is-deleted {
  opacity: 0.4;
  border-color: #f56c6c;
}

.page-thumbnail__canvas-wrapper {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 120px;
  padding: 8px;
  background: #fafafa;
}

.page-thumbnail__canvas-wrapper canvas {
  max-width: 100%;
  height: auto;
}

.page-thumbnail__footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 8px 12px;
  border-top: 1px solid #ebeef5;
}

.page-thumbnail__label {
  font-size: 12px;
  color: #909399;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  flex: 1;
  margin-right: 8px;
}
</style>
