const $ = (id) => document.getElementById(id);
const photo = $('photo'),
  ctx = photo.getContext('2d');
const PREVIEW_LIMIT = 1024;
const exampleFit = { x: 480, y: 445, width: 545, angle: 0, facing: 1, pixel: true, kind: 'example' };
const editor = {
  source: example(), fileName: null, shape: 'original', view: null, background: '',
  mode: 'head', placement: 'left', fit: exampleFit, headFit: exampleFit,
  settings: null, savedSettings: {}, reduced: false, comparing: false, busy: false,
  pendingFrame: 0, timer: null, iconMode: null,
};

function cornerFit(image, corner, appearance) {
  const width = Math.min(image.width, image.height) * 0.5;
  const facing = corner === 'left' ? 1 : -1;
  return { corner, width, pixel: appearance.pixel, step: appearance.step, angle: -45 * facing, facing };
}
function setBusy(value) {
  editor.busy = value;
  if (value) {
    cancelGesture();
    $('saveNote').hidden = true;
  }
  for (const control of document.querySelectorAll('.editor button, .editor input[type=range], #customColor, #hexColor, #mode button'))
    control.disabled = value;
}

function drawBase(context, view, source = editor.source, color = editor.background) {
  const { sx, sy, width, height } = view;
  // 原图始终保留透明通道，底色只参与预览和导出合成。
  if (color) {
    context.fillStyle = color;
    context.fillRect(0, 0, context.canvas.width, context.canvas.height);
  } else context.clearRect(0, 0, context.canvas.width, context.canvas.height);
  context.drawImage(source, sx, sy, width, height, 0, 0, context.canvas.width, context.canvas.height);
}

