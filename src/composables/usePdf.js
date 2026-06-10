/**
 * PDF处理组合式函数
 * 职责：管理原始文件和文件条目的生命周期，连接pdfService和Vue组件
 *
 * 数据模型：
 *   originals: Map<id, { id, name, fingerprint, numPages, bytes }>  — 原始文件，不显示
 *   files: [{ id, name, deleted, pages: [{ originalFileId, originalPageIndex, deleted }] }]  — 文件条目
 *
 * 删除模型：
 *   标记删除（软删除）：entry.deleted / page.deleted，不参与导出和选择，保留排序和缺失恢复
 *   彻底删除（硬删除）：移除 FileEntry，清理无引用的 OriginalFile
 *
 * 所有操作（合并、拆分、排序）都是元数据变换，不修改 PDF 二进制数据
 * 导出时才从原始文件的 bytes 中提取页面生成新 PDF
 */
import { ref, computed, watch } from 'vue';
import { ElMessageBox } from 'element-plus';
import {
  loadPdfFile,
  getPdfInfo,
  renderPageToCanvas,
  downloadPdf
} from '../services/pdfService';
import { saveMetadata, loadMetadata, createFingerprint } from '../utils/persistence';

export function usePdf() {
  const originals = ref(new Map());
  const files = ref([]);
  const loading = ref(false);
  const error = ref(null);
  const selectedItems = ref(new Set());
  const viewingFileId = ref(null);

  const viewingFile = computed(() =>
    viewingFileId.value ? files.value.find(f => f.id === viewingFileId.value) : null
  );

  /**
   * 获取文件条目缺失的原始文件名称列表（含已标记删除的页面，用于缺失恢复）
   */
  function getMissingOriginalNames(entry) {
    const missingNames = new Set();
    for (const pageRef of entry.pages) {
      const orig = originals.value.get(pageRef.originalFileId);
      if (!orig || !orig.bytes) {
        missingNames.add(orig ? orig.name : '未知文件');
      }
    }
    return [...missingNames];
  }

  // 缺失原始文件数量（按去重的原始文件名计数）
  const missingCount = computed(() => {
    const names = new Set();
    for (const entry of files.value) {
      for (const name of getMissingOriginalNames(entry)) {
        names.add(name);
      }
    }
    return names.size;
  });

  let restoringFiles = false;

  // 是否可以合并：至少选中2个未删除且无缺失的条目
  const canMerge = computed(() => {
    let count = 0;
    selectedItems.value.forEach(key => {
      if (!key.startsWith('file:')) return;
      const entry = files.value.find(f => f.id === key.replace('file:', ''));
      if (entry && !entry.deleted && getMissingOriginalNames(entry).length === 0) count++;
    });
    return count >= 2;
  });

  /**
   * 添加PDF文件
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
        let matchedOrigId = null;
        for (const [id, orig] of originals.value) {
          if (orig.fingerprint &&
              orig.fingerprint.name === fp.name &&
              orig.fingerprint.size === fp.size) {
            orig.bytes = bytes;
            orig.numPages = info.numPages;
            orig.fingerprint.lastModified = fp.lastModified;
            matched = true;
            matchedOrigId = id;
            break;
          }
        }

        // 2. 匹配到原始文件但没有条目引用，创建新条目
        if (matched && matchedOrigId) {
          const hasEntry = files.value.some(entry =>
            entry.pages.some(p => p.originalFileId === matchedOrigId)
          );
          if (!hasEntry) {
            const entryId = `entry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
            files.value.push({
              id: entryId,
              name: file.name.replace(/\.pdf$/i, ''),
              deleted: false,
              pages: Array.from({ length: info.numPages }, (_, i) => ({
                originalFileId: matchedOrigId,
                originalPageIndex: i,
                deleted: false
              }))
            });
          }
        }

        // 3. 无匹配，作为新文件添加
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
            deleted: false,
            pages: Array.from({ length: info.numPages }, (_, i) => ({
              originalFileId: origId,
              originalPageIndex: i,
              deleted: false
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
   * 展开文件：将多页文件拆分成多个单页文件，保留 deleted 标记
   */
  function toggleExpand(fileId) {
    const entryIndex = files.value.findIndex(f => f.id === fileId);
    if (entryIndex === -1) return;

    const entry = files.value[entryIndex];
    if (entry.pages.length <= 1) return;

    const singlePageEntries = entry.pages.map((pageRef, i) => ({
      id: `entry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
      name: `${entry.name}_${i + 1}`,
      deleted: entry.deleted || pageRef.deleted || false,
      pages: [{ ...pageRef }]
    }));

    files.value.splice(entryIndex, 1, ...singlePageEntries);
    clearSelectionForFile(fileId);
  }

  /**
   * 标记删除/取消删除文件条目
   */
  function toggleFileDelete(fileId) {
    const entry = files.value.find(f => f.id === fileId);
    if (entry) {
      entry.deleted = !entry.deleted;
    }
  }

  /**
   * 标记删除/取消删除页面
   */
  function togglePageDelete(fileId, pageIndex) {
    const entry = files.value.find(f => f.id === fileId);
    if (entry && entry.pages[pageIndex]) {
      entry.pages[pageIndex].deleted = !entry.pages[pageIndex].deleted;
    }
  }

  /**
   * 复制文件条目，在原条目后面插入独立副本
   */
  function copyFile(fileId) {
    const entry = files.value.find(f => f.id === fileId);
    if (!entry) return;

    const newEntryId = `entry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const newEntry = {
      id: newEntryId,
      name: `${entry.name}_副本`,
      deleted: false,
      pages: entry.pages.map(p => ({
        originalFileId: p.originalFileId,
        originalPageIndex: p.originalPageIndex,
        deleted: false
      }))
    };

    const index = files.value.findIndex(f => f.id === fileId);
    files.value.splice(index + 1, 0, newEntry);
  }

  /**
   * 彻底删除选中的文件条目，清理无引用的原始文件
   */
  async function removeSelectedPermanent() {
    const selectedIds = new Set();
    selectedItems.value.forEach(key => {
      if (key.startsWith('file:')) selectedIds.add(key.replace('file:', ''));
    });
    if (selectedIds.size === 0) return;

    try {
      await ElMessageBox.confirm(
        `确定要彻底删除选中的 ${selectedIds.size} 个文件吗？此操作不可撤销。`,
        '确认彻底删除',
        { type: 'warning', confirmButtonText: '彻底删除', cancelButtonText: '取消' }
      );
    } catch {
      return;
    }

    files.value = files.value.filter(f => !selectedIds.has(f.id));
    clearSelection();
    if (selectedIds.has(viewingFileId.value)) {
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
   * 切换选中状态（缺失和已删除文件不可选中）
   */
  function toggleSelect(fileId) {
    const entry = files.value.find(f => f.id === fileId);
    if (!entry || entry.deleted || getMissingOriginalNames(entry).length > 0) return;

    const key = `file:${fileId}`;
    if (selectedItems.value.has(key)) {
      selectedItems.value.delete(key);
    } else {
      selectedItems.value.add(key);
    }
    selectedItems.value = new Set(selectedItems.value);
  }

  function isSelected(fileId) {
    return selectedItems.value.has(`file:${fileId}`);
  }

  function clearSelectionForFile(fileId) {
    const newSet = new Set();
    selectedItems.value.forEach(key => {
      if (!key.includes(fileId)) newSet.add(key);
    });
    selectedItems.value = newSet;
  }

  function clearSelection() {
    selectedItems.value = new Set();
  }

  /**
   * 全选（排除缺失和已删除文件）
   */
  function selectAll() {
    const newSet = new Set();
    files.value.forEach(entry => {
      if (!entry.deleted && getMissingOriginalNames(entry).length === 0) {
        newSet.add(`file:${entry.id}`);
      }
    });
    selectedItems.value = newSet;
  }

  /**
   * 范围选择（排除缺失和已删除文件）
   */
  function selectRange(startFileId, endFileId) {
    const startIdx = files.value.findIndex(f => f.id === startFileId);
    const endIdx = files.value.findIndex(f => f.id === endFileId);
    if (startIdx === -1 || endIdx === -1) return;

    const from = Math.min(startIdx, endIdx);
    const to = Math.max(startIdx, endIdx);

    const newSet = new Set(selectedItems.value);
    for (let i = from; i <= to; i++) {
      const entry = files.value[i];
      if (!entry.deleted && getMissingOriginalNames(entry).length === 0) {
        newSet.add(`file:${entry.id}`);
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
      const selectedIds = [];
      selectedItems.value.forEach(key => {
        if (key.startsWith('file:')) selectedIds.push(key.replace('file:', ''));
      });

      const mergedPages = [];
      const mergedParts = [];
      let firstFileIndex = -1;

      for (const fileId of selectedIds) {
        const entry = files.value.find(f => f.id === fileId);
        if (!entry) continue;

        mergedParts.push(entry.name.replace(/_\d+$/, ''));
        if (firstFileIndex === -1) {
          firstFileIndex = files.value.findIndex(f => f.id === fileId);
        }
        mergedPages.push(...entry.pages);
      }

      const newEntry = {
        id: `entry_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        name: [...new Set(mergedParts)].join('+'),
        deleted: false,
        pages: mergedPages
      };

      files.value = files.value.filter(f => !selectedIds.includes(f.id));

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
   * 渲染页面到Canvas
   */
  async function renderPage(fileId, pageNum, canvas, scale = 0.3) {
    const entry = files.value.find(f => f.id === fileId);
    if (!entry || !canvas) return;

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
   * 渲染文件封面（第一个未删除页面）
   */
  async function renderFileCover(fileId, canvas, scale = 0.2) {
    const entry = files.value.find(f => f.id === fileId);
    if (!entry || !canvas) return;

    const pageRef = entry.pages.find(p => !p.deleted) || entry.pages[0];
    if (!pageRef) return;

    const orig = originals.value.get(pageRef.originalFileId);
    if (!orig || !orig.bytes) return;

    try {
      await renderPageToCanvas(orig.bytes, pageRef.originalPageIndex + 1, canvas, scale);
    } catch (e) {
      console.error('封面渲染失败:', e);
    }
  }

  function updatePageOrder(fileId, newPages) {
    const entry = files.value.find(f => f.id === fileId);
    if (entry) entry.pages = newPages;
  }

  function openFileDetail(fileId) {
    viewingFileId.value = fileId;
  }

  function closeFileDetail() {
    viewingFileId.value = null;
  }

  /**
   * 导出单个文件（跳过已删除条目和已删除页面）
   */
  async function exportFile(fileId) {
    const entry = files.value.find(f => f.id === fileId);
    if (!entry || entry.deleted || getMissingOriginalNames(entry).length > 0) return;

    loading.value = true;
    error.value = null;

    try {
      const PDFDocument = (await import('pdf-lib')).PDFDocument;
      const groups = new Map();
      for (const pageRef of entry.pages) {
        if (pageRef.deleted) continue;
        if (!groups.has(pageRef.originalFileId)) {
          groups.set(pageRef.originalFileId, []);
        }
        groups.get(pageRef.originalFileId).push(pageRef.originalPageIndex);
      }

      if (groups.size === 0) {
        error.value = '没有可导出的页面';
        return;
      }

      const mergedPdf = await PDFDocument.create();
      for (const [origId, pageIndices] of groups) {
        const orig = originals.value.get(origId);
        if (!orig || !orig.bytes) continue;
        const srcDoc = await PDFDocument.load(orig.bytes);
        const copiedPages = await mergedPdf.copyPages(srcDoc, pageIndices);
        copiedPages.forEach(page => mergedPdf.addPage(page));
      }

      downloadPdf(await mergedPdf.save(), `${entry.name}.pdf`);
    } catch (e) {
      error.value = '导出失败: ' + e.message;
      console.error(e);
    } finally {
      loading.value = false;
    }
  }

  /**
   * 导出所有文件（跳过已删除条目）
   */
  async function exportAll() {
    loading.value = true;
    error.value = null;

    try {
      const exportable = files.value.filter(f =>
        !f.deleted && getMissingOriginalNames(f).length === 0
      );

      if (exportable.length === 0) {
        error.value = '没有可导出的文件';
        return;
      }

      const PDFDocument = (await import('pdf-lib')).PDFDocument;

      if (exportable.length > 3) {
        const JSZip = (await import('jszip')).default;
        const zip = new JSZip();

        for (const entry of exportable) {
          const groups = new Map();
          for (const pageRef of entry.pages) {
            if (pageRef.deleted) continue;
            if (!groups.has(pageRef.originalFileId)) {
              groups.set(pageRef.originalFileId, []);
            }
            groups.get(pageRef.originalFileId).push(pageRef.originalPageIndex);
          }

          const mergedPdf = await PDFDocument.create();
          for (const [origId, pageIndices] of groups) {
            const orig = originals.value.get(origId);
            if (!orig || !orig.bytes) continue;
            const srcDoc = await PDFDocument.load(orig.bytes);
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

  function renameFile(fileId, newName) {
    const entry = files.value.find(f => f.id === fileId);
    if (entry) entry.name = newName;
  }

  /**
   * 从 localStorage 恢复元数据
   */
  function initFromStorage() {
    const metadata = loadMetadata();
    if (!metadata) return;

    restoringFiles = true;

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

    files.value = metadata.entries.map(e => ({
      id: e.id,
      name: e.name,
      deleted: e.deleted || false,
      pages: (e.pages || []).map(p => ({
        originalFileId: p.originalFileId,
        originalPageIndex: p.originalPageIndex,
        deleted: p.deleted || false
      }))
    }));

    restoringFiles = false;
  }

  /**
   * 恢复缺失的原始文件
   */
  async function restoreFiles(fileList) {
    restoringFiles = true;
    loading.value = true;
    error.value = null;

    try {
      for (const file of fileList) {
        const fp = createFingerprint(file);
        for (const [, orig] of originals.value) {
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
   */
  function removeMissing() {
    files.value = files.value.filter(f => getMissingOriginalNames(f).length === 0);
    cleanupOrphanedOriginals();
  }

  // 自动保存元数据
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
    toggleFileDelete,
    togglePageDelete,
    copyFile,
    removeSelectedPermanent,
    toggleSelect,
    isSelected,
    clearSelection,
    selectAll,
    selectRange,
    mergeFiles,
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
