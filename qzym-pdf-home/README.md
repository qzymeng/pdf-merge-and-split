# qzym PDF 项目官网

这是一个无需构建工具的静态单页官网，用于介绍 `https://qzym.top/pdf/` 的 PDF 页面编辑器。

## 文件结构

```text
qzym-pdf-landing/
├── index.html
├── assets/
│   ├── style.css
│   └── app.js
└── README.md
```

## 部署

把整个目录上传到网站目录即可。页面中的“打开工具”按钮已经指向：

```text
https://qzym.top/pdf/
```

无需 npm、无需打包、没有外部字体或图片依赖。

## 可修改位置

- 页面文案：`index.html`
- 颜色、布局与响应式样式：`assets/style.css` 顶部的 CSS 变量
- 动效、导航和 FAQ 交互：`assets/app.js`

## 设计说明

- 使用真实产品操作台风格的 CSS 界面作为主视觉，不依赖截图。
- 支持桌面、平板和手机。
- 支持系统“减少动态效果”设置。
- 包含基础 SEO、Open Graph 描述和内联 favicon。
