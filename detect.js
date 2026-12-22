const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const SAMPLE_LIMIT = 432;
const EDGE_DELTA = 34;
const MODEL_TIMEOUT_MS = 15000;
const MODEL_COOLDOWN_MS = 60000;
const PIXEL_FLAT_RATIO = 0.84, PIXEL_EDGE_RATIO = 0.71;
const MIN_FACE_SCORE = 0.52, MIN_OBJECT_SCORE = 0.32;

function sample(image, allowFallback = false) {
  const canvas = document.createElement('canvas');
  try {
    return readSample(image, canvas);
  } catch (error) {
    releaseCanvas(canvas);
    if (!allowFallback) throw error;
    console.warn('Sampling unavailable', error);
    return null;
  }
}

function readSample(image, canvas) {
  const scale = Math.min(1, SAMPLE_LIMIT / Math.max(image.width, image.height));
  const w = (canvas.width = Math.max(1, Math.round(image.width * scale)));
  const h = (canvas.height = Math.max(1, Math.round(image.height * scale)));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(image, 0, 0, w, h);
  const { data } = ctx.getImageData(0, 0, w, h);
  function delta(i, j) {
    if (data[i + 3] < 60 && data[j + 3] < 60) return 0;
    return Math.max(...[0, 1, 2, 3].map((k) => Math.abs(data[i + k] - data[j + k])));
  }

  // 像素画的跳色边缘集中在少数行列。低分辨率手绘图的边缘通常分散得多。
  const cols = new Uint16Array(w),
    rows = new Uint16Array(h);
  let flat = 0,
    border = 0;
  for (let y = 1; y < h; y++)
    for (let x = 1; x < w; x++) {
      const i = 4 * (y * w + x),
        dx = delta(i, i - 4),
        dy = delta(i, i - 4 * w);
      if (dx > EDGE_DELTA) cols[x]++;
      if (dy > EDGE_DELTA) rows[y]++;
      if (dx < 9 && dy < 9) flat++;
      if (x === 1 || x === w - 1 || y === 1) border += +(delta(i, 0) < 36);
    }
  function concentration(counts) {
    const sorted = [...counts].sort((a, b) => b - a);
    return (
      sorted.slice(0, Math.ceil(counts.length * 0.12)).reduce((a, b) => a + b, 0) /
      Math.max(
        1,
        sorted.reduce((a, b) => a + b, 0),
      )
    );
  }
  const crisp = (concentration(cols) + concentration(rows)) / 2;
  const pixel = (flat > w * h * PIXEL_FLAT_RATIO && crisp > PIXEL_EDGE_RATIO) || (Math.max(w, h) <= 100 && flat > w * h * 0.42);
  // 寻找能解释大部分强边缘的最粗网格，区分放大过的低分辨率头像。
  let grid = 0;
  if (pixel) {
    for (let n = 12; n <= 40; n++) {
      let hits = 0,
        total = 0;
      for (let x = 1; x < w; x++) {
        total += cols[x];
        if (Math.abs(x - (Math.round((x * n) / w) * w) / n) <= Math.max(1, (w / n) * 0.09)) hits += cols[x];
      }
      if (hits > total * 0.91) {
        grid = n;
        break;
      }
    }
  }
  return { canvas, w, h, data, delta, pixel, grid, plain: border > (2 * h + w) * 0.63 };
}

// 多色像素背景常由横向色带或重复图案构成，只忽略两侧都频繁出现的颜色。
function pixelForeground({ data, w, h }) {
  const colors = new Uint32Array(data.buffer);
  const count = (x) => {
    const counts = new Map();
    for (let y = 0; y < h; y++) {
      const color = colors[y * w + x];
      counts.set(color, (counts.get(color) || 0) + 1);
    }
    return counts;
  };
  const left = count(0), right = count(w - 1);
  const background = new Set([...left.keys()].filter(color =>
    left.get(color) >= h * 0.08 && right.get(color) >= h * 0.08));
  if (!background.size) return null;
  return (i) => data[i + 3] >= 60 && !background.has(colors[i / 4]);
}

