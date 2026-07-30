/**
 * PDF核心服务层
 * 职责：处理PDF的加载、解析、页面操作、导出等纯业务逻辑
 * 不依赖任何UI框架，可在任何环境中使用
 */
import { PDFDocument, rgb } from 'pdf-lib';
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
 * 在已经渲染完成的预览画布上绘制页面编辑元素。
 * 编辑工作台本身使用 DOM 覆盖层以保持可拖拽和取色；缩略图与只读预览使用此方法保持展示内容与导出结果一致。
 * @param {HTMLCanvasElement} canvas - 已包含 PDF 页面底图的画布。
 * @param {Array<Object>} elements - 当前页面保存的覆盖元素。
 * @returns {Promise<void>}
 */
export async function drawPageElementsToCanvas(canvas, elements = []) {
  const context = canvas?.getContext('2d');
  if (!context || !canvas.width || !canvas.height) return;

  for (const element of elements) {
    const box = getCanvasElementBox(canvas, element);
    if (box.width <= 0 || box.height <= 0) continue;

    if (element.type === 'mask') {
      context.fillStyle = element.color || '#ffffff';
      context.fillRect(box.x, box.y, box.width, box.height);
    } else if (element.type === 'text' && element.text?.trim()) {
      drawTextToCanvas(context, canvas, element, box);
    } else if (element.type === 'image' && element.src) {
      try {
        const image = await loadCanvasImage(element.src);
        context.drawImage(image, box.x, box.y, box.width, box.height);
      } catch (error) {
        console.warn('预览图片元素失败:', error);
      }
    }
  }
}

function getCanvasElementBox(canvas, element) {
  const width = Math.max(0, Number(element.width) || 0) * canvas.width;
  const height = Math.max(0, Number(element.height) || 0) * canvas.height;

  return {
    x: Math.max(0, Number(element.x) || 0) * canvas.width,
    y: Math.max(0, Number(element.y) || 0) * canvas.height,
    width,
    height
  };
}

function drawTextToCanvas(context, canvas, element, box) {
  const fontSize = Math.max(10, (Number(element.fontSize) || 0.032) * canvas.width);
  const lineHeight = fontSize * 1.35;

  context.save();
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();
  context.font = `500 ${fontSize}px sans-serif`;
  context.fillStyle = element.color || '#111827';
  context.textBaseline = 'top';

  let y = box.y;
  for (const line of wrapText(context, element.text, box.width)) {
    if (y + lineHeight > box.y + box.height) break;
    context.fillText(line, box.x, y);
    y += lineHeight;
  }
  context.restore();
}

function loadCanvasImage(source) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片加载失败'));
    image.src = source;
  });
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
 * 将页面编辑器保存的覆盖元素写入导出 PDF。
 * 元素坐标使用相对于页面宽高的比例，避免预览缩放或不同页面尺寸造成位置偏移。
 * 文字会先用浏览器画布栅格化为 PNG，以便正确导出中文和系统字体；因此新增文字不是原 PDF 的可检索文本。
 * @param {PDFDocument} pdfDoc - 正在生成的目标 PDF 文档。
 * @param {import('pdf-lib').PDFPage} page - 已复制到目标文档的页面。
 * @param {Array<Object>} elements - 当前页面保存的元素列表。
 * @returns {Promise<void>}
 */
export async function drawPageElements(pdfDoc, page, elements = []) {
  for (const element of elements) {
    const box = getElementBox(page, element);
    if (box.width <= 0 || box.height <= 0) continue;

    if (element.type === 'mask') {
      page.drawRectangle({
        ...box,
        color: hexToPdfColor(element.color)
      });
    } else if (element.type === 'text' && element.text?.trim()) {
      await drawTextElement(pdfDoc, page, element, box);
    } else if (element.type === 'image' && element.src) {
      const image = element.src.startsWith('data:image/png')
        ? await pdfDoc.embedPng(element.src)
        : await pdfDoc.embedJpg(element.src);
      page.drawImage(image, box);
    }
  }
}

function getElementBox(page, element) {
  const pageWidth = page.getWidth();
  const pageHeight = page.getHeight();
  const width = Math.max(0, Number(element.width) || 0) * pageWidth;
  const height = Math.max(0, Number(element.height) || 0) * pageHeight;
  const x = Math.max(0, Number(element.x) || 0) * pageWidth;
  const top = Math.max(0, Number(element.y) || 0) * pageHeight;

  return {
    x,
    y: Math.max(0, pageHeight - top - height),
    width,
    height
  };
}

function hexToPdfColor(color) {
  const value = String(color || '#ffffff').replace('#', '');
  const normalized = value.length === 3
    ? value.split('').map(char => char + char).join('')
    : value.padEnd(6, 'f').slice(0, 6);

  return rgb(
    parseInt(normalized.slice(0, 2), 16) / 255,
    parseInt(normalized.slice(2, 4), 16) / 255,
    parseInt(normalized.slice(4, 6), 16) / 255
  );
}

async function drawTextElement(pdfDoc, page, element, box) {
  const outputScale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(box.width * outputScale));
  canvas.height = Math.max(1, Math.ceil(box.height * outputScale));

  const context = canvas.getContext('2d');
  const fontSize = Math.max(10, (Number(element.fontSize) || 0.032) * page.getWidth() * outputScale);
  const lineHeight = fontSize * 1.35;
  context.font = `500 ${fontSize}px sans-serif`;
  context.fillStyle = element.color || '#111827';
  context.textBaseline = 'top';

  let y = 0;
  for (const line of wrapText(context, element.text, canvas.width)) {
    if (y + lineHeight > canvas.height) break;
    context.fillText(line, 0, y);
    y += lineHeight;
  }

  const image = await pdfDoc.embedPng(canvas.toDataURL('image/png'));
  page.drawImage(image, box);
}

function wrapText(context, text, maxWidth) {
  const lines = [];
  for (const paragraph of String(text).split('\n')) {
    let line = '';
    for (const character of paragraph) {
      const candidate = line + character;
      if (line && context.measureText(candidate).width > maxWidth) {
        lines.push(line);
        line = character;
      } else {
        line = candidate;
      }
    }
    lines.push(line || ' ');
  }
  return lines;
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
