/**
 * PDF处理组合式函数
 * 职责：管理原始文件和文件条目的生命周期，连接pdfService和Vue组件
 *
 * 数据模型：
 *   originals: Map<id, { id, name, fingerprint, numPages, bytes }>  — 原始文件，不显示
 *   files: [{ id, name, pages: [{ originalFileId, originalPageIndex }] }]  — 文件条目，显示在主页
 *
 * 所有操作（合并、拆分、删除页、排序）都是元数据变换，不修改 PDF 二进制数据
 * 导出时才从原始文件的 bytes 中提取页面生成新 PDF
 */
import { ref, computed, watch } from 'vue';
import {
  loadPdfFile,
  getPdfInfo,
  renderPageToCanvas,
  createNewPdf,
  downloadPdf
} from '../services/pdfService';
import { saveMetadata, loadMetadata, createFingerprint } from '../utils/persistence';

export function usePdf() {
  // 原始文件 Map（隐藏，不显示在主页）
  const originals = ref(new Map());

  // 文件条目列表（显示在主页）
  const files = ref([]);

  const loading = ref(false);
  const error = ref(null);

  // 选中的项目
  const selectedItems = ref(new Set());

  // 当前查看详情的文件ID
  const viewingFileId = ref(null);

  // 当前查看详情的文件条目
  const viewingFile = computed(() =>
    viewingFileId.value ? files.value.find(f => f.id === viewingFileId.value) : null
  );

  /**
   * 获取文件条目缺失的原始文件名称列表
   * @param {Object} entry - 文件条目
   * @returns {string[]} 缺失的原始文件名称列表（去重）
   */
  function getMissingOriginalNames(entry) {
    const missingNames = new Set();
    for (const pageRef of entry.pages) {
      const orig = originals.value.get(pageRef.originalFileId);
      if (!orig || !orig.bytes) {
        const origMeta = originals.value.get(pageRef.originalFileId);
        missingNames.add(origMeta ? origMeta.name : '未知文件');
      }
    }
    return [...missingNames];
  }

  // 缺失文件数量
  const missingCount = computed(() =>
    files.value.filter(f => getMissingOriginalNames(f).length > 0).length
  );

  // 是否正在恢复文件，防止 watch 重复保存
  let restoringFiles = false;

  // 计算属性：是否可以合并
  const canMerge = computed(() => {
    const selectedIds = new Set();
    selectedItems.value.forEach(key => {
      if (key.startsWith('file:')) selectedIds.add(key.replace('file:', ''));
    });
    // 至少选中2个且都不是缺失状态
    let count = 0;
    for (const id of selectedIds) {
      const entry = files.value.find(f => f.id === id);
      if (entry && getMissingOriginalNames(entry).length === 0) count++;
    }
    return count >= 2;
  });

  /**
   * 添加PDF文件
   * 如果指纹匹配已有原始文件，恢复其 bytes；否则创建新的原始文件和条目
   * @param {FileList|File[]} fileList - 用户上传的文件列表
   */
  async function addFiles(fileList) {
    loading.value = true;
    error.value = null;

    try {
      for (const file of fileList) {
        if (file.type !== 'application/pdf') continue;

        const fp = createFingerprint(file);
        const bytes = await loadPdfFile(file);
        const info = await getPdfInfo(bytes);

        // 1. 尝试匹配已有原始文件（按指纹）
        let matched = false;
        for (const [id, orig] of originals.value) {
          if (orig.fingerprint &&
              orig.fingerprint.name === fp.name &&
              orig.fingerprint.size === fp.size) {
            orig.bytes = bytes;
            orig.numPages = info.numPages;
            orig.fingerprint.lastModified = fp.lastModified;
            matched = true;
            break;
          }
        }

        // 2. 无匹配，作为新文件添加
        if (!matched) {
          const origId = `orig_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          originals.value.set(origId, {
            id: origId,
            name: file.name.replace(/\.pdf$/i, ''),
            fingerprint: fp,
            numPages: info.numPages,
            bytes
          });

          const entryId = `entry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
          files.value.push({
            id: entryId,
            name: file.name.replace(/\.pdf$/i, ''),
            pages: Array.from({ length: info.numPages }, (_, i) => ({
              originalFileId: origId,
              originalPageIndex: i
            }))
          });
        }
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
    const entryIndex = files.value.findIndex(f => f.id === fileId);
    if (entryIndex === -1) return;

    const entry = files.value[entryIndex];
    if (entry.pages.length <= 1) return;

    const singlePageEntries = entry.pages.map((pageRef, i) => ({
      id: `entry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      name: `${entry.name}_${i + 1}`,
      pages: [pageRef]
    }));

    files.value.splice(entryIndex, 1, ...singlePageEntries);
    clearSelectionForFile(fileId);
  }

  /**
   * 删除文件条目，清理不再被引用的原始文件
   */
  function removeFile(fileId) {
    files.value = files.value.filter(f => f.id !== fileId);
    clearSelectionForFile(fileId);
    if (viewingFileId.value === fileId) {
      viewingFileId.value = null;
    }
    cleanupOrphanedOriginals();
  }

  /**
   * 清理不再被任何条目引用且没有 bytes 的原始文件
   */
  function cleanupOrphanedOriginals() {
    const referencedIds = new Set();
    for (const entry of files.value) {
      for (const pageRef of entry.pages) {
        referencedIds.add(pageRef.originalFileId);
      }
    }
    for (const [id, orig] of originals.value) {
      if (!referencedIds.has(id) && !orig.bytes) {
        originals.value.delete(id);
      }
    }
  }

  /**
   * 切换选中状态（缺失文件不可选中）
   */
  function toggleSelect(fileId) {
    const entry = files.value.find(f => f.id === fileId);
    if (entry && getMissingOriginalNames(entry).length > 0) return;

    const key = `file:${fileId}`;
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
  function isSelected(fileId) {
    return selectedItems.value.has(`file:${fileId}`);
  }

  /**
   * 清除指定文件的选择
   */
  function clearSelectionForFile(fileId) {
    const newSet = new Set();
    selectedItems.value.forEach(key => {
      if (!key.includes(fileId)) newSet.add(key);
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
    files.value.forEach(entry => {
      if (getMissingOriginalNames(entry).length === 0) {
        newSet.add(`file:${entry.id}`);
      }
    });
    selectedItems.value = newSet;
  }

  /**
   * 范围选择
   */
  function selectRange(startFileId, endFileId) {
    const startIdx = files.value.findIndex(f => f.id === startFileId);
    const endIdx = files.value.findIndex(f => f.id === endFileId);
    if (startIdx === -1 || endIdx === -1) return;

    const from = Math.min(startIdx, endIdx);
    const to = Math.max(startIdx, endIdx);

    const newSet = new Set(selectedItems.value);
    for (let i = from; i <= to; i++) {
      if (getMissingOriginalNames(files.value[i]).length === 0) {
        newSet.add(`file:${files.value[i].id}`);
      }
    }
    selectedItems.value = newSet;
  }

  /**
   * 合并选中的文件
   */
  async function mergeFiles() {
    if (!canMerge.value) return;

    loading.value = true;
    error.value = null;

    try {
      const selectedByFile = {};
      selectedItems.value.forEach(key => {
        const fileId = key.replace('file:', '');
        if (!selectedByFile[fileId]) selectedByFile[fileId] = true;
      });

      const selectedIds = Object.keys(selectedByFile);
      const mergedPages = [];
      const mergedParts = [];
      let firstFileIndex = -1;

      for (const fileId of selectedIds) {
        const entry = files.value.find(f => f.id === fileId);
        if (!entry) continue;

        const baseName = entry.name.replace(/_\d+$/, '');
        mergedParts.push(baseName);

        if (firstFileIndex === -1) {
          firstFileIndex = files.value.findIndex(f => f.id === fileId);
        }

        mergedPages.push(...entry.pages);
      }

      const uniqueParts = [...new Set(mergedParts)];
      const mergedName = uniqueParts.join('+');
      const newEntryId = `entry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;

      const newEntry = {
        id: newEntryId,
        name: mergedName,
        pages: mergedPages
      };

      // 删除所有参与合并的条目
      files.value = files.value.filter(f => !selectedIds.includes(f.id));

      // 将新条目插入到第一个参与合并文件的位置
      if (firstFileIndex >= 0 && firstFileIndex <= files.value.length) {
        files.value.splice(firstFileIndex, 0, newEntry);
      } else {
        files.value.push(newEntry);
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
    // 暂不支持在新模型下删除单页（需要额外的 deletedPages 追踪）
    // 后续可扩展
  }

  /**
   * 渲染页面到Canvas
   */
  async function renderPage(fileId, pageNum, canvas, scale = 0.3) {
    const entry = files.value.find(f => f.id === fileId);
    if (!entry || !canvas) return;

    // pageNum 是 1-based，对应 pages 数组的 index = pageNum - 1
    const pageRef = entry.pages[pageNum - 1];
    if (!pageRef) return;

    const orig = originals.value.get(pageRef.originalFileId);
    if (!orig || !orig.bytes) return;

    try {
      await renderPageToCanvas(orig.bytes, pageRef.originalPageIndex + 1, canvas, scale);
    } catch (e) {
      console.error('页面渲染失败:', pageNum, e);
    }
  }

  /**
   * 渲染文件封面（第一个页面的缩略图）
   */
  async function renderFileCover(fileId, canvas, scale = 0.2) {
    const entry = files.value.find(f => f.id === fileId);
    if (!entry || !canvas || entry.pages.length === 0) return;

    const pageRef = entry.pages[0];
    const orig = originals.value.get(pageRef.originalFileId);
    if (!orig || !orig.bytes) return;

    try {
      await renderPageToCanvas(orig.bytes, pageRef.originalPageIndex + 1, canvas, scale);
    } catch (e) {
      console.error('封面渲染失败:', e);
    }
  }

  /**
   * 更新页面顺序
   */
  function updatePageOrder(fileId, newPages) {
    const entry = files.value.find(f => f.id === fileId);
    if (entry) {
      entry.pages = newPages;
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
    const entry = files.value.find(f => f.id === fileId);
    if (!entry || getMissingOriginalNames(entry).length > 0) return;

    loading.value = true;
    error.value = null;

    try {
      // 按原始文件分组页面
      const groups = new Map();
      for (const pageRef of entry.pages) {
        if (!groups.has(pageRef.originalFileId)) {
          groups.set(pageRef.originalFileId, []);
        }
        groups.get(pageRef.originalFileId).push(pageRef.originalPageIndex);
      }

      const mergedPdf = await (await import('pdf-lib')).PDFDocument.create();
      for (const [origId, pageIndices] of groups) {
        const orig = originals.value.get(origId);
        if (!orig || !orig.bytes) continue;
        const srcDoc = await (await import('pdf-lib')).PDFDocument.load(orig.bytes);
        const copiedPages = await mergedPdf.copyPages(srcDoc, pageIndices);
        copiedPages.forEach(page => mergedPdf.addPage(page));
      }

      const newBytes = await mergedPdf.save();
      downloadPdf(newBytes, `${entry.name}.pdf`);
    } catch (e) {
      error.value = '导出失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 导出所有文件（缺失文件跳过）
   */
  async function exportAll() {
    loading.value = true;
    error.value = null;

    try {
      const exportable = files.value.filter(f => getMissingOriginalNames(f).length === 0);
      if (exportable.length > 3) {
        const JSZip = (await import('jszip')).default;
        const zip = new JSZip();

        for (const entry of exportable) {
          const groups = new Map();
          for (const pageRef of entry.pages) {
            if (!groups.has(pageRef.originalFileId)) {
              groups.set(pageRef.originalFileId, []);
            }
            groups.get(pageRef.originalFileId).push(pageRef.originalPageIndex);
          }

          const mergedPdf = await (await import('pdf-lib')).PDFDocument.create();
          for (const [origId, pageIndices] of groups) {
            const orig = originals.value.get(origId);
            if (!orig || !orig.bytes) continue;
            const srcDoc = await (await import('pdf-lib')).PDFDocument.load(orig.bytes);
            const copiedPages = await mergedPdf.copyPages(srcDoc, pageIndices);
            copiedPages.forEach(page => mergedPdf.addPage(page));
          }
          zip.file(`${entry.name}.pdf`, await mergedPdf.save());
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
        for (const entry of exportable) {
          await exportFile(entry.id);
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
    const entry = files.value.find(f => f.id === fileId);
    if (entry) {
      entry.name = newName;
    }
  }

  /**
   * 从 localStorage 恢复元数据，原始文件标记为缺失
   */
  function initFromStorage() {
    const metadata = loadMetadata();
    if (!metadata) return;

    restoringFiles = true;

    // 恢复原始文件（bytes 为空）
    const newOriginals = new Map();
    for (const o of metadata.originals) {
      newOriginals.set(o.id, {
        id: o.id,
        name: o.name,
        fingerprint: o.fingerprint,
        numPages: o.numPages,
        bytes: null
      });
    }
    originals.value = newOriginals;

    // 恢复文件条目
    files.value = metadata.entries.map(e => ({
      id: e.id,
      name: e.name,
      pages: e.pages
    }));

    restoringFiles = false;
  }

  /**
   * 恢复缺失的原始文件
   * @param {FileList} fileList - 用户选择的文件列表
   */
  async function restoreFiles(fileList) {
    restoringFiles = true;
    loading.value = true;
    error.value = null;

    try {
      for (const file of fileList) {
        const fp = createFingerprint(file);

        for (const [id, orig] of originals.value) {
          if (orig.bytes) continue;
          if (orig.fingerprint &&
              orig.fingerprint.name === fp.name &&
              orig.fingerprint.size === fp.size) {
            const bytes = await loadPdfFile(file);
            const info = await getPdfInfo(bytes);
            orig.bytes = bytes;
            orig.numPages = info.numPages;
            orig.fingerprint.lastModified = fp.lastModified;
            break;
          }
        }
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
   * 清除缺失文件记录
   * 删除所有缺失的条目，清理不再引用的原始文件
   */
  function removeMissing() {
    files.value = files.value.filter(f => getMissingOriginalNames(f).length === 0);
    cleanupOrphanedOriginals();
  }

  // 文件变化时自动保存元数据
  watch(
    [files, originals],
    () => {
      if (!restoringFiles) {
        saveMetadata(originals.value, files.value);
      }
    },
    { deep: true }
  );

  return {
    originals,
    files,
    loading,
    error,
    selectedItems,
    canMerge,
    viewingFileId,
    viewingFile,
    missingCount,
    getMissingOriginalNames,
    addFiles,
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