function silhouette({ w, h, data, delta, pixel }, foreground = (i) => delta(i, 0) > 39) {
  const lines = [];
  let center = w / 2;
  for (let y = 0; y < h; y++) {
    // 只跟踪头顶连通的横截面，忽略悬在两侧的道具和小块噪声。
    const runs = [];
    let start = -1,
      end = -1;
    for (let x = 0; x <= w; x++) {
      if (x < w && foreground(4 * (y * w + x))) {
        if (start < 0) start = x;
        end = x + 1;
      } else if (start >= 0 && (x === w || x - end > w * 0.115)) {
        if (end - start >= w * 0.045) runs.push({ x: (start + end) / 2, width: end - start, y });
        start = -1;
      }
    }
    const merit = (r) => r.width - Math.abs(r.x - center) * 1.3;
    const row = runs.sort((a, b) => merit(b) - merit(a))[0];
    if (!row || merit(row) < -w * 0.08) continue;
    if (!lines.length && row.width < w * 0.105) continue;
    lines.push(row);
    center = row.x;
  }
  if (lines.length < h * 0.16) return null;
  const top = lines[0].y,
    unit = Math.min(w, h);
  const band = (a, b) => lines.filter((r) => r.y >= top + unit * a && r.y < top + unit * b);
  function internal(rows) {
    const inner = rows.filter((r) => r.x - r.width / 2 > 0 && r.x + r.width / 2 < w);
    return inner.length ? inner : rows;
  }
  const upper = internal(band(0.045, 0.15)),
    lower = internal(band(0.18, 0.31));
  if (!upper.length || !lower.length) return null;
  let x = median(upper.map((r) => r.x)),
    width = median(upper.map((r) => r.width));
  const middle = median(lower.map((r) => r.x));
  const crown = band(0, 0.065);
  const axis = crown.length ? median(crown.map((r) => r.x)) : x;
  let shift = (middle - x) / width;
  let y = top + width * 0.125;
  // 已有平顶帽或皇冠时，用连续宽帽檐或高耸的冠尖来定位下沿。
  const ledge = lower.filter((r) => r.width > width * 1.24 && r.width < width * 1.65);
  if (pixel && ledge.length > unit * 0.04 && Math.abs(shift) > 0.07) {
    y = ledge[ledge.length - 1].y + 1;
    const base = x;
    x = median(ledge.map((r) => r.x));
    width = median(ledge.map((r) => r.width));
    shift = (x - base) / width;
  } else if (!pixel && (lines[0].width < width * 0.46 || top < unit * 0.19)) {
    y = Math.min(0.36 * unit, top + 0.55 * width);
    shift = 0;
  }
  if (width < w * 0.13) return null;
  // 眼镜、眼白等高亮区域的重心常偏向面朝的一侧。
  let sum = 0,
    count = 0;
  for (const row of band(0.06, 0.26)) {
    for (let i = Math.floor(row.x - row.width / 2); i < row.x + row.width / 2; i++) {
      const p = 4 * (row.y * w + i);
      if (data[p] > 215 && data[p + 1] > 210 && data[p + 2] > 145 && data[p + 3] > 160) {
        sum += i;
        count++;
      }
    }
  }
  if (pixel && count > w * h * 0.005 && Math.abs(shift) < 0.08) shift = (sum / count - axis) / width;
  const facing = Math.abs(shift) > 0.058 ? Math.sign(shift) : 0;
  return { x, y, width: width * 1.07, facing, angle: 0, kind: 'outline' };
}

function withTimeout(task, ms = MODEL_TIMEOUT_MS) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('Detection timed out')), ms);
  });
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}

async function createModel() {
  if (!window.LocalHuman) {
    const script = document.createElement('script');
    script.src = 'vendor/human-local.js';
    try {
      await withTimeout(new Promise((resolve, reject) => {
        script.onload = resolve;
        script.onerror = () => reject(new Error('Cannot load local model'));
        document.head.append(script);
      }));
    } finally {
      script.onload = script.onerror = null;
      script.remove();
    }
  }
  const off = { enabled: false };
  return new window.LocalHuman({
    backend: 'wasm',
    wasmPath: 'models/',
    modelBasePath: 'models/',
    cacheModels: false,
    filter: off,
    body: off,
    hand: off,
    gesture: off,
    cacheSensitivity: 0,
    face: {
      detector: { scale: 1, maxDetected: 5, minConfidence: MIN_FACE_SCORE, skipFrames: 0 },
      mesh: off,
      iris: off,
      description: off,
      emotion: off,
    },
    object: { enabled: true, minConfidence: MIN_OBJECT_SCORE, skipFrames: 0 },
  });
}

