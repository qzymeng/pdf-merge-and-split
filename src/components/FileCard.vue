<!--
  组件名称: FileCard
  功能摘要: PDF文件卡片，堆叠显示多个页面预览
  使用场景: 文件列表中的单个文件展示
-->
<template>
  <div class="file-card">
    <!-- 堆叠效果 -->
    <div class="file-card__stack">
      <div class="file-card__page file-card__page--back"></div>
      <div class="file-card__page file-card__page--middle"></div>
      <div class="file-card__page file-card__page--front">
        <canvas ref="canvasRef"></canvas>
      </div>
    </div>

    <div class="file-card__info">
      <p class="file-card__name" :title="name">{{ name }}</p>
      <p class="file-card__meta">{{ numPages }} 页</p>
    </div>

    <!-- 操作按钮 -->
    <div class="file-card__actions">
      <el-button
        type="danger"
        :icon="Delete"
        circle
        size="small"
        @click.stop="$emit('remove')"
      />
      <el-button
        type="primary"
        :icon="Expand"
        circle
        size="small"
        @click.stop="$emit('expand')"
      />
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, nextTick } from 'vue';
import { Delete, Expand } from '@element-plus/icons-vue';

const props = defineProps({
  name: {
    type: String,
    required: true
  },
  numPages: {
    type: Number,
    required: true
  }
});

const emit = defineEmits(['remove', 'expand', 'render']);

const canvasRef = ref(null);

onMounted(async () => {
  await nextTick();
  if (canvasRef.value) {
    emit('render', canvasRef.value);
  }
});
</script>

<style scoped>
.file-card {
  position: relative;
  cursor: pointer;
  padding: 16px;
  transition: transform 0.2s;
}

.file-card:hover {
  transform: translateY(-4px);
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
  font-size: 14px;
  color: #303133;
  margin: 0 0 4px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.file-card__meta {
  font-size: 12px;
  color: #909399;
  margin: 0;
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
}

.file-card:hover .file-card__actions {
  opacity: 1;
}
</style>
