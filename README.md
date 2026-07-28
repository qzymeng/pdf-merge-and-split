# PDF 页面编辑器 · 项目介绍

## 一、项目简介

这是一个**纯前端、纯浏览器端运行**的 PDF 页面编辑工具。所有 PDF 的解析、渲染、页面重组与导出都在用户浏览器本地完成，**不上传任何文件到服务器**，因此天然具备隐私安全的特性。

工具面向"多个 PDF 的页面级重组"这一类日常需求，典型场景包括：

- 把多个 PDF 合并成一个
- 把一个多页 PDF 拆分成多个单页文件
- 删除某些页面后重新导出
- 跨文件挑选页面、重新排序后导出
- 批量导出（超过 3 个文件时自动打包为 zip）

核心设计理念是：**所有编辑操作只是"元数据变换"，不修改原始 PDF 二进制**。合并、拆分、排序、删除都只改变"页面引用关系"，只有在最终导出时才真正从原始字节里提取页面、生成新 PDF。这让操作可逆、可撤销、可持久化。

---

## 二、核心功能

| 功能 | 说明 |
| --- | --- |
| 文件添加 | 点击或拖拽添加 PDF；按文件指纹（文件名 + 大小）去重，重复文件给出轻提示 |
| 堆叠展示 | 多页文件以"堆叠卡片"呈现，单页文件以缩略图呈现 |
| 展开拆分 | 一键把多页文件拆成多个独立单页文件，命名为 `原名_页码` |
| 混合排序 | 单页、多页文件在同一网格内自由拖拽排序，支持多选整体拖动 |
| 多选与范围选择 | 点击多选、`Shift` 范围选择、`Ctrl+A` 全选 |
| 合并 | 选中 ≥2 个文件合并为一个，新文件落在第一个被选文件的位置，文件名用 `+` 拼接并去重 |
| 复制 | 生成独立副本，插入到原文件之后 |
| 软删除 / 硬删除 | 软删除保留排序与恢复能力、不参与导出；硬删除彻底移除并清理无引用原始文件 |
| 详情页页面级编辑 | 进入单个文件查看所有页面，支持页面拖拽排序、单页删除/恢复、单页放大预览 |
| 放大预览 | 弹窗高清渲染，支持缩放滑块，移动端适配横向滚动 |
| 重命名 | 主页文件名、详情页标题均可点击就地编辑 |
| 撤销 / 重做 | `Ctrl+Z` / `Ctrl+Y`（或 `Ctrl+Shift+Z`），最多 50 步 |
| 导出 | 单文件导出；批量导出，>3 个文件自动打包 zip |
| 本地持久化 | 关闭页面后保留编辑结构；重新打开时提示恢复缺失的原始文件 |
| 缺失恢复 | 由于不存二进制，重新打开后需用户重新提供原始文件，按指纹自动回填 |
| 响应式 | 桌面端单行头部、移动端双行头部；移动端提供显式拖拽手柄 |

---

## 三、技术栈

| 类别 | 选型 | 版本 | 用途 |
| --- | --- | --- | --- |
| 框架 | Vue 3 | ^3.5 | 采用 `<script setup>` 组合式 API |
| 构建工具 | Vite | ^8.0 | 开发服务器与打包，`base: '/pdf/'` 部署到子路径 |
| UI 组件库 | Element Plus | ^2.14 | 按钮、弹窗、提示、图标等 |
| 图标 | @element-plus/icons-vue | — | 统一使用 SVG 图标组件，符合"禁用 Emoji 图标"规范 |
| PDF 渲染 | pdfjs-dist | ^4.10 | 解析 PDF、把页面渲染到 Canvas（worker 走 CDN） |
| PDF 生成 | pdf-lib | ^1.17 | 复制页面、组装并导出新 PDF |
| 拖拽排序 | vuedraggable + sortablejs | ^4.1 / ^1.15 | 网格拖拽、多选拖动、滚动跟随 |
| 打包下载 | jszip | ^3.10 | 批量导出时打包为 zip（按需动态 import） |

> 注：`pdfjs-dist` 的 worker 通过 `https://cdn.jsdelivr.net` 加载，规避了服务器 `.mjs` MIME type 的问题。`main.js` 中还为 `Uint8Array.prototype.toHex` 做了兼容 polyfill，避免部分浏览器缺失该 ES2024 提案方法导致 pdfjs 崩溃。

---

## 四、整体架构

项目采用清晰的**分层架构**，UI 与业务逻辑解耦：

```
┌─────────────────────────────────────────────┐
│  视图层 views/                                │
│    PdfEditor.vue（主页）                       │
│    FileDetail.vue（文件详情/页面编辑）          │
├─────────────────────────────────────────────┤
│  组件层 components/                           │
│    AppHeader / FileCard / PageThumbnail       │
│    PdfPreviewDialog / RestoreDialog           │
│    ToastMessage / FileUpload                  │
├─────────────────────────────────────────────┤
│  逻辑层 composables/（组合式函数）             │
│    usePdf（核心状态与操作）                     │
│    useHistory（撤销/重做）                      │
│    useDragScroll（拖拽滚动）                    │
│    useSortable（拖拽封装，备用）                │
├─────────────────────────────────────────────┤
│  服务层 services/                             │
│    pdfService（纯 PDF 业务，不依赖 UI）         │
├─────────────────────────────────────────────┤
│  工具层 utils/                                │
│    persistence（localStorage 元数据持久化）     │
└─────────────────────────────────────────────┘
```

