const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium, firefox, webkit } = require('playwright-core');
const flags = process.argv.slice(2);
const target = flags[0]?.startsWith('--') ? flags.shift().slice(2) : 'chrome';
const appURL = pathToFileURL(path.join(__dirname, 'index.html')).href;

// 比较解码后的颜色和透明度，忽略浏览器 PNG 压缩和元数据差异。
async function checkPNG(page, data) {
  assert.equal(data.toString('ascii', 1, 4), 'PNG');
  assert(await page.evaluate(async base64 => {
    const img = await decodeImage('data:image/png;base64,' + base64);
    const { width, height } = editor.view;
    if (img.naturalWidth !== width || img.naturalHeight !== height) return false;
    const canvas = scaledCanvas(width, height, 4096);
    const g = canvas.getContext('2d', { willReadFrequently: true });
    paintOutput(g);
    const pixels = g.getImageData(0, 0, width, height).data;
    g.resetTransform();
    g.clearRect(0, 0, width, height);
    g.drawImage(img, 0, 0);
    const decoded = g.getImageData(0, 0, width, height).data;
    releaseCanvas(canvas);
    for (let i = 0; i < pixels.length; i += 4) {
      if (Math.abs(decoded[i+3] - pixels[i+3]) > 1) return false;
      for (let j = i; j < i + 3; j++)
        if (Math.abs(decoded[j] - pixels[j]) * pixels[i+3] > 510) return false;
    }
    return true;
  }, data.toString('base64')), 'PNG pixels or dimensions differ from the composition');
}

async function checkLanguageLayout(page) {
  assert(await page.evaluate(() => {
    const icon = document.querySelector('.language svg').getBoundingClientRect();
    const select = document.querySelector('#language');
    const box = select.getBoundingClientRect();
    const style = getComputedStyle(select);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = style.font;
    const textWidth = ctx.measureText(select.selectedOptions[0].text).width;
    const available = select.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return icon.width > 0 && icon.right + 4 <= box.left && textWidth <= available + 1 &&
      box.right <= innerWidth && document.documentElement.scrollWidth <= innerWidth;
  }), 'Language selector overlaps the globe, clips text or exceeds the viewport');
}

