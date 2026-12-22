// 先按原比例尝试最大尺寸，只有分配或编码失败才降档。
const IMAGE_LIMITS = [4096, 3072, 2048];
function supportedImage(file) {
  const type = file.type.toLowerCase();
  if (/^image\/(png|webp|avif|jpe?g|gif|bmp|heic|heif)$/.test(type)) return true;
  return (!type || type === 'application/octet-stream') &&
    /\.(png|webp|avif|jpe?g|gif|bmp|heic|heif)$/i.test(file.name);
}

function decodeImage(url) {
  const image = new Image();
  if (typeof image.decode === 'function') {
    image.src = url;
    return image.decode().then(() => image);
  }
  return new Promise((resolve, reject) => {
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Image decode failed'));
    image.src = url;
  });
}

function scaledCanvas(width, height, limit) {
  const ratio = Math.min(1, limit / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  return canvas;
}

async function trySizes(width, height, draw, options) {
  const longest = Math.max(width, height);
  const limits = IMAGE_LIMITS.filter((limit, i) => i === 0 || limit < longest);
  for (const limit of limits) {
    const lastAttempt = limit === limits[limits.length - 1];
    let canvas, value;
    try {
      canvas = scaledCanvas(width, height, limit);
      const context = canvas.getContext('2d', options);
      if (!context) throw new Error('Canvas unavailable');
      value = await draw(context, lastAttempt);
      return { value, reduced: limit < IMAGE_LIMITS[0], size: canvas.width + ' × ' + canvas.height };
    } catch (error) {
      for (const key of hatCache.keys()) discardHat(key);
      if (lastAttempt) throw error;
    } finally {
      // 导入成功的画布仍是编辑底图，由下一次换图释放。
      if (canvas !== value) releaseCanvas(canvas);
    }
  }
}

function translateSaveNote() {
  const note = $('saveNote');
  if (!note.hidden) note.textContent = t(note.dataset.key) + (note.dataset.size || '');
}
function saveNote(key, size = '') {
  const note = $('saveNote');
  note.dataset.key = key;
  note.dataset.size = size ? ' · ' + size : '';
  note.hidden = false;
  translateSaveNote();
}

async function isJPEG(file) {
  // MIME 和扩展名可能有误，只有文件头确认为 JPEG 才跳过透明度检查。
  try {
    const bytes = new Uint8Array(await file.slice(0, 3).arrayBuffer());
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  } catch {
    return false;
  }
}

function hasTransparency(context) {
  const { width, height } = context.canvas;
  function transparent(x, y, w, h) {
    const { data } = context.getImageData(x, y, w, h);
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] < 255) return true;
    }
    return false;
  }
  // 透明头像通常能在边缘命中，内部仍逐块扫描以保留细小的半透明区域。
  if (width < 3 || height < 3) return transparent(0, 0, width, height);
  if (transparent(0, 0, width, 1) || transparent(0, height - 1, width, 1) ||
      transparent(0, 1, 1, height - 2) || transparent(width - 1, 1, 1, height - 2)) return true;
  for (let y = 1; y < height - 1; y += 128) {
    if (transparent(1, y, width - 2, Math.min(128, height - 1 - y))) return true;
  }
  return false;
}

async function openFile(file) {
  if (!file || editor.busy || activeDialog) return;
  if (!supportedImage(file)) return message('invalid');
  let url;
  try {
    setBusy(true);
    message(editor.mode === 'head' ? 'detecting' : 'reading', 0);
    url = URL.createObjectURL(file);
    const [img, jpeg] = await Promise.all([decodeImage(url), isJPEG(file)]);
    const previous = editor.source;
    let transparent, result;
    // 将采样和预览纳入同一次降档，成功前不释放旧底图。
    const imported = await trySizes(img.naturalWidth, img.naturalHeight, async (g, lastAttempt) => {
      const canvas = g.canvas;
      g.drawImage(img, 0, 0, canvas.width, canvas.height);
      try {
        transparent = !jpeg && hasTransparency(g);
      } catch (error) {
        if (!lastAttempt) throw error;
        transparent = true;
      }
      const data = sample(canvas, lastAttempt);
      if (editor.mode === 'head') result = await locate(canvas, data);
      else {
        const { pixel, grid } = data || { pixel: false, grid: 0 };
        if (data) releaseCanvas(data.canvas);
        result = cornerFit(canvas, editor.placement, { pixel, step: grid ? canvas.width / grid : 0 });
      }
      preparePreview(canvas);
      return canvas;
    }, { willReadFrequently: true });
    $('background').hidden = !transparent;
    syncBackground();
    editor.fileName = file.name.replace(/\.[^.]+$/, '');
    editor.savedSettings = {};
    editor.reduced = imported.reduced;
    releaseCanvas(previous);
    editor.fit = result;
    editor.headFit = editor.fit.corner ? null : editor.fit;
    reset();
    showDetection(editor.fit);
    if (imported.reduced) saveNote('reduced', imported.size);
  } catch (error) {
    console.warn(error);
    const heif = /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name);
    message(heif ? 'invalid' : 'readError');
  } finally {
    setBusy(false);
    if (url) URL.revokeObjectURL(url);
  }
}

