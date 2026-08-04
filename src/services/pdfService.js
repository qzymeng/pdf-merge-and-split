/**
 * PDF核心服务层
 * 职责：处理PDF的加载、解析、页面操作、导出等纯业务逻辑
 * 不依赖任何UI框架，可在任何环境中使用
 */
import { PDFDocument, rgb } from 'pdf-lib';
import * as pdfjsLib from 'pdfjs-dist';
// worker 通过 Vite ?url 打包为本地资源，与页面同源加载，避免 CDN 被墙导致的加载缓慢
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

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
 * 读取可直接提取的横排 PDF 文本，并按同一行归并为编辑块。
 * 该能力面向 Word、WPS 和浏览器生成的常见办公 PDF；扫描件、转曲文字、竖排文字及旋转页会返回空结果。
 * @param {Uint8Array} pdfBytes - PDF 二进制数据。
 * @param {number} pageNum - 页码（从 1 开始）。
 * @returns {Promise<Array<Object>>} 坐标归一化后的文本块。
 */
export async function getPageTextBlocks(pdfBytes, pageNum) {
  if (!pdfBytes || !pageNum) return [];

  const pdfDoc = await getDocument(pdfBytes);
  const page = await pdfDoc.getPage(pageNum);
  if (page.rotate % 180 !== 0) return [];

  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const textStyles = textContent.styles || {};
  const runs = [];

  for (const item of textContent.items) {
    if (!('str' in item) || !item.str?.trim() || item.dir === 'ttb') continue;

    const [left, baseline] = viewport.convertToViewportPoint(item.transform[4], item.transform[5]);
    const fontSize = Math.max(6, Math.hypot(item.transform[2], item.transform[3]));
    const height = Math.max(fontSize * 1.25, Number(item.height) || 0);
    const angle = Math.atan2(item.transform[1], item.transform[0]);
    if (Math.abs(angle) > 0.01) continue;
    const sourceStyle = textStyles[item.fontName] || {};
    const fontFamily = resolvePdfFontFamily(sourceStyle.fontFamily, item.fontName);
    const fontWeight = resolvePdfFontWeight(sourceStyle.fontFamily, item.fontName);

    runs.push({
      text: item.str,
      x: left / viewport.width,
      y: Math.max(0, baseline - fontSize) / viewport.height,
      // 部分 PDF 文字项没有提供有效宽度。此时按字符数估算，避免编辑框退化为极窄宽度并被错误换行。
      width: Math.max(
        fontSize * 0.5,
        Number(item.width) || fontSize * Math.max(1, [...item.str].length) * 0.9
      ) / viewport.width,
      height: height / viewport.height,
      fontSize: fontSize / viewport.width,
      lineHeight: height / fontSize,
      fontFamily,
      fontWeight
    });
  }

  return mergeTextRuns(runs);
}

/**
 * 提取当前 PDF 页面内嵌的位图图片，供编辑器作为可编辑图片元素浮层展示。
 * 通过遍历页面操作符列表定位 paintImageXObject，并跟踪图形状态矩阵还原每张图片在页面上的位置与尺寸。
 * 仅处理真实位图（有 bitmap 或 RGB/RGBA 像素数据），跳过用于文字/矢量描边的图像蒙版（paintImageMaskXObject）。
 * @param {Uint8Array} pdfBytes - PDF 二进制数据。
 * @param {number} pageNum - 页码（从 1 开始）。
 * @returns {Promise<Array<Object>>} 每项含 { src, x, y, width, height }，坐标为 0-1 归一化相对页面尺寸。
 */
export async function getPageImages(pdfBytes, pageNum) {
  if (!pdfBytes || !pageNum) return [];

  const pdfDoc = await getDocument(pdfBytes);
  const page = await pdfDoc.getPage(pageNum);
  const viewport = page.getViewport({ scale: 1 });
  const pageWidth = viewport.width;
  const pageHeight = viewport.height;
  const opList = await page.getOperatorList();
  const { fnArray, argsArray } = opList;

  // 图形状态矩阵栈：PDF 图片以单位正方形 [0,1]×[0,1] 定义，实际位置由当前变换矩阵决定。
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const images = [];

  for (let i = 0; i < fnArray.length; i += 1) {
    const fn = fnArray[i];
    if (fn === pdfjsLib.OPS.save) {
      stack.push(ctm.slice());
    } else if (fn === pdfjsLib.OPS.restore) {
      ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    } else if (fn === pdfjsLib.OPS.transform) {
      ctm = multiplyMatrix(ctm, argsArray[i]);
    } else if (fn === pdfjsLib.OPS.paintImageXObject) {
      const src = await extractImageDataUrl(page, argsArray[i][0]);
      if (!src) continue;
      const bounds = matrixToRelativeBounds(ctm, pageWidth, pageHeight);
      if (bounds) images.push({ src, ...bounds });
    }
  }

  return images;
}

