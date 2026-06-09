/**
 * PDF处理组合式函数
 * 职责：连接pdfService和Vue组件，管理PDF状态
 */
import { ref, computed } from 'vue';
import {
  loadPdfFile,
  getPdfInfo,
  renderPageToCanvas,
  createNewPdf,
  downloadPdf,
  clearPdfCache
} from '../services/pdfService';

export function usePdf() {
  const pdfBytes = ref(null);
  const pages = ref([]);
  const loading = ref(false);
  const error = ref(null);

  // 计算属性：保留的页面索引
  const keptIndices = computed(() =>
    pages.value
      .filter(p => !p.isDeleted)
      .map(p => p.pageIndex)
  );

  // 计算属性：是否可以导出
  const canExport = computed(() =>
    pdfBytes.value && keptIndices.value.length > 0
  );

  /**
   * 加载PDF文件
   * @param {File} file - PDF文件对象
   */
  async function loadPdf(file) {
    loading.value = true;
    error.value = null;

    try {
      pdfBytes.value = await loadPdfFile(file);
      const info = await getPdfInfo(pdfBytes.value);

      // 初始化页面状态
      pages.value = Array.from({ length: info.numPages }, (_, i) => ({
        pageIndex: i,
        pageNum: i + 1,
        isDeleted: false
      }));
    } catch (e) {
      error.value = 'PDF加载失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 渲染页面到Canvas
   * @param {number} pageNum - 页码（从1开始）
   * @param {HTMLCanvasElement} canvas - Canvas元素
   * @param {number} scale - 缩放比例
   */
  async function renderPage(pageNum, canvas, scale = 0.3) {
    if (!pdfBytes.value || !canvas) return;
    try {
      await renderPageToCanvas(pdfBytes.value, pageNum, canvas, scale);
    } catch (e) {
      console.error('页面渲染失败:', pageNum, e);
    }
  }

  /**
   * 切换页面删除状态
   * @param {number} index - 页面在数组中的索引
   */
  function toggleDelete(index) {
    if (pages.value[index]) {
      pages.value[index].isDeleted = !pages.value[index].isDeleted;
    }
  }

  /**
   * 导出编辑后的PDF
   * @param {string} filename - 输出文件名
   */
  async function exportPdf(filename = 'edited_output.pdf') {
    if (!canExport.value) return;

    loading.value = true;
    error.value = null;

    try {
      const newBytes = await createNewPdf(pdfBytes.value, keptIndices.value);
      downloadPdf(newBytes, filename);
    } catch (e) {
      error.value = '导出失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 重置状态
   */
  function reset() {
    pdfBytes.value = null;
    pages.value = [];
    error.value = null;
    clearPdfCache();
  }

  return {
    // 状态
    pdfBytes,
    pages,
    loading,
    error,
    keptIndices,
    canExport,

    // 方法
    loadPdf,
    renderPage,
    toggleDelete,
    exportPdf,
    reset
  };
}
