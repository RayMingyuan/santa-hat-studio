# Santa Hat Studio

**English** · [简体中文](./README.zh-CN.md)

Add a Santa hat to a portrait, a pet photo, or a pixel art avatar. Detection, editing, and export all run in your browser. Your images stay on your device, and the app works offline.

![Santa Hat Studio preview](./preview.png)

## Quick start

Download and extract the project, then open `index.html` in your browser. No installation is required. The interface defaults to English. Use the menu in the top-right corner to choose from 15 languages.

1. Choose a mode, then drop, paste, or select an image.
   - **Fit to head** estimates the head position and facing direction of the main person or animal. It automatically matches pixel art with a pixelated hat.
   - **Corner hat** skips detection and places the hat in the top-left or top-right corner.
2. Pick a hat style and drag it into place. Use the sliders or a two-finger gesture to resize and rotate it. Double-click or double-tap the preview to reset the position.
3. Click **Download PNG**. If your browser blocks the download, choose **Save image**, then long-press or right-click the image to save it.

**For transparent images**, choose a color under **Background** or paste a hex code such as `#1AF` or `#11614C`. The swatch beside the hex field recalls your last custom color. Select **Restore transparency** to remove the fill. Each new image keeps its original background.

When local storage is available, the app remembers your language and last custom color on this device.

**For X profile pictures**, choose **Circle (X)** to preview the circular crop. The exported PNG is a centered square with all four corners intact. Choose **Original** to keep the full image.

Supported formats include PNG, JPEG, WebP, AVIF, GIF, and BMP. HEIC and HEIF require browser support. Animated images export as a single frame. The longest side of the exported PNG is limited to 4096 pixels.

## Static deployment

Copy the files and directories listed under `files` in [package.json](./package.json) to your static site's root, preserving the directory structure. Include the offline model bundle and license files in `vendor/`. No build step or backend is required.

## Development and testing

Install Node.js 20 or later and Google Chrome. From the project directory, run

```sh
npm ci
npm test
```

`npm ci` runs [prepare.cjs](./prepare.cjs) to rebuild the offline detection bundle. `npm test` uses Chrome by default. Interface translations are in [i18n.js](./i18n.js).

For the full test suite, install Microsoft Edge and use the commands below to download Playwright's Firefox and WebKit engines and run all tests. Mobile tests simulate touch input in Chromium.

```sh
node node_modules/playwright-core/cli.js install firefox webkit
npm run test:all
```

## Third-party dependencies

Local detection uses [Human](https://github.com/vladmandic/human), the [BlazeFace and CenterNet models](https://github.com/vladmandic/human/wiki/Models), and TensorFlow.js WASM. See the bundled third-party licenses for [MIT](./vendor/LICENSE.txt) and [Apache 2.0](./vendor/Apache-2.0.txt).
