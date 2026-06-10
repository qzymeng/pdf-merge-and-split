import { onUnmounted } from 'vue';

const SCROLL_SPEED = 20;

/**
 * 拖拽滚动方案：
 * 1. Sortable.js 的 scrollFn — 基于 pointermove 驱动，pointer capture 期间正常工作
 * 2. window wheel 监听 — 作为后备，某些浏览器可能仍然触发 wheel 事件
 */
export function useDragScroll() {
  let dragging = false;

  function onWheel(e) {
    if (!dragging) return;
    e.preventDefault();
    window.scrollBy(0, e.deltaY);
  }

  window.addEventListener('wheel', onWheel, { passive: false });

  /**
   * Sortable.js scrollFn 回调。
   * Sortable.js 内部通过 pointermove 判断是否需要滚动，
   * 然后调用此函数执行实际滚动。不受 pointer capture 限制。
   * @param {number} offsetX - 水平滚动偏移
   * @param {number} offsetY - 垂直滚动偏移
   * @param {Event} originalEvent - 触发滚动的原始事件
   */
  function scrollFn(offsetX, offsetY, originalEvent) {
    window.scrollBy(offsetX * SCROLL_SPEED, offsetY * SCROLL_SPEED);
  }

  function onDragStart() {
    dragging = true;
  }

  function onDragEnd() {
    dragging = false;
  }

  onUnmounted(() => {
    window.removeEventListener('wheel', onWheel);
  });

  return {
    scrollFn,
    onDragStart,
    onDragEnd,
    scrollSensitivity: 80,
    scrollSpeed: SCROLL_SPEED,
  };
}
