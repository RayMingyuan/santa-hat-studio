const pointers = new Map();
let gesture, lastTap, compareId;

function move(dx, dy) {
  Object.assign(editor.settings.offsets[editor.shape], { dx, dy });
  render();
}

function cancelGesture() {
  pointers.clear();
  gesture = lastTap = null;
  compare(false);
}

function geometry() {
  const [a, b] = pointers.values();
  if (!b) return { x: a.x, y: a.y };
  return {
    x: (a.x + b.x) / 2, y: (a.y + b.y) / 2,
    distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

// 每次手指数变化都重新取基准，避免双指松开一根时帽子跳动。
function startGesture(tap) {
  const { width, height } = editor.view;
  gesture = {
    ...geometry(), ...editor.settings.offsets[editor.shape],
    size: editor.settings.size, rotation: editor.settings.angle, tap, time: Date.now(),
    scale: Math.max(width / photo.clientWidth, height / photo.clientHeight),
  };
}
function beginPoint(id, x, y) {
  if (editor.busy || pointers.size >= 2) return;
  pointers.set(id, { x, y });
  if (pointers.size === 2) lastTap = null;
  startGesture(pointers.size === 1);
  message('');
}
function updatePoint(id, x, y) {
  if (!pointers.has(id)) return;
  pointers.set(id, { x, y });
  const current = geometry();
  const dx = current.x - gesture.x, dy = current.y - gesture.y;
  if (Math.hypot(dx, dy) > 6) gesture.tap = false;
  if (pointers.size === 2) {
    const delta = current.angle - gesture.angle;
    const degrees = Math.atan2(Math.sin(delta), Math.cos(delta)) * 180 / Math.PI;
    editor.settings.size = clamp(Math.round(gesture.size * current.distance / gesture.distance), +$('size').min, +$('size').max);
    editor.settings.angle = clamp(Math.round(gesture.rotation + degrees), +$('angle').min, +$('angle').max);
    if (editor.settings.angle !== gesture.rotation) editor.settings.manualAngle = true;
    updateSliders();
  }
  move(gesture.dx + dx * gesture.scale, gesture.dy + dy * gesture.scale);
}
function endPoint(id, canceled) {
  if (!pointers.delete(id)) return;
  if (pointers.size) return startGesture(false);
  const now = Date.now();
  if (!canceled && gesture.tap && now - gesture.time < 350) {
    if (lastTap && now - lastTap.time < 350 && Math.hypot(gesture.x - lastTap.x, gesture.y - lastTap.y) < 28) {
      move(0, 0);
      lastTap = null;
    } else lastTap = { x: gesture.x, y: gesture.y, time: now };
  } else lastTap = null;
  gesture = null;
}

let compareContext;
function compare(value) {
  if (!value) compareId = null;
  if (editor.comparing === value) return;
  try {
    // 用开始对比时的画布恢复底色，不在松开时重新申请上下文。
    if (editor.background) {
      if (value) compareContext = $('base').getContext('2d');
      if (!compareContext) throw new Error('Preview canvas unavailable');
      drawBase(compareContext, editor.view, editor.source, value ? '' : editor.background);
    }
    editor.comparing = value;
    photo.style.opacity = value ? '0' : '1';
    drawThumbnail();
  } catch (error) {
    console.warn(error);
    editor.comparing = false;
    photo.style.opacity = '1';
    colorError('backgroundError');
    if (compareContext) {
      try { drawBase(compareContext, editor.view); } catch (e) { console.warn(e); }
    }
  } finally {
    if (!editor.comparing) compareContext = null;
  }
}
function capture(element, id) {
  try {
    if (element.setPointerCapture) element.setPointerCapture(id);
  } catch { /* 指针已离开时仍由窗口监听结束事件。 */ }
}
const compareButton = $('compare');
if (window.PointerEvent) {
  photo.onpointerdown = (e) => {
    if (e.button !== 0) return;
    beginPoint(e.pointerId, e.clientX, e.clientY);
    capture(photo, e.pointerId);
  };
  compareButton.onpointerdown = (e) => {
    if (e.button !== 0 || editor.busy) return;
    compareId = e.pointerId;
    capture(compareButton, compareId);
    compare(true);
  };
  window.addEventListener('pointermove', e => updatePoint(e.pointerId, e.clientX, e.clientY));
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    window.addEventListener(type, e => {
      endPoint(e.pointerId, type !== 'pointerup');
      if (e.pointerId === compareId) compare(false);
    });
  }
} else {
  photo.onmousedown = e => { if (!e.button) beginPoint(0, e.clientX, e.clientY); };
  window.addEventListener('mousemove', e => updatePoint(0, e.clientX, e.clientY));
  window.addEventListener('mouseup', () => { endPoint(0, false); compare(false); });
  for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    photo.addEventListener(type, e => {
      e.preventDefault();
      for (const p of Array.from(e.changedTouches)) {
        if (type === 'touchstart') beginPoint(p.identifier, p.clientX, p.clientY);
        else if (type === 'touchmove') updatePoint(p.identifier, p.clientX, p.clientY);
        else endPoint(p.identifier, type === 'touchcancel');
      }
    }, { passive: false });
  }
  compareButton.onmousedown = compareButton.ontouchstart = () => compare(true);
  compareButton.ontouchend = compareButton.ontouchcancel = () => compare(false);
}

window.addEventListener('blur', cancelGesture);
photo.onkeydown = (e) => {
  const direction = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
  if (!direction || editor.busy) return;
  e.preventDefault();
  const step = Math.max(1, editor.view.width / 500) * (e.shiftKey ? 10 : 1);
  const { dx, dy } = editor.settings.offsets[editor.shape];
  move(dx + step * direction[0], dy + step * direction[1]);
};
compareButton.onkeydown = (e) => {
  if ([' ', 'Enter'].includes(e.key)) compare(true);
};
compareButton.onkeyup = compareButton.onblur = () => compare(false);
compareButton.oncontextmenu = (e) => e.preventDefault();