function validDetection(result) {
  // Human 有时正常返回带 error 的空结果，这与没有检测到主体不同。
  if (!result || result.error || !Array.isArray(result.face) || !Array.isArray(result.object)) return false;
  const validBox = item => item && Number.isFinite(item.score) && Array.isArray(item.box) &&
    item.box.length >= 4 && item.box.slice(0, 4).every(Number.isFinite) && item.box[2] > 0 && item.box[3] > 0;
  return result.object.every(validBox) && result.face.every(face => {
    if (!validBox(face) || !Array.isArray(face.mesh) || face.mesh.length < 3) return false;
    const [a, b, nose] = face.mesh;
    return [a, b, nose].every(p => p && Number.isFinite(p[0]) && Number.isFinite(p[1])) &&
      (a[0] !== b[0] || a[1] !== b[1]);
  });
}

let modelPromise, modelFailures = 0, modelRetryAt = 0;
async function detectPhoto(canvas) {
  // 连续失败后短暂跳过模型，避免每次换图都等待超时。
  if (Date.now() < modelRetryAt || !window.WebAssembly || !window.fetch || !window.Response)
    throw new Error('Local model unavailable');
  if (!modelPromise) modelPromise = createModel();
  const pending = modelPromise;
  try {
    const model = await pending;
    const result = await withTimeout(model.detect(canvas));
    if (!validDetection(result)) throw new Error('Invalid detection result');
    modelFailures = 0;
    return result;
  } catch (error) {
    // 仅保留可用实例，下次上传或切回头部模式时允许重试。
    if (modelPromise === pending) {
      modelPromise = null;
      if (++modelFailures >= 3) {
        modelRetryAt = Date.now() + MODEL_COOLDOWN_MS;
        modelFailures = 0;
      }
    }
    throw error;
  }
}

function facePosition({ mesh, box }) {
  const [a, b, nose] = mesh;
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    dist = Math.hypot(dx, dy);
  const cx = (a[0] + b[0]) / 2,
    cy = (a[1] + b[1]) / 2;
  const width = Math.max(box[2] * 1.16, dist * 2.65);
  const yaw = ((nose[0] - cx) * dx + (nose[1] - cy) * dy) / (dist * dist);
  return {
    x: cx + dy * 0.78,
    y: cy - Math.min(width * 0.175, dx * 0.58),
    width,
    facing: Math.abs(yaw) > 0.12 ? Math.sign(yaw) : 0,
    angle: clamp((Math.atan2(dy, dx) * 180) / Math.PI, -45, 45),
    kind: 'face',
  };
}