function paintOutput(context) {
  const view = editor.view;
  drawBase(context, view);
  context.setTransform(context.canvas.width / view.width, 0, 0, context.canvas.height / view.height, 0, 0);
  drawHat(context, editor.fit, editor.settings, view);
}
function encodePNG(context) {
  paintOutput(context);
  return new Promise((resolve, reject) => {
    context.canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png');
  });
}

let activeDialog, previousFocus, imageURL, shareFile;
function openDialog(dialog) {
  previousFocus = document.activeElement;
  activeDialog = dialog;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else {
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('open', '');
    document.body.classList.add('dialogOpen');
    dialog.querySelector('[data-close]').focus();
  }
}
function finishDialog() {
  document.body.classList.remove('dialogOpen');
  if (imageURL) {
    $('resultImage').removeAttribute('src');
    URL.revokeObjectURL(imageURL);
    imageURL = shareFile = null;
  }
  activeDialog = null;
  if (previousFocus) previousFocus.focus();
}
function closeDialog() {
  if (!activeDialog) return;
  if (activeDialog.close && !document.body.classList.contains('dialogOpen')) activeDialog.close();
  else {
    activeDialog.removeAttribute('open');
    finishDialog();
  }
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.onclose = finishDialog;
  dialog.querySelector('[data-close]').onclick = closeDialog;
}
document.addEventListener('keydown', (e) => {
  if (!document.body.classList.contains('dialogOpen')) return;
  if (e.key === 'Escape') closeDialog();
  if (e.key === 'Tab') {
    const buttons = [...activeDialog.querySelectorAll('button:not([hidden])')];
    const index = buttons.indexOf(document.activeElement);
    e.preventDefault();
    buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length].focus();
  }
});

function showResult(url, blob, name, reduced, size) {
  imageURL = url;
  $('resultImage').src = url;
  $('resultNote').hidden = !reduced;
  $('resultNote').textContent = reduced ? t('reduced') + ' · ' + size : '';
  $('share').hidden = true;
  if (navigator.share && navigator.canShare && window.File) {
    try {
      shareFile = new File([blob], name, { type: 'image/png' });
      $('share').hidden = !navigator.canShare({ files: [shareFile] });
    } catch { /* 仍可长按保存。 */ }
  }
  openDialog($('imageDialog'));
}

// 从用户点按直接调用分享，避免异步编码耗尽浏览器的用户激活时间。
$('share').onclick = async () => {
  try {
    await navigator.share({ files: [shareFile] });
  } catch (error) {
    if (error.name !== 'AbortError') {
      $('share').hidden = true;
      $('imageDialog').querySelector('[data-close]').focus();
    }
  }
};

async function exportImage(preview) {
  if (editor.busy || activeDialog) return;
  let url;
  try {
    setBusy(true);
    // PNG 编码期间可能自动打开保存弹窗，避免帮助弹窗同时占用焦点。
    $('help').disabled = true;
    const { width, height } = editor.view;
    const result = await trySizes(width, height, encodePNG);
    const name = (editor.fileName || t('sampleName')) + '-' + t('suffix') + '.png';
    const reduced = editor.reduced || result.reduced;
    url = URL.createObjectURL(result.value);
    const link = document.createElement('a');
    if (preview || !('download' in link)) {
      showResult(url, result.value, name, reduced, result.size);
    } else {
      link.download = name;
      link.href = url;
      document.body.appendChild(link);
      try {
        link.click();
      } catch {
        showResult(url, result.value, name, reduced, result.size);
        return;
      } finally {
        link.remove();
      }
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      saveNote(reduced ? 'reduced' : 'downloadHint', reduced ? result.size : '');
    }
  } catch (error) {
    if (url) URL.revokeObjectURL(url);
    console.warn(error);
    saveNote('saveError');
  } finally {
    $('help').disabled = false;
    setBusy(false);
  }
}
$('save').onclick = () => exportImage(false);
$('showImage').onclick = () => exportImage(true);