/**
 * 组合两个 PDF 变换矩阵，返回等价于“先应用 second 再应用 first”的复合矩阵。
 * @param {number[]} first - 当前 CTM [a,b,c,d,e,f]。
 * @param {number[]} second - 新的变换矩阵。
 * @returns {number[]} 复合后的矩阵。
 */
function multiplyMatrix(first, second) {
  const [a1, b1, c1, d1, e1, f1] = first;
  const [a2, b2, c2, d2, e2, f2] = second;
  return [
    a1 * a2 + c1 * b2,
    b1 * a2 + d1 * b2,
    a1 * c2 + c1 * d2,
    b1 * c2 + d1 * d2,
    a1 * e2 + c1 * f2 + e1,
    b1 * e2 + d1 * f2 + f1
  ];
}

/**
 * 将图片单位正方形经变换矩阵映射后的包围盒转换为页面相对坐标。
 * PDF 坐标系原点在左下且 y 向上，需翻转为页面自上而下的相对坐标。
 * @param {number[]} ctm - 当前变换矩阵。
 * @param {number} pageWidth - 页面宽度（点）。
 * @param {number} pageHeight - 页面高度（点）。
 * @returns {{x:number,y:number,width:number,height:number}|null} 归一化边界，尺寸过小则返回 null。
 */