async function test(page) {
  const errors = [],
    external = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) external.push(r.url());
  });
  await page.goto(appURL);
  const repo = page.locator('footer a');
  assert.equal(await repo.getAttribute('href'), 'https://github.com/RayMingyuan/santa-hat-studio/');
  assert.equal(await repo.getAttribute('target'), '_blank');
  assert.match(await repo.getAttribute('rel'), /\bnoopener\b/);
  assert.equal(await page.locator('html').getAttribute('lang'), 'en');
  assert.equal(await page.locator('#language').inputValue(), 'en');
  assert.equal(await page.title(), 'Santa Hat Studio · Avatar Maker');
  await page.evaluate(() => localStorage.setItem('christmas-hat.', 'ja'));
  await page.reload();
  assert.equal(await page.evaluate(() => localStorage.getItem('santa-hat-studio.language')), 'ja');
  await page.evaluate(() => localStorage.removeItem('christmas-hat.'));
  await page.selectOption('#language', 'zh-CN');
  await page.reload();
  assert.equal(await page.locator('#language').inputValue(), 'zh-CN');
  await page.evaluate(() => localStorage.setItem(languageKey, 'unknown'));
  await page.reload();
  assert.equal(await page.locator('#language').inputValue(), 'en');
  await page.setViewportSize({ width: 320, height: 740 });
  const languages = await page.locator('#language option').evaluateAll(options => options.map(o => o.value));
  assert.equal(new Set(languages).size, 15);
  for (const language of languages) {
    await page.selectOption('#language', language);
    assert.equal(await page.locator('html').getAttribute('lang'), language);
    await checkLanguageLayout(page);
    assert(await page.evaluate(() => {
      const dict = translations[locale];
      return Object.keys(translations.en).every(key => dict[key]) &&
        [...document.querySelectorAll('[data-i18n]')].every(el => el.textContent === dict[el.dataset.i18n]) &&
        [...document.querySelectorAll('[data-label]')].every(el => el.getAttribute('aria-label') === dict[el.dataset.label]);
    }), language);
    await page.click('#help');
    assert(await page.isVisible('#helpDialog'));
    await page.click('#helpDialog button');
  }
  await page.selectOption('#language', 'en');
  await page.reload();
  assert.equal(await page.locator('#language').inputValue(), 'en');
  assert.equal(await page.title(), 'Santa Hat Studio · Avatar Maker');
  for (const width of [375, 820, 1366]) {
    await page.setViewportSize({ width, height: 800 });
    await checkLanguageLayout(page);
  }
  const preview = () => page.evaluate(() => {
    const { width, height } = editor.view;
    const canvas = scaledCanvas(width, height, 480);
    // 固定像素读取路径，避免浏览器在多次导出后切换缩放采样方式。
    const g = canvas.getContext('2d', { willReadFrequently: true });
    paintOutput(g);
    const pixels = g.getImageData(0, 0, canvas.width, canvas.height).data;
    releaseCanvas(canvas);
    let hash = 0;
    for (const channel of pixels) hash = (Math.imul(hash, 31) + channel) | 0;
    return hash;
  });
  assert(await page.evaluate(() => hatCache.size === 1 && [...hatCache.values()][0].width < 100));
  const initial = await preview();
  await page.locator('#compare').hover();
  await page.mouse.down();
  assert.equal(await page.locator('#photo').evaluate(el => el.style.opacity), '0');
  await page.mouse.up();
  assert.equal(await page.locator('#photo').evaluate(el => el.style.opacity), '1');
  assert.equal(await preview(), initial);
  await page.click('#style [data-value=classic]');
  await page.click('#side [data-value=right]');
  await page.locator('#size').press('ArrowRight');
  await page.locator('#angle').press('ArrowLeft');
  await page.locator('#photo').hover();
  await page.mouse.down();
  await page.mouse.move(300, 350);
  await page.mouse.up();
  assert(await page.evaluate(() => editor.settings.size === 101 && editor.settings.angle === -1 && editor.settings.offsets[editor.shape].dx !== 0));
  const headPreview = await preview();
  assert(await page.isHidden('#placement'));
  await page.click('#mode [data-value=corner]');
  assert(await page.isVisible('#placement'));
  assert(await page.isHidden('#headHint'));
  assert(await page.evaluate(() => editor.settings.size === 100 && editor.settings.offsets[editor.shape].dx === 0 && editor.settings.style === 'auto'));
  await page.click('#placement [data-value=right]');
  await page.click('#style [data-value=night]');
  await page.locator('#size').press('ArrowLeft');
  const cornerPreview = await preview();
  assert.equal(await page.textContent('#panelTitle'), 'Corner settings');
  await page.selectOption('#language', 'ja');
  assert.equal(await page.textContent('#panelTitle'), '角飾りの設定');
  assert.equal(await preview(), cornerPreview);
  const exportEvent = page.waitForEvent('download');
  await page.click('#save');
  const localized = await exportEvent;
  assert.equal(localized.suggestedFilename(), '柴犬-サンタ帽.png');
  await checkPNG(page, fs.readFileSync(await localized.path()));
  await page.click('#mode [data-value=head]');
  assert.equal(await preview(), headPreview);
  assert(await page.isHidden('#placement'));
  await page.click('#restore');
  assert.equal(await preview(), initial);
  await page.click('#mode [data-value=corner]');
  assert.equal(await preview(), cornerPreview);
  assert(await page.evaluate(() => editor.fit.corner === 'right' && editor.settings.style === 'night'));
  await page.click('#mode [data-value=head]');
  assert.equal(await preview(), initial);

  async function checkStyles() {
    const original = await preview();
    const previews = new Set([original]);
    for (const style of ['elf', 'snow', 'deer', 'bow', 'night']) {
      await page.click('#style [data-value=' + style + ']');
      const image = await preview();
      assert(!previews.has(image), style);
      previews.add(image);
      await page.click('#side [data-value=right]');
      assert.notEqual(await preview(), image);
      await page.click('#side [data-value=auto]');
      const download = page.waitForEvent('download');
      await page.click('#save');
      const png = await download;
      await checkPNG(page, fs.readFileSync(await png.path()));
    }
    await page.click('#restore');
    assert.equal(await preview(), original);
  }
  await checkStyles();

  async function upload(file) {
    await page.setInputFiles('#file', file);
    await page.waitForFunction(() => !editor.busy);
    return page.evaluate(() => ({ ...editor.fit, w: editor.source.width, h: editor.source.height }));
  }
  await page.click('#mode [data-value=corner]');
  // 默认斜戴时，两条邻边都应有一段连续帽檐，不能退化成悬空贴纸。
  for (const [corner, w, h] of [['left', 720, 360], ['right', 360, 720], ['left', 360, 360], ['right', 360, 360]]) {
    await page.click('#placement [data-value=' + corner + ']');
    const png = await page.evaluate(([w, h]) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      return c.toDataURL().split(',')[1];
    }, [w, h]);
    const result = await upload({ name: 'blank.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
    assert.equal(result.corner, corner);
    assert.equal(result.angle, corner === 'left' ? -45 : 45);
    const checkBounds = () => page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      const { width: w, height: h } = photo;
      const data = ctx.getImageData(0, 0, w, h).data;
      let top = 0, edge = 0, bottom = 0, far = 0;
      for (let i = 0; i < w*h; i++) {
        if (!data[i*4+3]) continue;
        const x = editor.fit.corner === 'left' ? i % w : w - 1 - i % w;
        const y = Math.floor(i / w);
        if (y === 0) top++;
        if (x === 0) edge++;
        bottom = Math.max(bottom, y);
        far = Math.max(far, x);
      }
      const short = Math.min(w,h);
      return top > short*.25 && edge > short*.25 && bottom < h/2 && far < w/2;
    });
    assert(await checkBounds());
    const original = await preview();
    for (const style of ['pixel', 'snow', 'deer', 'bow', 'night']) {
      await page.click('#style [data-value=' + style + ']');
      assert(await checkBounds(), corner + ' ' + style);
    }
    await page.click('#style [data-value=elf]');
    await page.click('#side [data-value=' + (corner === 'left' ? 'right' : 'left') + ']');
    await page.locator('#angle').press('ArrowRight');
    await page.locator('#size').press('PageUp');
    assert(await checkBounds());
    await page.click('#restore');
    assert.equal(await preview(), original);
    const download = page.waitForEvent('download');
    await page.click('#save');
    const file = await download;
    await checkPNG(page, fs.readFileSync(await file.path()));
  }
  // 在原图边缘放大、拖动再缩小，帽檐不能随锚点一起移出画布。
  await page.click('#placement [data-value=left]');
  await page.locator('#size').press('End');
  const box = await page.locator('#photo').boundingBox();
  await page.mouse.move(box.x + box.width * .28, box.y + box.height * .28);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .08, box.y + box.height * .08);
  await page.mouse.up();
  await page.locator('#size').press('Home');
  for (const key of ['Home', 'End']) {
    await page.locator('#angle').press(key);
    assert(await page.evaluate(async () => {
      await new Promise(requestAnimationFrame);
      return ctx.getImageData(0, 0, photo.width, photo.height).data.some((v, i) => i % 4 === 3 && v > 128);
    }));
  }
  await page.click('#restore');

  // 圆形裁切应保留两侧的红帽身，导出仍然保留方形四角。
  const wide = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 2400;
    c.height = 1200;
    const g = c.getContext('2d');
    g.fillStyle = 'green';
    g.fillRect(600, 0, 1200, 1200);
    return c.toDataURL().split(',')[1];
  });
  await upload({ name: 'wide.png', mimeType: 'image/png', buffer: Buffer.from(wide, 'base64') });
  await page.locator('#photo').press('ArrowRight');
  const shifted = await preview();
  await page.click('#shape [data-value=round]');
  assert(await page.isVisible('#cropNote'));
  assert(await page.evaluate(() => photo.width === 1024 && photo.height === 1024 &&
    getComputedStyle(photo).borderRadius === '50%' && editor.settings.offsets[editor.shape].dx === 0));
  for (const corner of ['left', 'right']) {
    await page.click('#placement [data-value=' + corner + ']');
    for (const style of ['classic', 'pixel']) {
      await page.click('#style [data-value=' + style + ']');
      assert(await page.evaluate(async () => {
        await new Promise(requestAnimationFrame);
        const w = photo.width;
        const pixels = ctx.getImageData(0, 0, w, w).data;
        let red = 0, visible = 0;
        for (let i = 0; i < w*w; i++) {
          if (pixels[i*4+3] < 128 || pixels[i*4] < 150 || pixels[i*4+1] > 100) continue;
          red++;
          if (Math.hypot(i % w - w/2, Math.floor(i/w) - w/2) < w/2) visible++;
        }
        return red > w*w*.01 && visible > red*.7;
      }), corner + style);
      if (corner === 'left' && style === 'classic') {
        const download = page.waitForEvent('download');
        await page.click('#save');
        const png = fs.readFileSync(await (await download).path());
        assert.equal(png.readUInt32BE(16), 1200);
        assert.equal(png.readUInt32BE(20), 1200);
        await checkPNG(page, png);
        assert(await page.evaluate(() => $('base').getContext('2d').getImageData(0,1023,1,1).data[1] === 128));
        await page.click('#style [data-value=auto]');
        await page.click('#shape [data-value=original]');
        assert((await preview()) === shifted);
        await page.click('#shape [data-value=round]');
      }
    }
  }
  await page.click('#shape [data-value=original]');
  assert(await page.evaluate(() => !window.LocalHuman && !editor.headFit && hatCache.size <= 4));
  const human = fs.readFileSync('node_modules/@vladmandic/human/src/sample.ts', 'utf8');
  await upload({
    name: 'face.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(human.split('\x60')[1], 'base64'),
  });
  assert(await page.evaluate(() => !window.LocalHuman && editor.fit.corner === 'right'));
  // 模拟资源缺失、初始化异常和推理超时，随后加载真实离线模型。
  await page.evaluate(() => {
    document.head.append = (script) => script.onerror();
  });
  for (const failure of ['script', 'constructor', 'timeout']) {
    await page.click('#mode [data-value=head]');
    await page.waitForFunction(() => !editor.busy, null, { timeout: 4000 });
    assert(await page.evaluate(() =>
      editor.fit.modelFailed && !modelPromise && !$('save').disabled && !$('uploadBtn').disabled &&
      $('status').dataset.message === 'modelUnavailable'), failure);
    await page.click('#mode [data-value=corner]');
    if (failure === 'script') await page.evaluate(() => {
      delete document.head.append;
      window.LocalHuman = class { constructor() { throw new Error('Initialization failed'); } };
    });
    if (failure === 'constructor') await page.evaluate(() => {
      window.LocalHuman = class { detect() { return new Promise(() => {}); } };
      const schedule = window.setTimeout;
      window.setTimeout = (fn, ms, ...args) => {
        if (ms !== MODEL_TIMEOUT_MS) return schedule(fn, ms, ...args);
        window.setTimeout = schedule;
        return schedule(fn, 1, ...args);
      };
    });
  }
  assert(await page.evaluate(() => modelRetryAt > Date.now()));
  await page.click('#mode [data-value=head]');
  await page.waitForFunction(() => !editor.busy);
  assert(await page.evaluate(() => editor.fit.modelFailed && !modelPromise && !modelFailures));
  await page.click('#mode [data-value=corner]');
  await page.evaluate(() => { delete window.LocalHuman; modelRetryAt = 0; });
  await page.click('#mode [data-value=head]');
  await page.waitForFunction(() => !editor.busy);
  assert.equal(await page.evaluate(() => editor.fit.kind), 'face');
  assert(await page.evaluate(async () => {
    const result = await locate(example());
    return result.pixel && result.kind === 'outline' && result.facing === 1;
  }));
  await checkStyles();
  const before = await preview();
  await upload({ name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('invalid') });
  assert.equal(await preview(), before);
  await page.selectOption('#language', 'en');
  assert.equal(await page.textContent('#status'), 'Could not read this image. Try another.');
  await page.selectOption('#language', 'zh-CN');
  assert.equal(await page.textContent('#status'), '图片读取失败，请换一张图片试试');
  assert(
    await page.evaluate(
      () =>
        facePosition({
          mesh: [
            [12, 10],
            [32, 14],
            [28, 22],
          ],
          box: [0, 0, 40, 40],
        }).angle > 10,
    ),
  );

  async function checkMirror(result, facing) {
    assert.equal(result.facing, facing);
    const mirror = await page.evaluate(async () => {
      const { source } = editor;
      const canvas = document.createElement('canvas');
      canvas.width = source.width;
      canvas.height = source.height;
      const g = canvas.getContext('2d');
      g.translate(canvas.width, 0);
      g.scale(-1, 1);
      g.drawImage(source, 0, 0);
      return locate(canvas);
    });
    assert.equal(mirror.facing, facing === 0 ? 0 : -facing);
    assert.equal(mirror.pixel, result.pixel);
    assert(Math.abs(result.x + mirror.x - result.w) < result.w * 0.09);
  }
  const [samples, pets, output] = flags;
  if (samples) {
    const files = fs.readdirSync(samples);
    for (const [name, pattern, pixel, direction, brim] of [
      ['monkey', /^bitcoin-puppets\.avif$/, false, 0, 0.36],
      ['frog', /^d19981.*\.webp$/, true, 1, 0.33],
      ['nodemonkes', /^nodemonkes\.png$/, true, 1, 0.43],
    ]) {
      const file = files.find((f) => pattern.test(f));
      assert(file, name);
      const result = await upload(path.join(samples, file));
      if (name === 'nodemonkes') await checkStyles();
      assert.equal(result.pixel, pixel);
      assert.equal(result.step, name === 'nodemonkes' ? 100 : 0);
      assert(Math.abs(result.y / result.h - brim) < 0.025);
      assert(result.width / result.w > 0.43 && result.width / result.w < 0.67);
      await checkMirror(result, direction);
      const download = page.waitForEvent('download');
      await page.click('#save');
      const png = await download;
      const data = fs.readFileSync(await png.path());
      assert.equal(data.toString('ascii', 1, 4), 'PNG');
      assert.equal(data.readUInt32BE(16), result.w);
      assert.equal(data.readUInt32BE(20), result.h);
      await checkPNG(page, data);
      if (output) {
        fs.mkdirSync(output, { recursive: true });
        fs.writeFileSync(path.join(output, name + '.png'), data);
      }
      console.log(name, result.w, result.h, result.pixel ? '像素' : '经典', result.facing);
    }
  }
  if (pets)
    for (const [name, facing] of [
      ['cat', -1],
      ['dog', 1],
    ]) {
      const result = await upload(path.join(pets, name + '.jpg'));
      assert.equal(result.kind, 'animal');
      assert(result.width < result.w * 0.52 && result.y < result.h * 0.45);
      await checkMirror(result, facing);
      console.log(name, result.kind, result.facing);
    }
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('通过：多语言、离线运行、交互、布局、角落放置、识别、错误处理');
}

