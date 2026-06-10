/**
 * PDF处理组合式函数
 * 职责：连接pdfService和Vue组件，管理PDF状态
 */
import { ref, computed, watch, nextTick } from 'vue';
import {
  loadPdfFile,
  getPdfInfo,
  renderPageToCanvas,
  createNewPdf,
  downloadPdf
} from '../services/pdfService';
import { saveMetadata, loadMetadata, createFingerprint } from '../utils/persistence';

export function usePdf() {
  // 文件列表
  const files = ref([]);
  const loading = ref(false);
  const error = ref(null);

  // 选中的项目
  const selectedItems = ref(new Set());

  // 当前查看详情的文件ID
  const viewingFileId = ref(null);

  // 当前查看详情的文件
  const viewingFile = computed(() =>
    viewingFileId.value ? files.value.find(f => f.id === viewingFileId.value) : null
  );

  // 缺失文件数量
  const missingCount = computed(() =>
    files.value.filter(f => f.missing).length
  );

  // 是否正在恢复文件，防止 watch 重复保存
  let restoringFiles = false;

  // 计算属性：是否可以合并
  const canMerge = computed(() => selectedItems.value.size >= 2);

  /**
   * 添加PDF文件，如果匹配缺失文件则自动恢复
   */
  async function addFile(file) {
    loading.value = true;
    error.value = null;

    try {
      const fp = createFingerprint(file);
      // 检查是否匹配缺失文件
      const missingMatch = files.value.find(f =>
        f.missing &&
        f.fingerprint &&
        f.fingerprint.name === fp.name &&
        f.fingerprint.size === fp.size
      );

      const bytes = await loadPdfFile(file);
      const info = await getPdfInfo(bytes);

      if (missingMatch) {
        // 自动恢复缺失文件
        missingMatch.bytes = bytes;
        missingMatch.numPages = info.numPages;
        missingMatch.missing = false;
        missingMatch.fingerprint.lastModified = fp.lastModified;
      } else {
        // 新增文件
        const fileId = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
        files.value.push({
          id: fileId,
          name: file.name.replace(/\.pdf$/i, ''),
          bytes,
          numPages: info.numPages,
          fingerprint: fp,
          pages: Array.from({ length: info.numPages }, (_, i) => ({
            originalIndex: i,
            pageNum: i + 1,
            isDeleted: false
          }))
        });
      }
    } catch (e) {
      error.value = 'PDF加载失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 展开文件：将多页文件拆分成多个单页文件
   */
  function toggleExpand(fileId) {
    const fileIndex = files.value.findIndex(f => f.id === fileId);
    if (fileIndex === -1) return;

    const file = files.value[fileIndex];
    if (file.numPages <= 1) return;

    // 创建单页文件列表
    const singlePageFiles = file.pages
      .filter(page => !page.isDeleted)
      .map(page => ({
        id: `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: `${file.name}_${page.pageNum}`,
        bytes: file.bytes,
        numPages: 1,
        pages: [{
          originalIndex: page.originalIndex,
          pageNum: 1,
          isDeleted: false
        }]
      }));

    // 替换原文件为拆分后的单页文件
    files.value.splice(fileIndex, 1, ...singlePageFiles);
    clearSelectionForFile(fileId);
  }

  /**
   * 删除文件
   */
  function removeFile(fileId) {
    files.value = files.value.filter(f => f.id !== fileId);
    clearSelectionForFile(fileId);
    if (viewingFileId.value === fileId) {
      viewingFileId.value = null;
    }
  }

  /**
   * 切换选中状态（缺失文件不可选中）
   */
  function toggleSelect(fileId, pageIndex) {
    const file = files.value.find(f => f.id === fileId);
    if (file && file.missing) return;

    const key = pageIndex !== undefined ? `page:${fileId}:${pageIndex}` : `file:${fileId}`;

    if (selectedItems.value.has(key)) {
      selectedItems.value.delete(key);
    } else {
      selectedItems.value.add(key);
    }
    selectedItems.value = new Set(selectedItems.value);
  }

  /**
   * 检查是否选中
   */
  function isSelected(fileId, pageIndex) {
    const key = pageIndex !== undefined ? `page:${fileId}:${pageIndex}` : `file:${fileId}`;
    return selectedItems.value.has(key);
  }

  /**
   * 清除指定文件的选择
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
   * 全选所有文件（排除缺失文件）
   */
  function selectAll() {
    const newSet = new Set();
    files.value.forEach(file => {
      if (!file.missing) {
        newSet.add(`file:${file.id}`);
      }
    });
    selectedItems.value = newSet;
  }

  /**
   * 范围选择：从起始文件到结束文件之间的所有文件（排除缺失文件）
   */
  function selectRange(startFileId, endFileId) {
    const startIdx = files.value.findIndex(f => f.id === startFileId);
    const endIdx = files.value.findIndex(f => f.id === endFileId);
    if (startIdx === -1 || endIdx === -1) return;

    const from = Math.min(startIdx, endIdx);
    const to = Math.max(startIdx, endIdx);

    const newSet = new Set(selectedItems.value);
    for (let i = from; i <= to; i++) {
      if (!files.value[i].missing) {
        newSet.add(`file:${files.value[i].id}`);
      }
    }
    selectedItems.value = newSet;
  }

  /**
   * 合并选中的项目
   * 合并后原文件删除，新文件位置为第一个参与合并文件的位置
   */
  async function mergeFiles() {
    if (!canMerge.value) return;

    // 检查是否有缺失文件被选中
    const selectedFileIds = new Set();
    selectedItems.value.forEach(key => {
      if (key.startsWith('file:')) {
        selectedFileIds.add(key.replace('file:', ''));
      }
    });
    const hasMissing = files.value.some(f => selectedFileIds.has(f.id) && f.missing);
    if (hasMissing) {
      error.value = '选中包含缺失文件，请先恢复文件再合并';
      return;
    }

    loading.value = true;
    error.value = null;

    try {
      const mergedPdf = await (await import('pdf-lib')).PDFDocument.create();
      const mergedParts = [];
      const involvedFileIds = [];
      let totalPages = 0;
      let firstFileIndex = -1;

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

        involvedFileIds.push(fileId);
        // 删除尾部的_页码（如 "文档_1" -> "文档"）
        const baseName = file.name.replace(/_\d+$/, '');
        mergedParts.push(baseName);

        // 记录第一个文件的位置
        if (firstFileIndex === -1) {
          firstFileIndex = files.value.findIndex(f => f.id === fileId);
        }

        if (pageIndices.length > 0) {
          const srcDoc = await (await import('pdf-lib')).PDFDocument.load(file.bytes);
          const copiedPages = await mergedPdf.copyPages(srcDoc, pageIndices);
          copiedPages.forEach(page => mergedPdf.addPage(page));
          totalPages += pageIndices.length;
        } else {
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
      const newFileId = `file_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      // 去重文件名，相同名称只保留一个
      const uniqueParts = [...new Set(mergedParts)];
      const mergedName = uniqueParts.join('+');

      const newFile = {
        id: newFileId,
        name: mergedName,
        bytes: mergedBytes,
        numPages: totalPages,
        pages: Array.from({ length: totalPages }, (_, i) => ({
          originalIndex: i,
          pageNum: i + 1,
          isDeleted: false
        }))
      };

      // 删除所有参与合并的原文件
      files.value = files.value.filter(f => !involvedFileIds.includes(f.id));

      // 将新文件插入到第一个参与合并文件的位置
      if (firstFileIndex >= 0 && firstFileIndex <= files.value.length) {
        files.value.splice(firstFileIndex, 0, newFile);
      } else {
        files.value.push(newFile);
      }

      clearSelection();
    } catch (e) {
      error.value = '合并失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 切换页面删除状态
   */
  function togglePageDelete(fileId, pageIndex) {
    const file = files.value.find(f => f.id === fileId);
    if (file && file.pages[pageIndex]) {
      file.pages[pageIndex].isDeleted = !file.pages[pageIndex].isDeleted;
    }
  }

  /**
   * 渲染页面到Canvas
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
   * 渲染文件封面（pages 数组中第一个未删除的页面）
   */
  async function renderFileCover(fileId, canvas, scale = 0.2) {
    const file = files.value.find(f => f.id === fileId);
    if (!file || !canvas) return;
    const coverPage = file.pages.find(p => !p.isDeleted);
    if (!coverPage) return;
    try {
      await renderPageToCanvas(file.bytes, coverPage.originalIndex + 1, canvas, scale);
    } catch (e) {
      console.error('封面渲染失败:', e);
    }
  }

  /**
   * 更新页面顺序
   */
  function updatePageOrder(fileId, newPages) {
    const file = files.value.find(f => f.id === fileId);
    if (file) {
      file.pages = newPages;
    }
  }

  /**
   * 打开文件详情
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
   * 当文件数量大于3时，压缩成zip文件导出
   */
  async function exportAll() {
    loading.value = true;
    error.value = null;

    try {
      if (files.value.length > 3) {
        // 文件数量大于3，压缩成zip
        const JSZip = (await import('jszip')).default;
        const zip = new JSZip();

        for (const file of files.value) {
          const keptIndices = file.pages
            .filter(p => !p.isDeleted)
            .map(p => p.originalIndex);

          if (keptIndices.length > 0) {
            const newBytes = await createNewPdf(file.bytes, keptIndices);
            zip.file(`${file.name}.pdf`, newBytes);
          }
        }

        const zipBlob = await zip.generateAsync({ type: 'blob' });
        const url = URL.createObjectURL(zipBlob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'PDF文件.zip';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } else {
        // 文件数量小于等于3，逐个下载
        for (const file of files.value) {
          await exportFile(file.id);
        }
      }
    } catch (e) {
      error.value = '导出失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 重命名文件
   */
  function renameFile(fileId, newName) {
    const file = files.value.find(f => f.id === fileId);
    if (file) {
      file.name = newName;
    }
  }

  /**
   * 从 localStorage 恢复元数据，文件标记为缺失
   */
  function initFromStorage() {
    const metadata = loadMetadata();
    if (!metadata || !metadata.files.length) return;

    restoringFiles = true;
    files.value = metadata.files.map(item => ({
      id: item.id,
      name: item.name,
      bytes: null,
      numPages: item.numPages,
      fingerprint: item.fingerprint || null,
      missing: true,
      pages: item.pages.map(p => ({
        originalIndex: p.originalIndex,
        pageNum: p.pageNum,
        isDeleted: p.isDeleted || false
      }))
    }));
    restoringFiles = false;
  }

  /**
   * 用户重新选择文件，恢复匹配的缺失文件
   * @param {FileList} fileList - 用户选择的文件列表
   */
  async function restoreFiles(fileList) {
    restoringFiles = true;
    loading.value = true;
    error.value = null;

    try {
      for (const file of fileList) {
        const fp = createFingerprint(file);
        const match = files.value.find(f =>
          f.missing &&
          f.fingerprint &&
          f.fingerprint.name === fp.name &&
          f.fingerprint.size === fp.size
        );

        if (match) {
          const bytes = await loadPdfFile(file);
          const info = await getPdfInfo(bytes);
          match.bytes = bytes;
          match.numPages = info.numPages;
          match.missing = false;
          // 补充 fingerprint 的 lastModified（之前可能没有）
          match.fingerprint.lastModified = fp.lastModified;
        }
      }

      // 清除已全部恢复的缺失状态
      const allRestored = files.value.every(f => !f.missing);
      if (allRestored) {
        files.value.forEach(f => delete f.missing);
      }
    } catch (e) {
      error.value = '恢复文件失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
      restoringFiles = false;
    }
  }

  /**
   * 清除已删除的文件记录（从持久化中移除）
   */
  function removeMissing() {
    files.value = files.value.filter(f => !f.missing);
  }

  // 文件变化时自动保存元数据
  watch(files, () => {
    if (!restoringFiles) {
      saveMetadata(files.value);
    }
  }, { deep: true });

  return {
    files,
    loading,
    error,
    selectedItems,
    canMerge,
    viewingFileId,
    viewingFile,
    missingCount,
    addFile,
    toggleExpand,
    removeFile,
    toggleSelect,
    isSelected,
    clearSelection,
    selectAll,
    selectRange,
    mergeFiles,
    togglePageDelete,
    renderPage,
    renderFileCover,
    updatePageOrder,
    openFileDetail,
    closeFileDetail,
    exportFile,
    exportAll,
    renameFile,
    initFromStorage,
    restoreFiles,
    removeMissing
  };
}
