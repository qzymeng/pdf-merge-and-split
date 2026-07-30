/**
 * PDF编辑器元数据持久化
 * 使用 localStorage 存储原始文件信息和文件条目的页面引用关系
 * 不存储 PDF 二进制数据，恢复时需要用户重新选择文件
 *
 * 数据模型：
 *   OriginalFile（原始文件）：id, name, fingerprint, numPages — 不存储 bytes
 *   FileEntry（文件条目）：id, name, pages[]
 *     PageRef：originalFileId, originalPageIndex, elements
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
 * @param {Map} originals - 原始文件 Map
 * @param {Array} entries - 文件条目列表
 */
export function saveMetadata(originals, entries) {
  const data = {
    version: 3,
    timestamp: Date.now(),
    originals: [...originals.values()].map(o => ({
      id: o.id,
      name: o.name,
      fingerprint: o.fingerprint,
      numPages: o.numPages
    })),
    entries: entries.map(e => ({
      id: e.id,
      name: e.name,
      deleted: e.deleted || false,
      pages: e.pages.map(p => ({
        originalFileId: p.originalFileId,
        originalPageIndex: p.originalPageIndex,
        deleted: p.deleted || false,
        // 页面元素采用归一化坐标；图片以 data URL 保存，刷新页面后仍可继续编辑。
        elements: p.elements || []
      }))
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
 * @returns {Object|null} { version, originals, entries } 或 null
 */
export function loadMetadata() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (!data) return null;

    // v2 没有页面元素，读取后会按空数组兼容；v3 起持久化元素数据。
    if ((data.version === 2 || data.version === 3) && data.originals && data.entries) {
      return data;
    }

    // 不支持的格式，清除
    return null;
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
