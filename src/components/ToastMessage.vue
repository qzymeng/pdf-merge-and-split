<!--
  组件名称: ToastMessage
  功能摘要: 轻量级消息提示，点击空白处或自动关闭
  使用场景: 操作反馈提示，如重复文件检测
-->
<template>
  <Teleport to="body">
    <Transition name="toast-fade">
      <div v-if="visible" class="toast-overlay" @click="close">
        <div class="toast-message" @click.stop>
          <div class="toast-message__icon">
            <el-icon :size="20"><InfoFilled /></el-icon>
          </div>
          <span class="toast-message__text">{{ message }}</span>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { ref, watch, onUnmounted } from 'vue';
import { InfoFilled } from '@element-plus/icons-vue';

const props = defineProps({
  message: { type: String, default: '' },
  duration: { type: Number, default: 3000 }
});

const visible = ref(false);
let timer = null;

function show() {
  visible.value = true;
  clearTimeout(timer);
  if (props.duration > 0) {
    timer = setTimeout(close, props.duration);
  }
}

function close() {
  visible.value = false;
  clearTimeout(timer);
}

watch(() => props.message, (newMsg) => {
  if (newMsg) show();
});

onUnmounted(() => {
  clearTimeout(timer);
});

defineExpose({ show, close });
</script>

<style scoped>
.toast-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  display: flex;
  justify-content: center;
  align-items: flex-start;
  padding-top: 80px;
  z-index: 9999;
  cursor: pointer;
}

.toast-message {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 14px 24px;
  background: #fff;
  border-radius: 8px;
  box-shadow: 0 6px 24px rgba(0, 0, 0, 0.12), 0 2px 8px rgba(0, 0, 0, 0.06);
  cursor: default;
  max-width: 420px;
}

.toast-message__icon {
  color: #409eff;
  flex-shrink: 0;
  display: flex;
  align-items: center;
}

.toast-message__text {
  font-size: 14px;
  color: #303133;
  line-height: 1.5;
}

.toast-fade-enter-active {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
}

.toast-fade-leave-active {
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
}

.toast-fade-enter-from {
  opacity: 0;
  transform: translateY(-20px);
}

.toast-fade-leave-to {
  opacity: 0;
  transform: translateY(-10px);
}
</style>