分层职责：

- **服务层 `pdfService.js`**：最底层，纯函数式，不依赖任何 UI 框架，可在任意环境复用。负责加载文件、获取页数、渲染页面到 Canvas、按索引提取页面生成新 PDF、触发下载。内部对 pdf.js 文档实例做了缓存，避免重复加载导致 ArrayBuffer 被转移。
- **逻辑层 `composables/`**：以组合式函数封装状态与业务动作，是视图和服务之间的粘合层。`usePdf` 是核心。
- **组件层 `components/`**：无状态或轻状态的展示组件，通过 props 接收数据、通过 emit 上抛事件。
- **视图层 `views/`**：组装组件、持有页面级状态、协调各 composable。
- **工具层 `utils/`**：`persistence.js` 负责把编辑结构写入/读出 localStorage。

---

## 五、核心数据模型

整个应用围绕两个数据结构运转，二者通过 id 引用关联：

### 1. OriginalFile（原始文件）

存放"真实来源"，以 `Map<id, OriginalFile>` 保存，**不在界面直接展示**：

```
{
  id:          唯一标识
  name:        文件名（去掉 .pdf 后缀）
  fingerprint: { name, size, lastModified }  // 用于恢复时匹配
  numPages:    总页数
  bytes:       PDF 二进制（Uint8Array，可能为 null）
}
```

### 2. FileEntry（文件条目）

界面上的每一个卡片/缩略图，以数组 `files[]` 保存，决定展示与顺序：

```
{
  id:      唯一标识
  name:    展示名称
  deleted: 是否软删除
  pages: [                        // 页面引用数组
    {
      originalFileId:    指向哪个 OriginalFile
      originalPageIndex: 原始 PDF 中的页码索引（从 0 开始）
      deleted:           该页是否软删除
    }
  ]
}
```

### 关键点

- **一个条目可以引用多个原始文件的页面**（合并的结果），也可以只引用一个原始文件的一页（拆分/单页的结果）。
- **所有编辑都是对 `pages` 数组的重组**：排序改数组顺序，合并把多个条目的 pages 拼接，拆分把一个条目按页拆成多个条目，删除只是打 `deleted` 标记。
- `originalPageIndex` 永远指向原始位置、从不改变，这是页面身份的稳定锚点。
- **二进制与元数据分离**：`bytes` 只在内存中存在；持久化只存元数据（见第七章）。

---

## 六、关键模块详解

### usePdf.js —— 核心状态与业务

管理 `originals`、`files`、`selectedItems`、`viewingFileId` 等状态，并对外暴露全部业务动作：

- `addFiles`：读取文件 → 生成指纹 → 按指纹匹配已有原始文件（用于恢复）或作为新文件加入；返回重复文件名列表。
- `toggleExpand`：把多页条目原地拆成多个单页条目，保留删除标记。
- `mergeFiles`：把选中条目的 pages 拼接为新条目，落位到第一个被选条目处，文件名去重拼接。
- `copyFile`：深拷贝 pages 生成副本插入其后。
- `toggleFileDelete` / `togglePageDelete`：软删除标记切换。
- `removeSelectedPermanent`：二次确认后硬删除，并调用 `cleanupOrphanedOriginals` 清理无引用且无字节的原始文件。
- `selectAll` / `selectRange` / `toggleSelect`：选择逻辑，缺失与已删除条目不可选。
- `renderPage` / `renderFileCover`：委托 `pdfService` 把页面/封面画到 Canvas。
- `exportFile` / `exportAll`：跳过删除项导出；`exportAll` 在文件数 >3 时用 jszip 打包。
- `initFromStorage` / `restoreFiles` / `removeMissing`：持久化恢复与缺失处理。
- 通过 `watch([files, originals], …, { deep: true })` **自动保存元数据**。

### useHistory.js —— 撤销/重做

- 维护 `undoStack` / `redoStack`，深拷贝快照，最多 50 步；相同快照不重复入栈。
- 通过 `isInternalChange` 标志避免"恢复动作"本身又被记录成新历史，形成死循环。
- 历史同样落地到 localStorage（`pdf-editor-history`）。
- 在 `PdfEditor.vue` 中，用 `watch(files, …, { deep: true })` 自动把变更推入历史栈（初始化阶段除外）。

### useDragScroll.js —— 拖拽时自动滚动

拖拽到视口上下边缘时按距离比例加速滚动（`MIN_SPEED`→`MAX_SPEED`），并监听 `wheel` 支持拖拽中用滚轮翻页，敏感区随视口高度动态计算。

### persistence.js —— 元数据持久化

- `createFingerprint`：用 `name + size + lastModified` 作为文件指纹。
- `saveMetadata` / `loadMetadata`：v2 格式，**只存元数据不存 bytes**，因此重开页面后需要用户重新提供原始文件来"恢复"。

