# 圣诞帽工坊

[English](./README.md) · **简体中文**

给人物、宠物和像素头像戴上圣诞帽。图片识别、编辑和导出都在浏览器本地完成，无需上传到服务器，可离线使用。

![圣诞帽工坊页面预览](./preview.png)

## 快速开始

下载并解压项目，用浏览器打开 `index.html` 即可使用，无需安装依赖。界面默认英文，可在右上角切换语言，共支持 15 种。

1. 选择模式，再拖入、粘贴或选择一张图片。
   - **主体戴帽** 自动估算主要人物或动物的头部位置和朝向。识别到像素画时，自动搭配像素帽。
   - **头像贴角** 跳过主体识别，把帽子贴在图片的左上角或右上角。
2. 选择帽子款式，拖动调整位置。用滑块或双指调整大小和角度，双击或轻点两下预览可恢复位置。
3. 点击「下载图片」导出 PNG。若浏览器拦截下载，点击「保存图片」，再长按或右键保存。

**上传带透明区域的图片后**，可在「背景色」中选色，或粘贴 `#1AF`、`#11614C` 等 HEX 色值。点击输入框旁的色块可复用上次的自定义颜色，点击「恢复透明」可移除底色。换图时保留新图原有的背景。

浏览器允许本地存储时，应用会在本机记住界面语言和上次使用的自定义颜色。

**制作 X 头像时**，选择「圆形（X）」可预览圆形裁切效果。导出时会居中裁成正方形 PNG，保留四角。选择「原图比例」可保留完整画面。

支持 PNG、JPEG、WebP、AVIF、GIF 和 BMP。HEIC、HEIF 需要浏览器支持。动图只取静态画面，导出图片长边最多 4096 像素。

## 静态部署

将 [package.json](./package.json) 中 `files` 列出的文件和目录按原结构放到静态站点根目录即可，无需构建或后端服务。请保留 `vendor/` 中的离线模型和许可文件。

## 开发与测试

需要 Node.js 20 或更高版本和本机安装的 Chrome。在项目目录运行以下命令。

```sh
npm ci
npm test
```

`npm ci` 会执行 [prepare.cjs](./prepare.cjs) 重建离线识别脚本。`npm test` 默认使用 Chrome。界面翻译集中在 [i18n.js](./i18n.js)。

要运行完整测试，还需安装 Edge，并下载 Playwright 的 Firefox 和 WebKit 引擎。移动端测试使用 Chromium 模拟触摸操作。

```sh
node node_modules/playwright-core/cli.js install firefox webkit
npm run test:all
```

## 第三方依赖

本地识别使用 [Human](https://github.com/vladmandic/human)、[BlazeFace 和 CenterNet 模型](https://github.com/vladmandic/human/wiki/Models) 及 TensorFlow.js WASM。随附的第三方许可见 [MIT](./vendor/LICENSE.txt) 和 [Apache 2.0](./vendor/Apache-2.0.txt)。