async function testBackground(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(appURL);
  assert(await page.isHidden('#background'));
  await page.click('#mode [data-value=corner]');
  const load = opaque => page.evaluate(async opaque => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 400;
    const g = canvas.getContext('2d');
    if (opaque) g.fillRect(0, 0, 400, 400);
    g.fillStyle = 'rgba(255,0,0,0.5)';
    g.fillRect(150, 280, 100, 100);
    g.fillStyle = '#00ff00';
    g.fillRect(250, 280, 100, 100);
    const blob = await new Promise(resolve => canvas.toBlob(resolve));
    await openFile(new File([blob], 'alpha.png', { type: 'image/png' }));
  }, opaque);
  const pixel = (x, y, id = 'base') => page.evaluate(([x, y, id]) =>
    Array.from($(id).getContext('2d').getImageData(x, y, 1, 1).data), [x, y, id]);
  await load(false);
  assert(await page.isVisible('#background'));
  assert.equal((await pixel(100, 320))[3], 0);
  await page.fill('#hexColor', '1aF');
  await page.press('#hexColor', 'Enter');
  assert.equal(await page.inputValue('#hexColor'), '#11AAFF');
  await page.fill('#hexColor', '#oops');
  await page.press('#hexColor', 'Enter');
  assert(await page.isVisible('#colorError'));
  assert.deepEqual(await pixel(100, 320), [17, 170, 255, 255]);
  await page.click('#clearBackground');
  assert.equal((await pixel(100, 320))[3], 0);
  await page.reload();
  await page.click('#mode [data-value=corner]');
  await load(false);
  assert.equal((await pixel(100, 320))[3], 0);
  await page.click('#recentColor');
  assert.equal(await page.inputValue('#hexColor'), '#11AAFF');
  await page.fill('#hexColor', '#aABBcc');
  assert.deepEqual(await pixel(100, 320), [170, 187, 204, 255]);
  // 写入底色后模拟底图绘制失败，确认旧的底色和选中状态均可恢复。
  await page.evaluate(() => {
    const g = $('base').getContext('2d');
    g.drawImage = function () { delete this.drawImage; throw new Error('Draw failed'); };
  });
  await page.click('[data-color="#ffffff"]');
  assert(await page.isVisible('#colorError'));
  assert.equal(await page.evaluate(() => editor.background), '#aabbcc');
  assert.deepEqual(await pixel(100, 320), [170, 187, 204, 255]);
  assert.equal(await page.inputValue('#hexColor'), '#AABBCC');
  await page.click('[data-color="#ffffff"]');
  assert.deepEqual(await pixel(100, 320), [255, 255, 255, 255]);
  await page.locator('#customColor').evaluate(input => {
    input.value = '#204060';
    input.dispatchEvent(new Event('input'));
  });
  const color = [32, 64, 96, 255];
  assert.deepEqual(await pixel(100, 320), color);
  assert.deepEqual(await pixel(24, 76, 'thumbnail'), color);
  assert.deepEqual(await pixel(300, 320), [0, 255, 0, 255]);
  const blended = await pixel(200, 320);
  assert(blended.every((v, i) => Math.abs(v - [144, 32, 48, 255][i]) <= 1));
  await page.locator('#compare').hover();
  await page.mouse.down();
  assert.equal((await pixel(100, 320))[3], 0);
  await page.mouse.up();
  await page.click('#shape [data-value=round]');
  await page.click('#mode [data-value=head]');
  await page.waitForFunction(() => !editor.busy);
  assert.deepEqual(await pixel(100, 320), color);
  const download = page.waitForEvent('download');
  await page.click('#save');
  const data = fs.readFileSync(await (await download).path());
  await checkPNG(page, data);
  assert.deepEqual(await page.evaluate(async png => {
    const img = await decodeImage('data:image/png;base64,' + png);
    const g = document.createElement('canvas').getContext('2d');
    g.drawImage(img, -100, -320);
    return Array.from(g.getImageData(0, 0, 1, 1).data);
  }, data.toString('base64')), color);
  await page.click('[data-color=""]');
  assert.equal((await pixel(100, 320))[3], 0);
  await page.click('[data-color="#11614c"]');
  await load(false);
  assert.equal((await pixel(100, 320))[3], 0);
  await load(true);
  assert(await page.isHidden('#background'));
  assert.deepEqual(errors, []);
  console.log('通过：底色、透明度、半透明混合、原图对比、缩略图、圆形裁切、PNG 与换图');
}

