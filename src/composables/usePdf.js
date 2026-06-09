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

  // 选中的项目（可以是文件或展开后的单页面）
  // 格式: { type: 'file'|'page', fileId: string, pageIndex?: number }
  const selectedItems = ref(new Set());

  // 当前查看详情的文件ID
  const viewingFileId = ref(null);

  // 当前查看详情的文件
  const viewingFile = computed(() =>
    viewingFileId.value ? files.value.find(f => f.id === viewingFileId.value) : null
  );

  // 计算属性：是否可以合并（至少选中2个项目）
  const canMerge = computed(() => selectedItems.value.size >= 2);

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
      // 展开时清除该文件的选中状态
      if (file.isExpanded) {
        clearSelectionForFile(fileId);
      }
    }
  }

  /**
   * 删除文件
   * @param {string} fileId - 文件ID
   */
  function removeFile(fileId) {
    files.value = files.value.filter(f => f.id !== fileId);
    clearSelectionForFile(fileId);
    if (viewingFileId.value === fileId) {
      viewingFileId.value = null;
    }
  }

  /**
   * 切换选中状态
   * @param {string} fileId - 文件ID
   * @param {number} [pageIndex] - 页面索引（展开模式下使用）
   */
  function toggleSelect(fileId, pageIndex) {
    const key = pageIndex !== undefined ? `page:${fileId}:${pageIndex}` : `file:${fileId}`;

    if (selectedItems.value.has(key)) {
      selectedItems.value.delete(key);
    } else {
      selectedItems.value.add(key);
    }
    // 触发响应式更新
    selectedItems.value = new Set(selectedItems.value);
  }

  /**
   * 检查是否选中
   * @param {string} fileId - 文件ID
   * @param {number} [pageIndex] - 页面索引
   * @returns {boolean}
   */
  function isSelected(fileId, pageIndex) {
    const key = pageIndex !== undefined ? `page:${fileId}:${pageIndex}` : `file:${fileId}`;
    return selectedItems.value.has(key);
  }

  /**
   * 清除指定文件的选择
   * @param {string} fileId - 文件ID
   */
  function clearSelectionForFile(fileId) {
    const newSet = new Set();
    selectedItems.value.forEach(key => {
      if (!key.includes(fileId)) {
        newSet.add(key);
      }
    });
    selectedItems.value = newSet;
  }

  /**
   * 清除所有选择
   */
  function clearSelection() {
    selectedItems.value = new Set();
  }

  /**
   * 合并选中的项目
   */
  async function mergeFiles() {
    if (!canMerge.value) return;

    loading.value = true;
    error.value = null;

    try {
      const mergedPdf = await (await import('pdf-lib')).PDFDocument.create();
      const mergedParts = [];
      let totalPages = 0;

      // 按文件分组处理选中项
      const selectedByFile = {};
      selectedItems.value.forEach(key => {
        const parts = key.split(':');
        const fileId = parts[1];
        const pageIndex = parts[2] !== undefined ? parseInt(parts[2]) : null;

        if (!selectedByFile[fileId]) {
          selectedByFile[fileId] = [];
        }
        if (pageIndex !== null) {
          selectedByFile[fileId].push(pageIndex);
        }
      });

      for (const [fileId, pageIndices] of Object.entries(selectedByFile)) {
        const file = files.value.find(f => f.id === fileId);
        if (!file) continue;

        mergedParts.push(file.name);

        if (pageIndices.length > 0) {
          // 选中了特定页面
          const srcDoc = await (await import('pdf-lib')).PDFDocument.load(file.bytes);
          const copiedPages = await mergedPdf.copyPages(srcDoc, pageIndices);
          copiedPages.forEach(page => mergedPdf.addPage(page));
          totalPages += pageIndices.length;
        } else {
          // 选中了整个文件
          const keptIndices = file.pages
            .filter(p => !p.isDeleted)
            .map(p => p.originalIndex);

          if (keptIndices.length > 0) {
            const srcDoc = await (await import('pdf-lib')).PDFDocument.load(file.bytes);
            const copiedPages = await mergedPdf.copyPages(srcDoc, keptIndices);
            copiedPages.forEach(page => mergedPdf.addPage(page));
            totalPages += keptIndices.length;
          }
        }
      }

      const mergedBytes = await mergedPdf.save();
      const fileId = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      // 添加合并后的文件
      files.value.push({
        id: fileId,
        name: mergedParts.join('+'),
        bytes: mergedBytes,
        numPages: totalPages,
        isExpanded: false,
        pages: Array.from({ length: totalPages }, (_, i) => ({
          originalIndex: i,
          pageNum: i + 1,
          isDeleted: false
        }))
      });

      // 删除原文件（只删除完全选中的文件）
      Object.keys(selectedByFile).forEach(fileId => {
        const key = `file:${fileId}`;
        if (selectedItems.value.has(key)) {
          files.value = files.value.filter(f => f.id !== fileId);
        }
      });

      clearSelection();
    } catch (e) {
      error.value = '合并失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 切换页面删除状态（在详情页使用）
   * @param {number} pageIndex - 页面索引
   */
  function togglePageDelete(pageIndex) {
    if (viewingFile.value && viewingFile.value.pages[pageIndex]) {
      viewingFile.value.pages[pageIndex].isDeleted = !viewingFile.value.pages[pageIndex].isDeleted;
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
   * 更新页面顺序（在详情页使用）
   * @param {Array} newPages - 新的页面数组
   */
  function updatePageOrder(newPages) {
    if (viewingFile.value) {
      viewingFile.value.pages = newPages;
    }
  }

  /**
   * 打开文件详情
   * @param {string} fileId - 文件ID
   */
  function openFileDetail(fileId) {
    viewingFileId.value = fileId;
  }

  /**
   * 关闭文件详情
   */
  function closeFileDetail() {
    viewingFileId.value = null;
  }

  /**
   * 导出单个文件
   * @param {string} fileId - 文件ID
   */
  async function exportFile(fileId) {
    const file = files.value.find(f => f.id === fileId);
    if (!file) return;

    loading.value = true;
    error.value = null;

    try {
      const keptIndices = file.pages
        .filter(p => !p.isDeleted)
        .map(p => p.originalIndex);

      if (keptIndices.length === 0) {
        error.value = '没有可导出的页面';
        return;
      }

      const newBytes = await createNewPdf(file.bytes, keptIndices);
      downloadPdf(newBytes, `${file.name}.pdf`);
    } catch (e) {
      error.value = '导出失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 导出所有文件
   */
  async function exportAll() {
    for (const file of files.value) {
      await exportFile(file.id);
    }
  }

  return {
    // 状态
    files,
    loading,
    error,
    selectedItems,
    canMerge,
    viewingFileId,
    viewingFile,

    // 方法
    addFile,
    toggleExpand,
    removeFile,
    toggleSelect,
    isSelected,
    clearSelection,
    mergeFiles,
    togglePageDelete,
    renderPage,
    renderFileCover,
    updatePageOrder,
    openFileDetail,
    closeFileDetail,
    exportFile,
    exportAll
  };
}