function animalPosition({ box: [left, top, bw, bh], label }, { data, w, h }) {
  const person = label === 'person';
  let width = Math.min(bw * (person ? 0.55 : 0.8), bh * (person ? 0.31 : 0.94));
  // 物体框含躯干。在框的上半部搜索左右对称、对比度高的眼部区域。
  const gray = (x, y) => data[4 * (clamp(Math.round(y), 0, h - 1) * w + clamp(Math.round(x), 0, w - 1)) + 1];
  // 全身照的尾巴、四肢会拉宽框。用顶部强边缘的分位数确定头部范围。
  const edges = [];
  const extent = Math.min(bw, bh);
  for (let v = top; v < top + extent * 0.17; v++)
    for (let u = left + 2; u < left + bw - 2; u++) {
      if (Math.abs(gray(u - 2, v) - gray(u + 2, v)) + Math.abs(gray(u, v - 2) - gray(u, v + 2)) > 58)
        edges.push(u);
    }
  let axis = left + bw / 2;
  if (edges.length > extent * 0.25) {
    edges.sort((a, b) => a - b);
    const lo = edges[Math.floor(edges.length * 0.04)],
      hi = edges[Math.floor(edges.length * 0.96)];
    axis = (lo + hi) / 2;
    width = clamp((hi - lo) * 1.32, Math.min(width, extent * 0.36), width);
  }
  let x = axis,
    y = top + width * 0.26,
    best = -Infinity;
  for (let i = -10; i <= 10; i++)
    for (let j = 0; j <= 7; j++) {
      const cx = axis + i * width * 0.023,
        cy = top + width * (0.285 + j * 0.032);
      let score = -Math.abs(i) * 1.1 - j * 0.65;
      for (let k = -2; k <= 2; k++)
        for (let l = 2; l <= 8; l++) {
          const d = width * l * 0.04,
            row = cy + k * width * 0.045;
          const a = gray(cx - d, row),
            b = gray(cx + d, row);
          score +=
            (Math.abs(a - gray(cx - d, row + width * 0.06)) +
              Math.abs(b - gray(cx + d, row + width * 0.06))) *
              0.035 -
            Math.abs(a - b) * 0.05;
        }
      if (score > best) {
        best = score;
        x = cx;
        y = cy - width * 0.19;
      }
    }
  // 侧脸的眼鼻细节偏向头部的一侧，耳朵在相反一侧。
  let sum = 0,
    weight = 0;
  for (let v = top + width * 0.28; v < top + width * 0.63; v++)
    for (let u = axis - width * 0.39; u < axis + width * 0.39; u++) {
      const energy = Math.abs(gray(u - 1, v) - gray(u + 1, v)) + Math.abs(gray(u, v - 1) - gray(u, v + 1));
      sum += u * energy ** 2;
      weight += energy ** 2;
    }
  const offset = weight ? (sum / weight - axis) / width : (x - axis) / width;
  x = axis + (x - axis) * 0.48;
  y = clamp(y, top + width * 0.135, top + width * 0.235);
  return {
    x,
    y,
    width,
    facing: Math.abs(offset) > 0.045 ? Math.sign(offset) : 0,
    angle: 0,
    kind: person ? 'person' : 'animal',
  };
}

function estimatedFit(w, h) {
  return { x: w / 2, y: h * 0.32, width: Math.min(w * 0.57, h * 0.68), angle: 0, facing: 0, kind: 'fallback' };
}

async function locate(image, s = sample(image, true)) {
  if (!s) return { ...estimatedFit(image.width, image.height), pixel: false, step: 0, modelFailed: true };
  try {
    return await locateSample(image, s);
  } finally {
    releaseCanvas(s.canvas);
  }
}

async function locateSample(image, s) {
  const { w, h, pixel } = s;
  let modelFailed = false;
  let hat = s.plain ? silhouette(s) : null;
  if (pixel && (!hat || hat.width >= w)) {
    const foreground = pixelForeground(s);
    if (foreground) hat = silhouette(s, foreground);
  }
  if (!pixel) {
    try {
      const result = await detectPhoto(s.canvas);
      const rank = (f) => f.score * f.box[2] * f.box[3];
      const face = result.face.sort((a, b) => rank(b) - rank(a))[0];
      const object = result.object
        .filter((o) => /^(person|cat|dog|bird|horse|sheep|cow|bear|elephant|zebra|giraffe)$/.test(o.label))
        .sort((a, b) => rank(b) - rank(a))[0];
      // 宠物毛色有时会被误检成小人脸，优先采用占主导的动物框。
      const pet = object && object.label !== 'person';
      if (face && !(pet && rank(object) > rank(face) * 3)) hat = facePosition(face);
      else if (object) hat = animalPosition(object, s);
    } catch (error) {
      modelFailed = true;
      console.warn('照片模型不可用', error);
    }
  }
  if (!hat) hat = estimatedFit(w, h);
  hat.width = Math.min(hat.width, w * 0.81);
  const wide = pixel && s.grid && (hat.width * s.grid) / w <= 22 ? 0.8 : 0.7;
  const left = hat.facing < 0 ? 0.5 : wide,
    right = hat.facing < 0 ? wide : 0.5;
  hat.width = Math.min(hat.width, (hat.x + w * 0.025) / left, (w - hat.x + w * 0.025) / right);
  hat.x = clamp(hat.x, left * hat.width, w - right * hat.width);
  hat.y = Math.max(hat.y, hat.width * 0.355);
  const scale = image.width / w;
  const step = s.grid ? image.width / s.grid : 0;
  return { ...hat, modelFailed, pixel, step, x: hat.x * scale, y: hat.y * image.height / h, width: hat.width * scale };
}