async function testFallbacks(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(appURL);
  await page.click('#mode [data-value=corner]');
  assert(await page.evaluate(async () => {
    const previous = cancelGesture;
    cancelGesture = () => { throw new Error('Busy initialization failed'); };
    try {
      await exportImage(true);
      if (editor.busy || $('save').disabled || $('help').disabled) return false;
      await openFile(new File(['x'], 'x.png'));
      return !editor.busy && !$('uploadBtn').disabled && !$('save').disabled;
    } finally {
      cancelGesture = previous;
    }
  }));
  // 换图或切换外形失败时，底图、帽子层和选择按钮都应保持原状。
  assert(await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    const base = $('base'), context = base.getContext('2d');
    const source = editor.source, hat = photo.toDataURL(), background = base.toDataURL();
    const blob = await new Promise(resolve => source.toBlob(resolve));
    base.getContext = () => null;
    try {
      await openFile(new File([blob], 'failed.png', { type: 'image/png' }));
    } finally {
      delete base.getContext;
    }
    if (editor.source !== source || photo.toDataURL() !== hat || base.toDataURL() !== background) return false;
    context.drawImage = function () {
      delete this.drawImage;
      throw new Error('Simulated draw failure');
    };
    $('shape').querySelector('[data-value=round]').click();
    return editor.shape === 'original' && !editor.view.round && !$('stage').classList.contains('round') &&
      $('shape').querySelector('[aria-pressed=true]').dataset.value === 'original' &&
      photo.toDataURL() === hat && base.toDataURL() === background && !editor.busy;
  }), 'Preview rollback failed');
  await page.evaluate(() => {
    HTMLAnchorElement.prototype.click = () => { throw new Error('Downloads blocked'); };
    Object.defineProperty(navigator, 'canShare', { value: undefined });
  });
  await page.evaluate(() => {
    $('save').click();
    $('help').click();
  });
  await page.waitForSelector('#imageDialog[open]');
  assert(await page.isHidden('#helpDialog'));
  assert(await page.isEnabled('#help'));
  assert(await page.isHidden('#share'));
  await page.click('#imageDialog [data-close]');
  await page.waitForFunction(() => !imageURL);
  const result = await page.evaluate(async () => {
    const blob = await new Promise(resolve => editor.source.toBlob(resolve));
    const create = URL.createObjectURL;
    URL.createObjectURL = () => { throw new Error('No object URLs'); };
    await openFile(new File([blob], 'a.png'));
    URL.createObjectURL = create;
    const recovered = !editor.busy && !$('save').disabled && !$('uploadBtn').disabled;
    const original = editor.source;
    HTMLImageElement.prototype.decode = undefined;
    for (const type of ['', 'image/jpg', 'application/octet-stream']) {
      await openFile(new File([blob], 'valid.png', { type }));
      if (editor.fileName !== 'valid' || $('status').dataset.message) return false;
    }
    return recovered && !original.width && supportedImage(new File([], 'apple.heic')) &&
      !supportedImage(new File([], 'unknown.svg'));
  });
  assert(result);
  await page.evaluate(() => { $('helpDialog').showModal = undefined; });
  await page.click('#help');
  assert(await page.isVisible('#helpDialog'));
  await page.keyboard.press('Escape');
  assert(await page.isHidden('#helpDialog'));

  // 模拟资源受限和重复点按。宽而矮的测试图避免占用大量测试内存。
  assert(await page.evaluate(async () => {
    const c = scaledCanvas(4096, 320, 4096);
    const blob = await new Promise(resolve => c.toBlob(resolve));
    releaseCanvas(c);
    const original = HTMLCanvasElement.prototype.getContext;
    const sizes = [];
    HTMLCanvasElement.prototype.getContext = function (...args) {
      if (this.width >= 2048) sizes.push(this.width);
      return this.width > 3072 ? null : original.apply(this, args);
    };
    await openFile(new File([blob], 'wide.png'));
    if (editor.source.width !== 3072 || !editor.reduced) return false;
    const encode = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (callback) {
      if (this.width > 2048) callback(null);
      else encode.call(this, callback);
    };
    await Promise.all([exportImage(true), exportImage(true)]);
    await new Promise((resolve, reject) => {
      const img = $('resultImage');
      if (img.complete) resolve();
      else { img.onload = resolve; img.onerror = reject; }
    });
    return sizes.join() === '4096,3072,3072,2048' && !editor.busy && !$('resultNote').hidden &&
      $('resultImage').naturalWidth === 2048 && $('resultImage').naturalHeight === 160;
  }));
  await page.click('#imageDialog [data-close]');
  await page.waitForFunction(() => !imageURL);
  assert(await page.evaluate(async () => {
    HTMLCanvasElement.prototype.toBlob = cb => cb(null);
    await exportImage(false);
    return !editor.busy && !$('save').disabled && $('saveNote').dataset.key === 'saveError';
  }));
  assert.deepEqual(errors, []);
  console.log('通过：文件类型兼容、弹窗回退、画布降档、重复保存、失败恢复');
}

