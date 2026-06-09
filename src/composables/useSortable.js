/**
 * 拖拽排序组合式函数
 * 职责：提供拖拽排序功能
 */
import { onMounted, onUnmounted, nextTick } from 'vue';
import Sortable from 'sortablejs';

export function useSortable(containerRef, options = {}) {
  let sortableInstance = null;

  const defaultOptions = {
    animation: 200,
    ghostClass: 'sortable-ghost',
    chosenClass: 'sortable-chosen',
    dragClass: 'sortable-drag',
    handle: '.sortable-handle',
    ...options
  };

  function init() {
    nextTick(() => {
      if (containerRef.value && !sortableInstance) {
        sortableInstance = Sortable.create(containerRef.value, defaultOptions);
      }
    });
  }

  function destroy() {
    if (sortableInstance) {
      sortableInstance.destroy();
      sortableInstance = null;
    }
  }

  function reinit() {
    destroy();
    init();
  }

  onMounted(init);
  onUnmounted(destroy);

  return {
    reinit,
    destroy,
    init
  };
}
