/**
 * PDF核心服务层
 * 职责：处理PDF的加载、解析、页面操作、导出等纯业务逻辑
 * 不依赖任何UI框架，可在任何环境中使用
 */
import { PDFDocument } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';

// 使用 CDN 加载 worker，避免服务器 .mjs MIME type 问题
pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.mjs`;

// 缓存pdf.js文档实例，避免重复加载导致ArrayBuffer被转移
let cachedPdfDoc = null;
let cachedPdfBytes = null;

/**
 * 获取或创建pdf.js文档实例（带缓存）
 * @param {Uint8Array} pdfBytes - PDF二进制数据
 * @returns {Promise<Object>} pdf.js文档实例
 */
async function getDocument(pdfBytes) {
  // 检查缓存是否有效
  if (cachedPdfDoc && cachedPdfBytes === pdfBytes) {
    return cachedPdfDoc;
  }

  // 创建新的文档实例
  cachedPdfDoc = await pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise;
  cachedPdfBytes = pdfBytes;
  return cachedPdfDoc;
}

/**
 * 清除文档缓存
 */
export function clearPdfCache() {
  cachedPdfDoc = null;
  cachedPdfBytes = null;
}

/**
 * 加载PDF文件并解析为二进制数据
 * @param {File} file - 用户选择的PDF文件
 * @returns {Promise<Uint8Array>} PDF二进制数据
 */
export async function loadPdfFile(file) {
  const arrayBuffer = await file.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}

/**
 * 获取PDF文档信息（页数等）
 * @param {Uint8Array} pdfBytes - PDF二进制数据
 * @returns {Promise<{numPages: number}>}
 */
export async function getPdfInfo(pdfBytes) {
  const pdfDoc = await getDocument(pdfBytes);
  return {
    numPages: pdfDoc.numPages
  };
}

/**
 * 渲染指定页面到Canvas
 * @param {Uint8Array} pdfBytes - PDF二进制数据
 * @param {number} pageNum - 页码（从1开始）
 * @param {HTMLCanvasElement} canvas - 目标Canvas元素
 * @param {number} scale - 缩放比例，默认0.3
 */
export async function renderPageToCanvas(pdfBytes, pageNum, canvas, scale = 0.3) {
  if (!pdfBytes || !canvas) return;

  const pdfDoc = await getDocument(pdfBytes);
  const page = await pdfDoc.getPage(pageNum);
  const viewport = page.getViewport({ scale });

  const context = canvas.getContext('2d');
  canvas.height = viewport.height;
  canvas.width = viewport.width;

  await page.render({
    canvasContext: context,
    viewport
  }).promise;
}

/**
 * 根据保留的页面索引生成新的PDF
 * @param {Uint8Array} originalBytes - 原始PDF二进制数据
 * @param {number[]} keepIndices - 要保留的页面索引（从0开始）
 * @returns {Promise<Uint8Array>} 新PDF的二进制数据
 */
export async function createNewPdf(originalBytes, keepIndices) {
  if (keepIndices.length === 0) {
    throw new Error('至少需要保留一页');
  }

  const srcDoc = await PDFDocument.load(originalBytes);
  const dstDoc = await PDFDocument.create();

  const copiedPages = await dstDoc.copyPages(srcDoc, keepIndices);
  copiedPages.forEach(page => dstDoc.addPage(page));

  return dstDoc.save();
}

/**
 * 触发浏览器下载PDF文件
 * @param {Uint8Array} pdfBytes - PDF二进制数据
 * @param {string} filename - 下载文件名
 */
export function downloadPdf(pdfBytes, filename = 'edited_output.pdf') {
  const blob = new Blob([pdfBytes], { type: 'application/pdf' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  URL.revokeObjectURL(link.href);
}