async function testRecovery(page) {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(appURL);
  const human = fs.readFileSync('node_modules/@vladmandic/human/src/sample.ts', 'utf8');
  const photoFile = { name: 'face.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(human.split('`')[1], 'base64') };
  await page.evaluate(() => {
    window.LocalHuman = class {
      detect() {
        if (window.failPhoto) return { face: [], object: [], error: 'Tensor conversion failed' };
        return { face: [{ mesh: [[16, 20], [36, 32], [28, 34]], box: [5, 5, 40, 40], score: 1 }], object: [] };
      }
    };
  });
  for (const manual of [false, true]) {
    await page.evaluate(() => { window.failPhoto = true; });
    await page.setInputFiles('#file', photoFile);
    await page.waitForFunction(() => !editor.busy);
    assert(await page.evaluate(() => editor.fit.modelFailed && modelFailures === 1 && !modelPromise));
    if (manual) await page.press('#angle', 'ArrowRight');
    await page.click('#mode [data-value=corner]');
    await page.evaluate(() => { window.failPhoto = false; });
    await page.click('#mode [data-value=head]');
    await page.waitForFunction(() => !editor.busy);
    assert(await page.evaluate(() => !modelFailures && Math.round(editor.fit.angle) === 31));
    assert.equal(await page.inputValue('#angle'), manual ? '1' : '31');
  }

  // 拖动尚未结束时，通过键盘切换模式、外形、角落或重置。
  for (const selector of ['#mode [data-value=corner]', '#shape [data-value=round]',
    '#placement [data-value=right]', '#restore']) {
    const box = await page.locator('#photo').boundingBox();
    const x = box.x + box.width / 2, y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 20, y);
    await page.press(selector, 'Enter');
    await page.mouse.move(x + 50, y);
    await page.mouse.up();
    assert.equal(await page.evaluate(() => editor.settings.offsets[editor.shape].dx), 0, selector);
  }

  // 采样一直不可用时仍能贴角，预览暂时失败则降档重试。
  assert(await page.evaluate(async () => {
    const c = scaledCanvas(4096, 256, 4096);
    const blob = await new Promise(resolve => c.toBlob(resolve));
    releaseCanvas(c);
    const file = new File([blob], 'sample.png');
    const proto = HTMLCanvasElement.prototype, get = proto.getContext;
    const widths = [];
    try {
      proto.getContext = function (...args) {
        if (this.width === SAMPLE_LIMIT) return null;
        if (this.width >= 2048) widths.push(this.width);
        return get.apply(this, args);
      };
      await openFile(file);
      if (widths.join() !== '4096,3072,2048' || editor.fit.corner !== 'right' ||
        editor.source.width !== 2048 || editor.busy) return false;
    } finally {
      proto.getContext = get;
    }
    $('base').getContext = function () { delete this.getContext; return null; };
    await openFile(file);
    return editor.source.width === 3072 && editor.reduced && !editor.busy;
  }));
  assert.deepEqual(errors, []);
  console.log('通过：模型返回错误、角度恢复、手势隔离、采样与预览降档');
}

async function testMobile(browser) {
  const page = await browser.newPage({ isMobile: true, hasTouch: true, viewport: { width: 375, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(appURL);
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => { $('photo').setPointerCapture = undefined; });
  const box = await page.locator('#photo').boundingBox();
  const point = (id, dx, dy) => ({ id, x: box.x + box.width / 2 + dx, y: box.y + box.height / 2 + dy });
  const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await touch('touchStart', point(1, -40, 0), point(2, 40, 0));
  await touch('touchMove', point(1, -42, -20), point(2, 78, 20));
  await touch('touchEnd');
  await page.waitForFunction(() => !pointers.size);
  const pose = await page.evaluate(() => [editor.settings.size, editor.settings.angle, editor.settings.offsets.original.dx]);
  assert(pose[0] > 140 && pose[1] > 10 && pose[2] > 0, JSON.stringify(pose));
  for (let tap = 0; tap < 2; tap++) {
    await touch('touchStart', point(1, 0, 0));
    await touch('touchEnd');
  }
  await page.waitForFunction(() => editor.settings.offsets.original.dx === 0, null, { timeout: 2000 });
  assert.deepEqual(await page.evaluate(() => [editor.settings.size, editor.settings.angle]), pose.slice(0, 2));
  await touch('touchStart', point(1, 0, 0));
  await touch('touchCancel');
  await page.waitForFunction(() => !pointers.size);
  await page.tap('#mode [data-value=corner]');
  await page.tap('#shape [data-value=round]');
  await page.evaluate(() => {
    Object.defineProperties(navigator, {
      canShare: { value: ({ files }) => files[0].type === 'image/png' },
      share: { value: async ({ files }) => { window.shared = files[0].size; } },
    });
  });
  await page.tap('#showImage');
  await page.tap('#share');
  assert(await page.evaluate(() => window.shared > 0 && $('resultImage').naturalWidth > 0));
  await page.tap('#imageDialog [data-close]');
  await page.waitForFunction(() => !imageURL);
  await page.setViewportSize({ width: 812, height: 375 });
  await checkLanguageLayout(page);
  assert.deepEqual(errors, []);
  console.log('通过：移动端双指缩放和旋转、双击、触摸取消、保存、模拟分享、横屏');
}

const targets = {
  chrome: () => chromium.launch({ channel: 'chrome' }),
  edge: () => chromium.launch({ channel: 'msedge' }),
  firefox: () => firefox.launch(),
  webkit: () => webkit.launch(),
  mobile: () => chromium.launch({ channel: 'chrome' }),
};

(async () => {
  for (const name of target === 'all' ? Object.keys(targets) : [target]) {
    console.log('Testing', name);
    let browser;
    try {
      browser = await targets[name]();
      if (name === 'mobile') await testMobile(browser);
      else {
        await test(await browser.newPage({ locale: 'zh-HK' }));
        await testBackground(await browser.newPage());
        await testFallbacks(await browser.newPage());
        await testRecovery(await browser.newPage());
      }
    } catch (error) {
      console.error(name, error);
      process.exitCode = 1;
    } finally {
      if (browser) await browser.close();
    }
  }
})();
