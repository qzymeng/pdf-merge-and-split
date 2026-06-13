<!--
  组件名称: AppHeader
  功能摘要: PDF编辑器头部，支持桌面端单行显示和移动端双行显示
  使用场景: PdfEditor.vue
-->
<template>
  <header class="app-header">
    <!-- 桌面端布局: 单行 -->
    <div class="app-header__desktop">
      <div class="app-header__left">
        <h1>PDF 编辑器</h1>
        <el-button-group class="app-header__undo-redo">
          <el-tooltip content="撤销 (Ctrl+Z)" placement="bottom">
            <el-button 
              :disabled="undoDisabled" 
              :icon="RefreshLeft"
              @click="$emit('undo')"
            />
          </el-tooltip>
          <el-tooltip content="重做 (Ctrl+Y)" placement="bottom">
            <el-button 
              :disabled="redoDisabled" 
              :icon="RefreshRight"
              @click="$emit('redo')"
            />
          </el-tooltip>
        </el-button-group>
      </div>

      <div class="app-header__actions">
        <template v-if="selectedCount > 0">
          <el-button @click="$emit('clear-selection')">取消 ({{ selectedCount }})</el-button>
          <el-button @click="$emit('select-all')">全选</el-button>
          <el-button v-if="canMerge" type="warning" @click="$emit('merge')">合并</el-button>
          <el-button type="danger" @click="$emit('remove-permanent')">删除</el-button>
        </template>
        
        <template v-if="missingCount > 0">
          <el-button type="danger" @click="$emit('open-restore')">恢复 ({{ missingCount }})</el-button>
          <el-button @click="$emit('clear-missing')">清除缺失</el-button>
        </template>

        <el-button
          type="primary"
          :disabled="exportDisabled"
          :loading="loading"
          @click="$emit('export-all')"
        >
          导出所有 ({{ exportableCount }})
        </el-button>
      </div>
    </div>

    <!-- 移动端布局: 双行 -->
    <div class="app-header__mobile">
      <div class="app-header__mobile-top">
        <div class="app-header__left">
          <h1>PDF 编辑器</h1>
          <el-button-group size="small">
            <el-button :disabled="undoDisabled" :icon="RefreshLeft" @click="$emit('undo')" />
            <el-button :disabled="redoDisabled" :icon="RefreshRight" @click="$emit('redo')" />
          </el-button-group>
        </div>
        <el-button
          type="primary"
          size="small"
          :disabled="exportDisabled"
          :loading="loading"
          @click="$emit('export-all')"
        >
          导出 ({{ exportableCount }})
        </el-button>
      </div>

      <div v-if="selectedCount > 0 || missingCount > 0" class="app-header__mobile-bottom">
        <div v-if="selectedCount > 0" class="app-header__group">
          <el-button size="small" @click="$emit('clear-selection')">取消({{ selectedCount }})</el-button>
          <el-button size="small" @click="$emit('select-all')">全选</el-button>
          <el-button v-if="canMerge" size="small" type="warning" @click="$emit('merge')">合并</el-button>
          <el-button size="small" type="danger" @click="$emit('remove-permanent')">删除</el-button>
        </div>
        <div v-if="missingCount > 0" class="app-header__group">
          <el-button size="small" type="danger" @click="$emit('open-restore')">恢复({{ missingCount }})</el-button>
          <el-button size="small" @click="$emit('clear-missing')">清除</el-button>
        </div>
      </div>
    </div>
  </header>
</template>

<script setup>
import { RefreshLeft, RefreshRight } from '@element-plus/icons-vue';

defineProps({
  undoDisabled: Boolean,
  redoDisabled: Boolean,
  selectedCount: Number,
  missingCount: Number,
  canMerge: Boolean,
  exportableCount: Number,
  loading: Boolean,
  exportDisabled: Boolean
});

defineEmits([
  'undo', 'redo', 'clear-selection', 'select-all', 
  'merge', 'remove-permanent', 'open-restore', 
  'clear-missing', 'export-all'
]);
</script>

<style scoped>
.app-header {
  margin-bottom: 24px;
  padding-bottom: 16px;
  border-bottom: 1px solid #ebeef5;
  position: sticky;
  top: 0;
  background-color: #fff;
  z-index: 100;
  padding-top: 16px;
  margin-top: -20px;
  padding-left: 20px;
  padding-right: 20px;
  margin-left: -20px;
  margin-right: -20px;
}

.app-header__desktop {
  display: flex;
  justify-content: space-between;
  align-items: center;
  width: 100%;
}

.app-header__mobile {
  display: none;
  flex-direction: column;
  gap: 12px;
}

.app-header__left {
  display: flex;
  align-items: center;
  gap: 16px;
}

.app-header h1 {
  margin: 0;
  font-size: 20px;
  color: #303133;
}

.app-header__actions {
  display: flex;
  gap: 8px;
  align-items: center;
}

.app-header__mobile-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.app-header__mobile-bottom {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.app-header__group {
  display: flex;
  gap: 4px;
  flex-wrap: wrap;
}

@media (max-width: 992px) {
  .app-header__desktop {
    display: none;
  }
  .app-header__mobile {
    display: flex;
  }
  .app-header {
    padding-left: 12px;
    padding-right: 12px;
    margin-left: -12px;
    margin-right: -12px;
    padding-top: 12px;
    margin-top: -12px;
  }
}
</style>