function matrixToRelativeBounds(ctm, pageWidth, pageHeight) {
  const [a, b, c, d, e, f] = ctm;
  const corners = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [
    a * x + c * y + e,
    b * x + d * y + f
  ]);
  const xs = corners.map(point => point[0]);
  const ys = corners.map(point => point[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const width = (maxX - minX) / pageWidth;
  const height = (maxY - minY) / pageHeight;
  // 过滤退化或极小的图片（如 1px 占位、装饰线），避免生成难以操作的元素。
  if (width < 0.01 || height < 0.01) return null;

  return {
    x: clampCanvasValue(minX / pageWidth, 0, 1),
    y: clampCanvasValue(1 - maxY / pageHeight, 0, 1),
    width: Math.min(width, 1),
    height: Math.min(height, 1)
  };
}

/**
 * 从 pdf.js 页面对象存储中取出图片并栅格化为 PNG dataURL。
 * pdf.js 4.x 主线程通常以 ImageBitmap 返回；无 bitmap 时回退处理 RGBA/RGB 原始像素。
 * @param {import('pdfjs-dist').PDFPageProxy} page - 当前页面代理。
 * @param {string} objId - 图片对象 ID。
 * @returns {Promise<string|null>} PNG dataURL，无法解析则返回 null。
 */
async function extractImageDataUrl(page, objId) {
  try {
    const image = await resolvePageObject(page, objId);
    if (!image || !image.width || !image.height) return null;

    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const context = canvas.getContext('2d');

    if (image.bitmap) {
      context.drawImage(image.bitmap, 0, 0);
    } else if (image.data) {
      const imageData = context.createImageData(image.width, image.height);
      if (!fillImageData(imageData.data, image)) return null;
      context.putImageData(imageData, 0, 0);
    } else {
      return null;
    }

    return canvas.toDataURL('image/png');
  } catch (error) {
    console.warn('提取页面图片失败:', error);
    return null;
  }
}

/**
 * 以回调形式安全读取 pdf.js 对象存储；对象未就绪时等待其解析。
 * @param {import('pdfjs-dist').PDFPageProxy} page - 页面代理。
 * @param {string} objId - 对象 ID，g_ 前缀走公共存储。
 * @returns {Promise<Object|null>}
 */
function resolvePageObject(page, objId) {
  return new Promise(resolve => {
    try {
      const store = objId.startsWith('g_') ? page.commonObjs : page.objs;
      store.get(objId, resolve);
    } catch (error) {
      resolve(null);
    }
  });
}

/**
 * 将 pdf.js 图片原始像素按其色彩类型填入 RGBA 缓冲区。
 * @param {Uint8ClampedArray} target - 目标 RGBA 缓冲（长度 = w*h*4）。
 * @param {Object} image - pdf.js 图片对象，含 data、kind、width、height。
 * @returns {boolean} 是否成功填充。
 */
function fillImageData(target, image) {
  const { data, width, height, kind } = image;
  const pixels = width * height;

  if (kind === pdfjsLib.ImageKind.RGBA_32BPP) {
    target.set(data.subarray(0, pixels * 4));
    return true;
  }
  if (kind === pdfjsLib.ImageKind.RGB_24BPP) {
    for (let i = 0; i < pixels; i += 1) {
      target[i * 4] = data[i * 3];
      target[i * 4 + 1] = data[i * 3 + 1];
      target[i * 4 + 2] = data[i * 3 + 2];
      target[i * 4 + 3] = 255;
    }
    return true;
  }
  // 其余色彩类型（如 1bpp 灰度）在主线程较少出现，暂不还原，交由背景保留原图。
  return false;
}

function mergeTextRuns(runs) {
  const blocks = [];

  for (const run of runs) {
    const previous = blocks[blocks.length - 1];
    const sameLine = previous
      && Math.abs(previous.y - run.y) <= Math.max(previous.height, run.height) * 0.45
      && Math.abs(previous.fontSize - run.fontSize) <= Math.max(previous.fontSize, run.fontSize) * 0.35
      && previous.fontFamily === run.fontFamily
      && previous.fontWeight === run.fontWeight;
    const gap = sameLine ? run.x - (previous.x + previous.width) : 0;

    if (sameLine && gap >= -run.fontSize * 0.3 && gap <= run.fontSize * 3) {
      const needsSpace = gap > run.fontSize * 0.55 && !isCjk(previous.text.at(-1)) && !isCjk(run.text[0]);
      previous.text += `${needsSpace ? ' ' : ''}${run.text}`;
      previous.width = Math.max(previous.width, run.x + run.width - previous.x);
      previous.height = Math.max(previous.height, run.height);
      continue;
    }

    blocks.push({
      ...run,
      y: Math.min(run.y, 1 - run.height),
      width: Math.min(run.width, 1 - run.x),
      height: Math.min(run.height, 1 - run.y)
    });
  }

  return blocks.filter(block => block.width > 0 && block.height > 0);
}

function isCjk(character) {
  return /[\u3400-\u9fff\uf900-\ufaff]/.test(character || '');
}

function resolvePdfFontFamily(fontFamily, fontName) {
  const source = `${fontFamily || ''} ${fontName || ''}`.toLowerCase();
  if (/yahei|microsoft.*hei/.test(source)) return 'Microsoft YaHei';
  if (/simsun|songti|sim.*sun/.test(source)) return 'SimSun';
  if (/kaiti|kai.*ti/.test(source)) return 'KaiTi';
  if (/fangsong|fang.*song/.test(source)) return 'FangSong';
  if (/times/.test(source)) return 'Times New Roman';
  if (/georgia/.test(source)) return 'Georgia';
  if (/courier|mono/.test(source)) return 'Courier New';
  if (/arial|helvetica/.test(source)) return 'Arial';
  if (/serif/.test(source) && !/sans/.test(source)) return 'Times New Roman';
  return 'Arial';
}

function resolvePdfFontWeight(fontFamily, fontName) {
  const source = `${fontFamily || ''} ${fontName || ''}`.toLowerCase();
  if (/black|heavy|extrabold|ultrabold/.test(source)) return 800;
  if (/semibold|demibold/.test(source)) return 600;
  if (/bold/.test(source)) return 700;
  if (/light|thin/.test(source)) return 300;
  if (/medium/.test(source)) return 500;
  return 400;
}

/**
 * 从已渲染的 PDF 画布中估算文字前景色与原区域背景色。
 * PDF.js 文本项不会提供颜色；此方法以文字块边缘的主色作为背景，再选择块内对比度最高的主色作为文字色。
 * @param {HTMLCanvasElement} canvas - 已完成 PDF 页面渲染的画布。
 * @param {Array<Object>} blocks - 归一化文字块。
 * @returns {Array<Object>} 附带 color 与 backgroundColor 的文字块。
 */
export function inferTextBlockColors(canvas, blocks = []) {
  const context = canvas?.getContext('2d');
  if (!context || !canvas.width || !canvas.height) return blocks;

  return blocks.map(block => ({
    ...block,
    ...inferBlockColors(context, canvas, block)
  }));
}

function inferBlockColors(context, canvas, block) {
  try {
    const x = clampCanvasValue(Math.floor(block.x * canvas.width), 0, canvas.width - 1);
    const y = clampCanvasValue(Math.floor(block.y * canvas.height), 0, canvas.height - 1);
    const width = clampCanvasValue(Math.ceil(block.width * canvas.width), 1, canvas.width - x);
    const height = clampCanvasValue(Math.ceil(block.height * canvas.height), 1, canvas.height - y);
    const imageData = context.getImageData(x, y, width, height).data;
    const backgroundColor = findEdgeColor(imageData, width, height);
    const color = findTextColor(imageData, width, height, backgroundColor);
    return { color, backgroundColor };
  } catch (error) {
    return { color: '#111827', backgroundColor: '#ffffff' };
  }
}

function findEdgeColor(data, width, height) {
  const buckets = new Map();
  const step = Math.max(1, Math.floor(Math.max(width, height) / 40));
  const addPixel = (x, y) => addColorBucket(buckets, data, (y * width + x) * 4);

  for (let x = 0; x < width; x += step) {
    addPixel(x, 0);
    addPixel(x, height - 1);
  }
  for (let y = 0; y < height; y += step) {
    addPixel(0, y);
    addPixel(width - 1, y);
  }

  return getDominantColor(buckets, '#ffffff');
}

function findTextColor(data, width, height, backgroundColor) {
  const buckets = new Map();
  const pixelStep = width * height > 12_000 ? 2 : 1;
  for (let y = 0; y < height; y += pixelStep) {
    for (let x = 0; x < width; x += pixelStep) {
      addColorBucket(buckets, data, (y * width + x) * 4);
    }
  }

  const background = hexToRgb(backgroundColor);
  let best = null;
  for (const bucket of buckets.values()) {
    const distance = colorDistance(bucket, background);
    if (distance < 28) continue;
    const score = bucket.count * distance * distance;
    if (!best || score > best.score) best = { ...bucket, score };
  }
  return best ? rgbToHex(best) : '#111827';
}

function addColorBucket(buckets, data, index) {
  if (data[index + 3] < 200) return;
  const red = Math.floor(data[index] / 16) * 16;
  const green = Math.floor(data[index + 1] / 16) * 16;
  const blue = Math.floor(data[index + 2] / 16) * 16;
  const key = `${red},${green},${blue}`;
  const bucket = buckets.get(key) || { red: 0, green: 0, blue: 0, count: 0 };
  bucket.red += data[index];
  bucket.green += data[index + 1];
  bucket.blue += data[index + 2];
  bucket.count += 1;
  buckets.set(key, bucket);
}

function getDominantColor(buckets, fallback) {
  let dominant = null;
  for (const bucket of buckets.values()) {
    if (!dominant || bucket.count > dominant.count) dominant = bucket;
  }
  return dominant ? rgbToHex(dominant) : fallback;
}

function rgbToHex(color) {
  return `#${['red', 'green', 'blue'].map(key => Math.round(color[key] / color.count).toString(16).padStart(2, '0')).join('')}`;
}

function hexToRgb(color) {
  const normalized = String(color || '#ffffff').replace('#', '').padEnd(6, 'f').slice(0, 6);
  return {
    red: parseInt(normalized.slice(0, 2), 16),
    green: parseInt(normalized.slice(2, 4), 16),
    blue: parseInt(normalized.slice(4, 6), 16)
  };
}

function colorDistance(first, second) {
  const red = first.red / first.count - second.red;
  const green = first.green / first.count - second.green;
  const blue = first.blue / first.count - second.blue;
  return Math.hypot(red, green, blue);
}

function clampCanvasValue(value, min, max) {
  return Math.min(Math.max(value, min), max);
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
    } else if (element.type === 'text') {
      if (element.sourceTextId) {
        const originalBox = getCanvasElementBox(canvas, element.originalBounds || element);
        context.fillStyle = element.backgroundColor || '#ffffff';
        context.fillRect(originalBox.x, originalBox.y, originalBox.width, originalBox.height);
      }
      if (!element.deleted && element.text?.trim()) drawTextToCanvas(context, canvas, element, box);
    } else if (element.type === 'image') {
      // 原图被移动/缩放/删除后，先用遮挡色盖住底图上的原始位置，避免重影。
      if (element.sourceImageId) {
        const originalBox = getCanvasElementBox(canvas, element.originalBounds || element);
        context.fillStyle = element.backgroundColor || '#ffffff';
        context.fillRect(originalBox.x, originalBox.y, originalBox.width, originalBox.height);
      }
      if (!element.deleted && element.src) {
        try {
          const image = await loadCanvasImage(element.src);
          context.drawImage(image, box.x, box.y, box.width, box.height);
        } catch (error) {
          console.warn('预览图片元素失败:', error);
        }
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
  const lineHeight = fontSize * getLineHeight(element);
  const textAlign = element.textAlign || 'left';

  context.save();
  context.beginPath();
  context.rect(box.x, box.y, box.width, box.height);
  context.clip();
  context.font = `${getFontWeight(element)} ${fontSize}px ${element.fontFamily || 'Arial'}`;
  context.fillStyle = element.color || '#111827';
  // 与编辑页 CSS line-height 对齐：每行文字在自身行框内垂直居中（上下各留半行距），
  // 而非贴行框顶部绘制。用 middle 基线 + 行框中心，避免预览/导出时文字整体上移被截断。
  context.textBaseline = 'middle';
  context.textAlign = textAlign;

  let lineTop = box.y;
  for (const line of wrapText(context, element.text, box.width)) {
    if (lineTop + lineHeight > box.y + box.height) break;
    context.fillText(line, getTextStartX(box, textAlign), lineTop + lineHeight / 2);
    lineTop += lineHeight;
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
    } else if (element.type === 'text') {
      if (element.sourceTextId) {
        page.drawRectangle({
          ...getElementBox(page, element.originalBounds || element),
          color: hexToPdfColor(element.backgroundColor)
        });
      }
      if (!element.deleted && element.text?.trim()) await drawTextElement(pdfDoc, page, element, box);
    } else if (element.type === 'image' && element.src) {
      // 原图被移动/缩放/删除时，先用遮挡色盖住底图上的原始位置，避免导出后出现两张图片。
      if (element.sourceImageId) {
        page.drawRectangle({
          ...getElementBox(page, element.originalBounds || element),
          color: hexToPdfColor(element.backgroundColor)
        });
      }
      if (element.deleted) continue;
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
  const lineHeight = fontSize * getLineHeight(element);
  const textAlign = element.textAlign || 'left';
  context.font = `${getFontWeight(element)} ${fontSize}px ${element.fontFamily || 'Arial'}`;
  context.fillStyle = element.color || '#111827';
  // 与编辑页 CSS line-height 对齐：每行在自身行框内垂直居中绘制，避免导出文字整体上移被截断。
  context.textBaseline = 'middle';
  context.textAlign = textAlign;

  let lineTop = 0;
  for (const line of wrapText(context, element.text, canvas.width)) {
    if (lineTop + lineHeight > canvas.height) break;
    context.fillText(line, getTextStartX({ x: 0, width: canvas.width }, textAlign), lineTop + lineHeight / 2);
    lineTop += lineHeight;
  }

  const image = await pdfDoc.embedPng(canvas.toDataURL('image/png'));
  page.drawImage(image, box);
}

function getTextStartX(box, textAlign) {
  if (textAlign === 'center') return box.x + box.width / 2;
  if (textAlign === 'right') return box.x + box.width;
  return box.x;
}

function getFontWeight(element) {
  const fontWeight = Number(element.fontWeight);
  return [300, 400, 500, 600, 700, 800].includes(fontWeight) ? fontWeight : 400;
}

function getLineHeight(element) {
  const lineHeight = Number(element.lineHeight);
  return lineHeight >= 1 && lineHeight <= 2 ? lineHeight : 1.35;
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
