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
  downloadPdf
} from '../services/pdfService';

export function usePdf() {
  // 文件列表
  const files = ref([]);
  const loading = ref(false);
  const error = ref(null);

  // 计算属性：所有未删除的页面（按文件顺序）
  const allPages = computed(() => {
    const pages = [];
    files.value.forEach(file => {
      file.pages.forEach(page => {
        if (!page.isDeleted) {
          pages.push({
            fileId: file.id,
            fileName: file.name,
            originalIndex: page.originalIndex,
            pageNum: page.pageNum
          });
        }
      });
    });
    return pages;
  });

  // 计算属性：是否可以导出
  const canExport = computed(() => allPages.value.length > 0);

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
      const fileId = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      files.value.push({
        id: fileId,
        name: file.name.replace(/\.pdf$/i, ''),
        bytes,
        numPages: info.numPages,
        isExpanded: false,
        pages: Array.from({ length: info.numPages }, (_, i) => ({
          originalIndex: i,
          pageNum: i + 1,
          isDeleted: false
        }))
      });
    } catch (e) {
      error.value = 'PDF加载失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 切换文件展开/堆叠状态
   * @param {string} fileId - 文件ID
   */
  function toggleExpand(fileId) {
    const file = files.value.find(f => f.id === fileId);
    if (file) {
      file.isExpanded = !file.isExpanded;
    }
  }

  /**
   * 删除文件
   * @param {string} fileId - 文件ID
   */
  function removeFile(fileId) {
    files.value = files.value.filter(f => f.id !== fileId);
  }

  /**
   * 切换页面删除状态
   * @param {string} fileId - 文件ID
   * @param {number} pageIndex - 页面在文件中的索引
   */
  function toggleDelete(fileId, pageIndex) {
    const file = files.value.find(f => f.id === fileId);
    if (file && file.pages[pageIndex]) {
      file.pages[pageIndex].isDeleted = !file.pages[pageIndex].isDeleted;
    }
  }

  /**
   * 渲染页面到Canvas
   * @param {string} fileId - 文件ID
   * @param {number} pageNum - 页码（从1开始）
   * @param {HTMLCanvasElement} canvas - Canvas元素
   * @param {number} scale - 缩放比例
   */
  async function renderPage(fileId, pageNum, canvas, scale = 0.3) {
    const file = files.value.find(f => f.id === fileId);
    if (!file || !canvas) return;
    try {
      await renderPageToCanvas(file.bytes, pageNum, canvas, scale);
    } catch (e) {
      console.error('页面渲染失败:', pageNum, e);
    }
  }

  /**
   * 渲染文件封面（第一页）
   * @param {string} fileId - 文件ID
   * @param {HTMLCanvasElement} canvas - Canvas元素
   * @param {number} scale - 缩放比例
   */
  async function renderFileCover(fileId, canvas, scale = 0.2) {
    const file = files.value.find(f => f.id === fileId);
    if (!file || !canvas) return;
    try {
      await renderPageToCanvas(file.bytes, 1, canvas, scale);
    } catch (e) {
      console.error('封面渲染失败:', e);
    }
  }

  /**
   * 重新排序展开的页面
   * @param {Array} reorderedItems - 重新排序后的项目列表
   */
  function reorderPages(reorderedItems) {
    // 按文件分组，更新每个文件的页面顺序
    const pagesByFile = {};

    reorderedItems.forEach(item => {
      if (item.type === 'page') {
        if (!pagesByFile[item.fileId]) {
          pagesByFile[item.fileId] = [];
        }
        const file = files.value.find(f => f.id === item.fileId);
        if (file) {
          const originalPage = file.pages.find(p => p.originalIndex === item.originalIndex);
          if (originalPage) {
            pagesByFile[item.fileId].push({ ...originalPage });
          }
        }
      }
    });

    // 更新每个文件的页面顺序和页码
    Object.keys(pagesByFile).forEach(fileId => {
      const file = files.value.find(f => f.id === fileId);
      if (file) {
        file.pages = pagesByFile[fileId].map((page, i) => ({
          ...page,
          pageNum: i + 1
        }));
      }
    });
  }

  /**
   * 导出合并后的PDF
   * @param {string} filename - 输出文件名
   */
  async function exportPdf(filename = 'merged_output.pdf') {
    if (!canExport.value) return;

    loading.value = true;
    error.value = null;

    try {
      const mergedPdf = await (await import('pdf-lib')).PDFDocument.create();

      for (const file of files.value) {
        const keptIndices = file.pages
          .filter(p => !p.isDeleted)
          .map(p => p.originalIndex);

        if (keptIndices.length > 0) {
          const srcDoc = await (await import('pdf-lib')).PDFDocument.load(file.bytes);
          const copiedPages = await mergedPdf.copyPages(srcDoc, keptIndices);
          copiedPages.forEach(page => mergedPdf.addPage(page));
        }
      }

      const pdfBytes = await mergedPdf.save();
      downloadPdf(pdfBytes, filename);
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
    loading,
    error,
    allPages,
    canExport,

    // 方法
    addFile,
    toggleExpand,
    removeFile,
    toggleDelete,
    renderPage,
    renderFileCover,
    reorderPages,
    exportPdf
  };
}
