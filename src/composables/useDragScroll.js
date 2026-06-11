import { ref, onMounted, onUnmounted } from 'vue';

const MAX_SPEED = 50; // 靠近边缘时的最大滚动速度
const MIN_SPEED = 5;  // 刚进入滚动区域时的最小速度
const FALLBACK_SCROLL_SPEED = 20;

/**
 * 拖拽滚动方案：
 * 1. Sortable.js 的 scrollFn — 基于 pointermove 驱动
 * 2. window wheel 监听 — 拖拽时支持滚轮滚动
 */
export function useDragScroll() {
  let dragging = false;
  const scrollSensitivity = ref(150);

  function updateSensitivity() {
    // 增加开始滚动的距离（25% 的页面高度），最小 120px
    scrollSensitivity.value = Math.max(120, Math.round(window.innerHeight * 0.25));
  }

  function onWheel(e) {
    if (!dragging) return;
    e.preventDefault();
    window.scrollBy(0, e.deltaY);
  }

  /**
   * Sortable.js scrollFn 回调。
   */
  function scrollFn(offsetX, offsetY, originalEvent) {
    if (!originalEvent) {
      window.scrollBy(offsetX * FALLBACK_SCROLL_SPEED, offsetY * FALLBACK_SCROLL_SPEED);
      return;
    }

    const { clientY } = originalEvent;
    const sensitivity = scrollSensitivity.value;
    const innerHeight = window.innerHeight;
    
    let speedY = 0;
    
    if (clientY < sensitivity) {
      // 靠近顶部：比例从 0(刚进入敏感区) 到 1(触顶)
      const ratio = Math.max(0, 1 - (clientY / sensitivity));
      speedY = -(MIN_SPEED + ratio * (MAX_SPEED - MIN_SPEED));
    } else if (innerHeight - clientY < sensitivity) {
      // 靠近底部：比例从 0(刚进入敏感区) 到 1(触底)
      const dist = innerHeight - clientY;
      const ratio = Math.max(0, 1 - (dist / sensitivity));
      speedY = MIN_SPEED + ratio * (MAX_SPEED - MIN_SPEED);
    } else if (offsetY) {
      // 如果没有进入我们计算的区域，但 Sortable 计算出了 offset（作为后备）
      speedY = Math.sign(offsetY) * FALLBACK_SCROLL_SPEED;
    }

    if (speedY !== 0) {
      window.scrollBy(0, speedY);
    }
  }

  function onDragStart() {
    dragging = true;
    document.body.classList.add('is-dragging');
    updateSensitivity();
  }

  function onDragEnd() {
    dragging = false;
    document.body.classList.remove('is-dragging');
  }

  onMounted(() => {
    updateSensitivity();
    window.addEventListener('resize', updateSensitivity);
    window.addEventListener('wheel', onWheel, { passive: false });
  });

  onUnmounted(() => {
    window.removeEventListener('resize', updateSensitivity);
    window.removeEventListener('wheel', onWheel);
  });

  return {
    scrollFn,
    onDragStart,
    onDragEnd,
    scrollSensitivity,
    scrollSpeed: FALLBACK_SCROLL_SPEED,
  };
}
