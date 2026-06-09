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
  // 文件列表：每个文件包含bytes、页数、名称等信息
  const files = ref([]);
  // 当前正在编辑的文件索引
  const activeFileIndex = ref(-1);
  const loading = ref(false);
  const error = ref(null);

  // 当前编辑的文件信息
  const activeFile = computed(() =>
    activeFileIndex.value >= 0 ? files.value[activeFileIndex.value] : null
  );

  // 当前文件的页面信息
  const pages = computed(() => activeFile.value?.pages || []);

  // 当前文件的pdfBytes
  const pdfBytes = computed(() => activeFile.value?.bytes || null);

  // 计算属性：保留的页面索引（使用原始索引，按当前顺序排列）
  const keptIndices = computed(() =>
    pages.value
      .filter(p => !p.isDeleted)
      .map(p => p.originalIndex)
  );

  // 计算属性：是否可以导出
  const canExport = computed(() =>
    pdfBytes.value && keptIndices.value.length > 0
  );

  /**
   * 添加PDF文件
   * @param {File} file - PDF文件对象
   */
  async function addFile(file) {
    loading.value = true;
    error.value = null;

    try {
      const bytes = await loadPdfFile(file);
      const info = await getPdfInfo(bytes);

      const fileData = {
        name: file.name,
        bytes,
        numPages: info.numPages,
        pages: Array.from({ length: info.numPages }, (_, i) => ({
          originalIndex: i,  // 原始PDF中的页面索引，用于导出
          pageIndex: i,      // 当前排序后的索引
          pageNum: i + 1,    // 显示用的页码
          isDeleted: false
        }))
      };

      files.value.push(fileData);
    } catch (e) {
      error.value = 'PDF加载失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 打开文件进行编辑
   * @param {number} index - 文件索引
   */
  function openFile(index) {
    activeFileIndex.value = index;
  }

  /**
   * 关闭编辑，返回文件列表
   */
  function closeFile() {
    activeFileIndex.value = -1;
    clearPdfCache();
  }

  /**
   * 删除文件
   * @param {number} index - 文件索引
   */
  function removeFile(index) {
    files.value.splice(index, 1);
    if (activeFileIndex.value === index) {
      activeFileIndex.value = -1;
    } else if (activeFileIndex.value > index) {
      activeFileIndex.value--;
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
   * 渲染指定文件的首页（用于卡片封面）
   * @param {number} fileIndex - 文件索引
   * @param {HTMLCanvasElement} canvas - Canvas元素
   * @param {number} scale - 缩放比例
   */
  async function renderFileCover(fileIndex, canvas, scale = 0.2) {
    const file = files.value[fileIndex];
    if (!file || !canvas) return;
    try {
      await renderPageToCanvas(file.bytes, 1, canvas, scale);
    } catch (e) {
      console.error('封面渲染失败:', e);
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
   * 更新页面顺序（拖拽排序后调用）
   * @param {Array} newPages - 新的页面数组
   */
  function updatePageOrder(newPages) {
    if (activeFile.value) {
      // 更新 pageNum 为新的顺序，保留 originalIndex
      const updatedPages = newPages.map((page, i) => ({
        ...page,
        pageIndex: i,
        pageNum: i + 1
      }));
      activeFile.value.pages = updatedPages;
    }
  }

  /**
   * 导出编辑后的PDF
   * @param {string} filename - 输出文件名
   */
  async function exportPdf(filename) {
    if (!canExport.value) return;

    loading.value = true;
    error.value = null;

    try {
      const newBytes = await createNewPdf(pdfBytes.value, keptIndices.value);
      downloadPdf(newBytes, filename || activeFile.value?.name || 'edited.pdf');
    } catch (e) {
      error.value = '导出失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  return {
    // 状态
    files,
    activeFileIndex,
    activeFile,
    pages,
    pdfBytes,
    loading,
    error,
    keptIndices,
    canExport,

    // 方法
    addFile,
    openFile,
    closeFile,
    removeFile,
    renderPage,
    renderFileCover,
    toggleDelete,
    updatePageOrder,
    exportPdf
  };
}