const swatches = document.querySelectorAll('.swatches button');
const recentKey = 'santa-hat-studio.background';
function parseHex(value) {
  const hex = value.trim().replace(/^#/, '').toLowerCase();
  if (!/^(?:[0-9a-f]{3}|[0-9a-f]{6})$/.test(hex)) return null;
  return '#' + (hex.length === 3 ? hex.replace(/./g, digit => digit + digit) : hex);
}
editor.recentColor = parseHex(readPreference(recentKey) || '');

function colorError(key) {
  const note = $('colorError');
  note.hidden = !key;
  if (key) note.textContent = t(key);
  note.dataset.key = key || '';
}
function syncBackground() {
  let preset = false;
  for (const button of swatches) {
    const selected = button.dataset.color === editor.background;
    button.setAttribute('aria-pressed', selected);
    if (selected) preset = true;
  }
  const picker = $('customColor');
  picker.parentElement.classList.toggle('selected', !preset);
  picker.parentElement.style.setProperty('--swatch', editor.background);
  picker.value = editor.background || editor.recentColor || '#ffafca';
  $('hexColor').value = editor.background.toUpperCase();
  $('hexColor').removeAttribute('aria-invalid');
  $('recentColor').hidden = !editor.recentColor;
  $('recentColor').style.setProperty('--swatch', editor.recentColor || '');
  $('recentColor').title = editor.recentColor || '';
  colorError();
}

function setBackground(color, custom = false) {
  if (editor.busy || $('background').hidden) return;
  if (editor.comparing) compare(false);
  // 仅在两张预览都更新成功后提交颜色，失败时保留原值供重试。
  if (color !== editor.background) {
    let context;
    try {
      context = $('base').getContext('2d');
      if (!context) throw new Error('Preview canvas unavailable');
      drawBase(context, editor.view, editor.source, color);
      drawThumbnail();
    } catch (error) {
      console.warn(error);
      syncBackground();
      colorError('backgroundError');
      if (context) {
        try {
          drawBase(context, editor.view);
          drawThumbnail();
        } catch (rollbackError) { console.warn(rollbackError); }
      }
      return;
    }
    editor.background = color;
  }
  if (custom && color && color !== editor.recentColor) {
    editor.recentColor = color;
    savePreference(recentKey, color);
  }
  syncBackground();
}
for (const button of swatches) {
  button.style.setProperty('--swatch', button.dataset.color);
  button.onclick = () => setBackground(button.dataset.color);
}
$('customColor').oninput = $('customColor').onchange = (e) => setBackground(e.target.value, true);
$('recentColor').onclick = () => setBackground(editor.recentColor);
$('clearBackground').onclick = () => setBackground('');

const hexInput = $('hexColor');
hexInput.oninput = () => {
  hexInput.removeAttribute('aria-invalid');
  colorError();
  if (/^#?[0-9a-f]{6}$/i.test(hexInput.value.trim())) setBackground(parseHex(hexInput.value), true);
};
hexInput.onchange = () => {
  const color = parseHex(hexInput.value);
  if (color) setBackground(color, true);
  else if (!hexInput.value.trim()) syncBackground();
  else {
    hexInput.setAttribute('aria-invalid', 'true');
    colorError('invalidHex');
  }
};
hexInput.onkeydown = (event) => {
  if (event.key === 'Escape') syncBackground();
  if (event.key === 'Enter') hexInput.blur();
};

// 原图坐标贯穿拖动和导出。换图时清空底色，切换裁剪时保留。
function preparePreview(source = editor.source, shape = editor.shape) {
  const { width: w, height: h } = source;
  const round = shape === 'round';
  const background = source === editor.source ? editor.background : '';
  const width = round ? Math.min(w, h) : w, height = round ? width : h;
  const view = { width, height, round, sx: Math.floor((w - width) / 2), sy: Math.floor((h - height) / 2) };
  const ratio = Math.min(1, PREVIEW_LIMIT / Math.max(width, height));
  const base = $('base'), context = base.getContext('2d');
  if (!context) throw new Error('Preview canvas unavailable');
  // 改画布尺寸会清空像素。底图成功后再重置帽子层并切换编辑状态。
  try {
    base.width = Math.max(1, Math.round(width * ratio));
    base.height = Math.max(1, Math.round(height * ratio));
    drawBase(context, view, source, editor.comparing ? '' : background);
  } catch (error) {
    if (editor.view) {
      base.width = photo.width;
      base.height = photo.height;
      drawBase(context, editor.view);
    }
    throw error;
  }
  photo.width = base.width;
  photo.height = base.height;
  ctx.setTransform(photo.width / width, 0, 0, photo.height / height, 0, 0);
  Object.assign(editor, { source, shape, view, background });
  $('stage').classList.toggle('round', round);
  $('cropNote').hidden = !round;
  for (const button of $('shape').children)
    button.setAttribute('aria-pressed', button.dataset.value === editor.shape);
}

function drawThumbnail() {
  const canvas = $('thumbnail'), thumb = canvas.getContext('2d');
  const ratio = canvas.width / Math.max(photo.width, photo.height);
  const width = photo.width * ratio, height = photo.height * ratio;
  const box = [(canvas.width-width)/2, (canvas.height-height)/2, width, height];
  thumb.clearRect(0, 0, canvas.width, canvas.height);
  thumb.drawImage($('base'), ...box);
  if (!editor.comparing) thumb.drawImage(photo, ...box);
}

function render() {
  constrainHat(editor.view, editor.fit, editor.settings);
  if (editor.pendingFrame) return;
  editor.pendingFrame = requestAnimationFrame(() => {
    editor.pendingFrame = 0;
    const view = editor.view;
    ctx.clearRect(0, 0, view.width, view.height);
    drawHat(ctx, editor.fit, editor.settings, view, 1.5);
    drawThumbnail();
  });
}

function sync() {
  const corner = editor.mode === 'corner';
  $('placement').hidden = !corner;
  $('headHint').hidden = corner;
  $('panelTitle').textContent = t(corner ? 'cornerPanel' : 'headPanel');
  for (const button of $('mode').children)
    button.setAttribute('aria-pressed', button.dataset.value === editor.mode);
  for (const button of $('placement').children)
    button.setAttribute('aria-pressed', button.dataset.value === editor.placement);
  $('stage').classList.toggle('right-corner', corner && editor.placement === 'right');
  updateIcons();
  for (const group of ['style', 'side']) {
    for (const button of $(group).children)
      button.setAttribute('aria-pressed', button.dataset.value === editor.settings[group]);
  }
  updateSliders();
  render();
}
function updateSliders() {
  for (const id of ['size', 'angle']) {
    const input = $(id);
    input.value = editor.settings[id];
    input.previousElementSibling.value = input.value + (id === 'size' ? '%' : '°');
    input.style.setProperty('--amount', (100 * (input.value - input.min)) / (input.max - input.min) + '%');
  }
}
function defaultOffsets() {
  return { original: { dx: 0, dy: 0 }, round: { dx: 0, dy: 0 } };
}
function defaultSettings() {
  return { style: 'auto', side: 'auto', size: 100, angle: Math.round(editor.fit.angle), manualAngle: false, offsets: defaultOffsets() };
}
function reset() {
  editor.settings = defaultSettings();
  sync();
}
function translateStatus() {
  const key = $('status').dataset.message;
  if (!key) return;
  if (key === 'detected') {
    const direction = editor.fit.facing === 0 ? 'front' : editor.fit.facing > 0 ? 'facingRight' : 'facingLeft';
    $('status').textContent = [editor.fit.pixel ? 'pixelArt' : editor.fit.kind, direction, 'adjust'].map(t).join(' · ');
  } else $('status').textContent = t(key);
}
function message(key, delay = 3200) {
  clearTimeout(editor.timer);
  $('status').hidden = !key;
  $('status').dataset.message = key;
  translateStatus();
  if (delay) editor.timer = setTimeout(() => ($('status').hidden = true), delay);
}
$('language').onchange = (e) => {
  applyLanguage(e.target.value);
  savePreference(languageKey, locale);
  colorError($('colorError').dataset.key);
  $('panelTitle').textContent = t(editor.mode === 'corner' ? 'cornerPanel' : 'headPanel');
  translateStatus();
  translateSaveNote();
};
function showDetection(result, announce = true) {
  if (result.modelFailed) return message('modelUnavailable');
  if (result.kind === 'fallback') return message('fallback');
  message(announce && !result.corner ? 'detected' : '');
}

$('file').onchange = (e) => {
  openFile(e.target.files[0]);
  e.target.value = '';
};
$('uploadBtn').onclick = () => $('file').click();
document.onpaste = (e) => openFile(e.clipboardData && e.clipboardData.files[0]);
document.ondragover = (e) => {
  e.preventDefault();
  document.body.classList.add('drag');
};
document.ondragleave = (e) => {
  if (!e.relatedTarget) document.body.classList.remove('drag');
};
document.ondrop = (e) => {
  e.preventDefault();
  document.body.classList.remove('drag');
  openFile(e.dataTransfer && e.dataTransfer.files[0]);
};
$('help').onclick = () => openDialog($('helpDialog'));
$('restore').onclick = () => {
  cancelGesture();
  reset();
};
for (const button of $('shape').children) {
  button.onclick = () => {
    const next = button.dataset.value;
    if (next === editor.shape || editor.busy) return;
    cancelGesture();
    // 两种外形只分开记录位移，样式、大小和角度仍然共享。
    try {
      preparePreview(editor.source, next);
    } catch (error) {
      console.warn(error);
      return message('readError');
    }
    sync();
  };
}
for (const button of $('mode').children) {
  button.onclick = async () => {
    const next = button.dataset.value;
    if (next === editor.mode || editor.busy) return;
    try {
      cancelGesture();
      if (next === 'head' && (!editor.headFit || editor.headFit.modelFailed)) {
        setBusy(true);
        message('detecting', 0);
        editor.headFit = await locate(editor.source);
        const saved = editor.savedSettings.head;
        if (saved && !saved.manualAngle) saved.angle = Math.round(editor.headFit.angle);
      }
      // 两个模式仅共享原图和画风，位置、样式及微调分别保留。
      editor.savedSettings[editor.mode] = editor.settings;
      editor.mode = next;
      editor.fit = editor.mode === 'head' ? editor.headFit : cornerFit(editor.source, editor.placement, editor.fit);
      editor.settings = editor.savedSettings[editor.mode] || defaultSettings();
      sync();
      showDetection(editor.fit, false);
    } catch (error) {
      console.warn(error);
      message('detectError');
    } finally {
      setBusy(false);
    }
  };
}
for (const button of $('placement').children) {
  button.onclick = () => {
    if (editor.mode !== 'corner' || editor.busy || editor.placement === button.dataset.value) return;
    cancelGesture();
    editor.placement = button.dataset.value;
    editor.fit = cornerFit(editor.source, editor.placement, editor.fit);
    Object.assign(editor.settings, { offsets: defaultOffsets(), manualAngle: false, angle: editor.fit.angle });
    sync();
  };
}
for (const group of ['style', 'side']) {
  for (const button of $(group).children)
    button.onclick = () => {
      editor.settings[group] = button.dataset.value;
      sync();
    };
}
for (const id of ['size', 'angle'])
  $(id).oninput = (e) => {
    editor.settings[id] = +e.target.value;
    if (id === 'angle') editor.settings.manualAngle = true;
    sync();
  };

function updateIcons() {
  const key = editor.fit.corner || 'head';
  if (key === editor.iconMode) return;
  for (const el of document.querySelectorAll('#style canvas')) {
    const icon = el.parentElement.dataset.value;
    const c = el.getContext('2d');
    if (!c) return;
    el.width = editor.fit.corner ? el.height : Math.round(el.height * 5 / 3);
    if (editor.fit.corner) {
      drawHat(c, { ...editor.fit, width: el.height * 1.25, pixel: false, step: 0 },
        { ...defaultSettings(), style: icon }, el, ICON_SCALE);
    } else {
      c.imageSmoothingEnabled = icon !== 'pixel';
      const hat = getHat(icon === 'pixel' ? 'classic' : icon, icon === 'pixel', false, false, ICON_SCALE);
      c.drawImage(hat, 0, 0, el.width, el.height);
      releaseCanvas(hat);
    }
  }
  editor.iconMode = key;
}
const logoHat = softHat(ICON_SCALE);
$('logo').getContext('2d').drawImage(logoHat, 0, 0, $('logo').width, $('logo').height);
releaseCanvas(logoHat);
preparePreview();
reset();
