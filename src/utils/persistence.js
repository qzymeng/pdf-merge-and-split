/**
 * PDF编辑器元数据持久化
 * 使用 localStorage 存储文件名、排序、页面状态等元数据
 * 不存储 PDF 二进制数据，恢复时需要用户重新选择文件
 */

const STORAGE_KEY = 'pdf-editor-metadata';

/**
 * 生成文件指纹，用于恢复时匹配文件
 * @param {File} file - 用户选择的文件对象
 * @returns {{ name: string, size: number, lastModified: number }}
 */
export function createFingerprint(file) {
  return {
    name: file.name,
    size: file.size,
    lastModified: file.lastModified
  };
}

/**
 * 保存元数据到 localStorage
 * @param {Array} files - 文件列表
 */
export function saveMetadata(files) {
  const data = {
    version: 1,
    timestamp: Date.now(),
    files: files.map(file => ({
      id: file.id,
      name: file.name,
      numPages: file.numPages,
      pages: file.pages.map(p => ({
        originalIndex: p.originalIndex,
        pageNum: p.pageNum,
        isDeleted: p.isDeleted
      })),
      fingerprint: file.fingerprint || null
    }))
  };

  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.warn('保存元数据失败:', e);
  }
}

/**
 * 从 localStorage 加载元数据
 * @returns {Object|null} { version, timestamp, files } 或 null
 */
export function loadMetadata() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data || !data.files || !Array.isArray(data.files)) return null;
    return data;
  } catch (e) {
    console.warn('加载元数据失败:', e);
    return null;
  }
}

/**
 * 清除持久化的元数据
 */
export function clearMetadata() {
  localStorage.removeItem(STORAGE_KEY);
}