### 组件层

- **AppHeader.vue**：头部工具栏。桌面端单行、移动端双行两套布局，随选中数/缺失数动态显隐撤销、全选、合并、删除、恢复、导出等按钮。
- **FileCard.vue**：多页文件的堆叠卡片，三层纸张视觉，封面渲染第一未删除页，悬停出操作按钮，支持就地重命名。
- **PageThumbnail.vue**：单页缩略图，支持预览、删除/恢复、复制、重命名，兼作详情页的页面单元。
- **PdfPreviewDialog.vue**：放大预览弹窗，1.5 倍高清渲染 + 缩放滑块，桌面端调弹窗宽度、移动端画布横向滚动。
- **RestoreDialog.vue**：列出缺失原始文件（去重），支持点击/拖拽重新提供文件恢复。
- **ToastMessage.vue**：轻量提示（Teleport 到 body），用于重复文件等反馈。
- **FileUpload.vue**：独立的拖拽/点击上传区（当前主流程走 `PdfEditor` 内置的添加卡片，该组件为通用入口）。

### 视图层

- **PdfEditor.vue**：主页。持有拖拽状态、多选拖动的重排算法（`displayItems` 的 getter/setter）、全局拖放、键盘快捷键，协调 `usePdf` + `useHistory` + `useDragScroll`。
- **FileDetail.vue**：文件详情页。用本地 `localPages` 副本做页面级拖拽排序，通过 `update-pages` 事件回传父级；支持页面删除/恢复、放大预览、标题重命名。

---

## 七、典型工作流

### 添加与去重
拖拽或选择 PDF → 读取字节、解析页数 → 按指纹判断是新文件、重复文件、还是缺失恢复 → 相应地新建条目或回填字节。

### 编辑（全部为元数据操作）
排序（改数组顺序）、合并（拼接 pages）、拆分（按页拆条目）、删除（打标记）、复制（拷贝 pages）—— 原始二进制始终不动。

### 导出（唯一真正读写二进制的环节）
过滤掉软删除的条目与页面 → 用 `pdf-lib` 从对应原始字节里 `copyPages` → 组装新文档 → 单个直接下载 / 多个（>3）打包 zip 下载。

### 持久化与恢复
每次变更自动写入 localStorage（仅元数据）→ 重开页面还原编辑结构 → 因缺少字节，弹出恢复对话框请用户重新提供原始文件 → 按指纹回填。

---

## 八、设计特点与约束

**优点**

- 隐私安全：纯本地处理，文件不出浏览器。
- 无损可逆：编辑只动元数据，配合撤销/重做与自动持久化。
- 分层清晰：服务层纯净可测、可复用；逻辑层用组合式函数聚合。
- 体验完善：多选拖动、范围选择、快捷键、移动端适配、拖拽自动滚动。

**已知约束**

- **刷新后需重新提供原始文件**：为节省存储空间，localStorage 只存元数据不存二进制，因此恢复缺失文件依赖用户重新选择同一文件（按指纹匹配）。
- **worker 依赖 CDN**：pdf.js worker 从公网 CDN 加载，离线或内网环境需自行改为本地打包。
- **大文件/多文件性能**：所有渲染与生成都在主线程/浏览器内存进行，超大 PDF 或大量文件时受设备内存与性能限制。

---

## 九、目录结构

```
pdf编辑/
├── index.html                 入口 HTML
├── vite.config.js             Vite 配置（base: '/pdf/'）
├── package.json               依赖与脚本
├── src/
│   ├── main.js                应用入口，注册 Element Plus、polyfill
│   ├── App.vue                根组件，挂载 PdfEditor
│   ├── style.css              全局样式（拖拽态、重置等）
│   ├── views/
│   │   ├── PdfEditor.vue       主页视图
│   │   └── FileDetail.vue      文件详情/页面编辑视图
│   ├── components/
│   │   ├── AppHeader.vue
│   │   ├── FileCard.vue
│   │   ├── PageThumbnail.vue
│   │   ├── PdfPreviewDialog.vue
│   │   ├── RestoreDialog.vue
│   │   ├── ToastMessage.vue
│   │   └── FileUpload.vue
│   ├── composables/
│   │   ├── usePdf.js           核心状态与业务
│   │   ├── useHistory.js       撤销/重做
│   │   ├── useDragScroll.js    拖拽自动滚动
│   │   └── useSortable.js      拖拽封装（备用）
│   ├── services/
│   │   └── pdfService.js       纯 PDF 业务
│   └── utils/
│       └── persistence.js      localStorage 持久化
└── doc/
    └── 主页排序逻辑说明.md      排序与合并的详细说明
```

---

## 十、运行与构建

```bash
npm install      # 安装依赖
npm run dev      # 启动开发服务器
npm run build    # 生产构建（产物在 dist/）
npm run preview  # 本地预览构建产物
```

> 部署到子路径：`vite.config.js` 中 `base` 设为 `/pdf/`，即应用预期部署在站点的 `/pdf/` 路径下。若部署到根路径或其他路径，需相应调整。



