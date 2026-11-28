// محرك «خيارات المزج» (Layer Style) على طريقة Photoshop.
// يعمل في فضاء المستند على صورة الطبقة، ويعتمد «تحويل المسافة» (Distance Transform) الدقيق
// لحساب الحدود والظلال والتوهج والبروز بحواف ناعمة وسريعة مهما كان الحجم.
import { mk, ctx2d } from '../core/canvas.js';

export const EFFECTS = [
  { id: 'dropShadow', label: 'ظل خارجي', en: 'Drop Shadow', outer: true },
  { id: 'innerShadow', label: 'ظل داخلي', en: 'Inner Shadow' },
  { id: 'outerGlow', label: 'توهج خارجي', en: 'Outer Glow', outer: true },
  { id: 'innerGlow', label: 'توهج داخلي', en: 'Inner Glow' },
  { id: 'bevel', label: 'بروز ونقش', en: 'Bevel & Emboss' },
  { id: 'satin', label: 'لمعان', en: 'Satin' },
  { id: 'colorOverlay', label: 'تعبئة لونية', en: 'Color Overlay' },
  { id: 'gradientOverlay', label: 'تدرج', en: 'Gradient Overlay' },
  { id: 'patternOverlay', label: 'ملمس / نقش', en: 'Pattern Overlay' },
  { id: 'stroke', label: 'حدود', en: 'Stroke' }
];

export function defaultEffect(id) {
  switch (id) {
    case 'dropShadow': return { on: true, color: '#000000', opacity: 75, blend: 'multiply', angle: 120, distance: 10, spread: 0, size: 10 };
    case 'innerShadow': return { on: true, color: '#000000', opacity: 75, blend: 'multiply', angle: 120, distance: 5, choke: 0, size: 5 };
    case 'outerGlow': return { on: true, color: '#ffffbe', opacity: 75, blend: 'screen', spread: 0, size: 15 };
    case 'innerGlow': return { on: true, color: '#ffffbe', opacity: 75, blend: 'screen', source: 'edge', choke: 0, size: 15 };
    case 'bevel': return { on: true, style: 'inner', depth: 100, direction: 'up', size: 10, soften: 0, angle: 120, altitude: 30, hiColor: '#ffffff', hiOpacity: 75, shColor: '#000000', shOpacity: 75 };
    case 'satin': return { on: true, color: '#000000', opacity: 50, blend: 'multiply', angle: 19, distance: 11, size: 14, invert: true };
    case 'colorOverlay': return { on: true, color: '#ff3b30', opacity: 100, blend: 'normal' };
    case 'gradientOverlay': return { on: true, type: 'linear', angle: 90, scale: 100, opacity: 100, blend: 'normal', reverse: false, stops: [{ c: '#000000', p: 0 }, { c: '#ffffff', p: 100 }] };
    case 'patternOverlay': return { on: true, pattern: 'dots', scale: 100, opacity: 100, blend: 'normal', color: '#000000', image: null };
    case 'stroke': return { on: true, size: 3, position: 'outside', fill: 'color', color: '#000000', opacity: 100, blend: 'normal', stops: [{ c: '#000000', p: 0 }, { c: '#ffffff', p: 100 }], angle: 90 };
  }
  return { on: true };
}

export function defaultStyle() {
  return { fill: 100, blendIf: { thisLo: 0, thisHi: 255, underLo: 0, underHi: 255 }, effects: {} };
}

/** هل للطبقة أي مؤثر فعّال أو مزج عام غير افتراضي؟ (لشارة fx) */
export function hasStyle(l) {
  const s = l?.style;
  if (!s) return false;
  if (s.fill !== 100) return true;
  const b = s.blendIf;
  if (b && (b.thisLo > 0 || b.thisHi < 255 || b.underLo > 0 || b.underHi < 255)) return true;
  return Object.values(s.effects || {}).some((e) => e?.on);
}
export function hasEffects(l) {
  return Object.values(l?.style?.effects || {}).some((e) => e?.on);
}

// ---------------------------------------------------------------- أدوات رقمية
const INF = 1e20;
function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k--;
      s = (f[q] + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) * (q - v[k]) + f[v[k]];
  }
}
/** مسافة إقليدية لأقرب بكسل «هدف» (خوارزمية Felzenszwalb). grid: 0 للهدف و INF لغيره */
export function edt(grid, W, H) {
  const n = Math.max(W, H);
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = grid[y * W + x];
    edt1d(f, H, d, v, z);
    for (let y = 0; y < H; y++) grid[y * W + x] = d[y];
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = grid[y * W + x];
    edt1d(f, W, d, v, z);
    for (let x = 0; x < W; x++) grid[y * W + x] = Math.sqrt(d[x]);
  }
  return grid;
}

/** يحسب ألفا الطبقة والمسافة من الخارج إلى الشكل (dOut) ومن الداخل إلى الحافة (dIn) */
function shapeInfo(lc) {
  const W = lc.width;
  const H = lc.height;
  const data = ctx2d(lc).getImageData(0, 0, W, H).data;
  const N = W * H;
  const a = new Float32Array(N);
  const gOut = new Float64Array(N);
  const gIn = new Float64Array(N);
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let i = 0; i < N; i++) {
    const al = data[i * 4 + 3] / 255;
    a[i] = al;
    const inside = al >= 0.5;
    gOut[i] = inside ? 0 : INF;
    gIn[i] = inside ? INF : 0;
    if (al > 0.03) {
      const x = i % W;
      const y = (i / W) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  edt(gOut, W, H);
  edt(gIn, W, H);
  // تنعيم الحافة: نصف بكسل من الألفا الأصلية
  for (let i = 0; i < N; i++) {
    if (gOut[i] > 0) gOut[i] = Math.max(0, gOut[i] - 0.5 + (0.5 - a[i]));
    if (gIn[i] > 0) gIn[i] = Math.max(0, gIn[i] - 0.5 + (a[i] - 0.5));
  }
  return { W, H, a, dOut: gOut, dIn: gIn, data, box: x1 < 0 ? null : { x0, y0, x1, y1 } };
}

const smooth = (e0, e1, x) => {
  if (e1 <= e0) return x < e0 ? 0 : 1;
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

function hexRgb(hx) {
  const n = parseInt((hx || '#000000').slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** يصنع لوحة بلون ثابت وألفا من مصفوفة */
function alphaCanvas(W, H, alpha, color, mul = 1) {
  const c = mk(W, H);
  const g = ctx2d(c);
  const img = g.createImageData(W, H);
  const d = img.data;
  const [r, gg, b] = hexRgb(color);
  for (let i = 0, j = 0; i < alpha.length; i++, j += 4) {
    const v = alpha[i] * mul;
    if (v <= 0) continue;
    d[j] = r;
    d[j + 1] = gg;
    d[j + 2] = b;
    d[j + 3] = Math.min(255, v * 255);
  }
  g.putImageData(img, 0, 0);
  return c;
}

const offsetOf = (angle, dist) => {
  const r = (angle * Math.PI) / 180;
  return [-Math.cos(r) * dist, Math.sin(r) * dist];
};

function blendOp(b) {
  return !b || b === 'normal' ? 'source-over' : b;
}

// ---------------------------------------------------------------- النقوش
const patternCache = new Map();
export const PATTERNS = [
  ['dots', 'نقاط'], ['lines', 'خطوط'], ['diagonal', 'خطوط مائلة'], ['grid', 'شبكة'], ['checker', 'مربعات'], ['noise', 'حبيبات'], ['paper', 'ورق'], ['image', 'من صورة…']
];
function patternTile(name, color, image) {
  if (name === 'image' && image) return image;
  const key = name + color;
  if (patternCache.has(key)) return patternCache.get(key);
  const S = 24;
  const c = mk(S, S);
  const g = ctx2d(c);
  g.fillStyle = color;
  g.strokeStyle = color;
  if (name === 'dots') {
    g.beginPath();
    g.arc(S / 2, S / 2, 4, 0, Math.PI * 2);
    g.fill();
  } else if (name === 'lines') g.fillRect(0, 0, S, 4);
  else if (name === 'diagonal') {
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(-4, S + 4);
    g.lineTo(S + 4, -4);
    g.moveTo(-4, 4);
    g.lineTo(4, -4);
    g.moveTo(S - 4, S + 4);
    g.lineTo(S + 4, S - 4);
    g.stroke();
  } else if (name === 'grid') {
    g.fillRect(0, 0, S, 2);
    g.fillRect(0, 0, 2, S);
  } else if (name === 'checker') {
    g.fillRect(0, 0, S / 2, S / 2);
    g.fillRect(S / 2, S / 2, S / 2, S / 2);
  } else {
    // حبيبات وورق: عشوائية ثابتة البذرة
    const big = mk(96, 96);
    const bg = ctx2d(big);
    const img = bg.createImageData(96, 96);
    let seed = name === 'paper' ? 7 : 3;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const [r, gg, b] = hexRgb(color);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = name === 'paper' ? Math.pow(rnd(), 3) * 0.6 : rnd() * 0.8;
      img.data[i] = r;
      img.data[i + 1] = gg;
      img.data[i + 2] = b;
      img.data[i + 3] = v * 255;
    }
    bg.putImageData(img, 0, 0);
    patternCache.set(key, big);
    return big;
  }
  patternCache.set(key, c);
  return c;
}

function gradientFill(g, e, box, W, H, scale) {
  const bx = box || { x0: 0, y0: 0, x1: W, y1: H };
  const cx = (bx.x0 + bx.x1) / 2;
  const cy = (bx.y0 + bx.y1) / 2;
  const hw = Math.max(1, (bx.x1 - bx.x0) / 2);
  const hh = Math.max(1, (bx.y1 - bx.y0) / 2);
  const k = (e.scale ?? 100) / 100;
  const r = (e.angle * Math.PI) / 180;
  let gr;
  if (e.type === 'radial') gr = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(hw, hh) * k);
  else if (e.type === 'angle' && g.createConicGradient) gr = g.createConicGradient(-r, cx, cy);
  else {
    const len = (Math.abs(Math.cos(r)) * hw + Math.abs(Math.sin(r)) * hh) * k;
    gr = g.createLinearGradient(cx - Math.cos(r) * len, cy + Math.sin(r) * len, cx + Math.cos(r) * len, cy - Math.sin(r) * len);
  }
  const stops = [...(e.stops || [])].sort((a, b) => a.p - b.p);
  for (const s of stops) gr.addColorStop(Math.max(0, Math.min(1, (e.reverse ? 100 - s.p : s.p) / 100)), s.c);
  return gr;
}

// ---------------------------------------------------------------- الرسم
/**
 * يحوّل صورة الطبقة (في فضاء المستند) إلى أجزاء مرسومة:
 * outer: [{canvas, opacity, blend}] تُرسم تحت الطبقة، و content: الطبقة مع مؤثراتها الداخلية والحدود.
 */
export function renderStyle(lc, style, scale) {
  const S = shapeInfo(lc);
  const { W, H, a, dOut, dIn, box } = S;
  const N = W * H;
  const fx = style.effects || {};
  const px = (v) => Math.max(0, (v || 0) * scale);
  const outer = [];

  // الظل الخارجي والتوهج الخارجي (تحت الطبقة)
  for (const id of ['dropShadow', 'outerGlow']) {
    const e = fx[id];
    if (!e?.on) continue;
    const size = px(e.size);
    const spread = (size * (e.spread || 0)) / 100;
    const al = new Float32Array(N);
    for (let i = 0; i < N; i++) al[i] = Math.max(a[i], 1 - smooth(spread, Math.max(spread + 0.75, size), dOut[i]));
    const c = alphaCanvas(W, H, al, e.color);
    if (id === 'dropShadow') {
      const [dx, dy] = offsetOf(e.angle, px(e.distance));
      const t = mk(W, H);
      ctx2d(t).drawImage(c, dx, dy);
      outer.push({ canvas: t, opacity: e.opacity / 100, blend: e.blend });
    } else outer.push({ canvas: c, opacity: e.opacity / 100, blend: e.blend });
  }

  // المحتوى: البكسلات بشفافية التعبئة ثم المؤثرات الداخلية مقصوصة على الشكل
  const content = mk(W, H);
  const cg = ctx2d(content);
  cg.globalAlpha = (style.fill ?? 100) / 100;
  cg.drawImage(lc, 0, 0);
  cg.globalAlpha = 1;
  const shapeMask = alphaCanvas(W, H, a, '#000000');
  const clip = (c) => {
    const g = ctx2d(c);
    g.globalCompositeOperation = 'destination-in';
    g.drawImage(shapeMask, 0, 0);
    return c;
  };
  const put = (c, opacity, blend) => {
    cg.save();
    cg.globalAlpha = opacity;
    cg.globalCompositeOperation = blendOp(blend);
    cg.drawImage(c, 0, 0);
    cg.restore();
  };

  // اللمعان
  if (fx.satin?.on) {
    const e = fx.satin;
    const size = Math.max(1, px(e.size));
    const [dx, dy] = offsetOf(e.angle, px(e.distance));
    const ins = new Float32Array(N);
    for (let i = 0; i < N; i++) ins[i] = smooth(0, size, dIn[i]);
    const ix = Math.round(dx);
    const iy = Math.round(dy);
    const al = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (a[i] <= 0) continue;
      const xa = x + ix, ya = y + iy, xb = x - ix, yb = y - iy;
      const va = xa >= 0 && ya >= 0 && xa < W && ya < H ? ins[ya * W + xa] : 0;
      const vb = xb >= 0 && yb >= 0 && xb < W && yb < H ? ins[yb * W + xb] : 0;
      const v = Math.abs(va - vb);
      al[i] = (e.invert ? 1 - v : v) * a[i];
    }
    put(alphaCanvas(W, H, al, e.color), e.opacity / 100, e.blend);
  }
  // النقش ثم التدرج ثم اللون (ترتيب Photoshop من الأسفل للأعلى)
  if (fx.patternOverlay?.on) {
    const e = fx.patternOverlay;
    const t = mk(W, H);
    const g = ctx2d(t);
    const tile = patternTile(e.pattern, e.color || '#000000', e.image);
    const pat = g.createPattern(tile, 'repeat');
    const k = ((e.scale ?? 100) / 100) * Math.max(scale, 0.05);
    pat.setTransform?.(new DOMMatrix([k, 0, 0, k, 0, 0]));
    g.fillStyle = pat;
    g.fillRect(0, 0, W, H);
    put(clip(t), e.opacity / 100, e.blend);
  }
  if (fx.gradientOverlay?.on) {
    const e = fx.gradientOverlay;
    const t = mk(W, H);
    const g = ctx2d(t);
    g.fillStyle = gradientFill(g, e, box, W, H, scale);
    g.fillRect(0, 0, W, H);
    put(clip(t), e.opacity / 100, e.blend);
  }
  if (fx.colorOverlay?.on) {
    const e = fx.colorOverlay;
    const t = mk(W, H);
    const g = ctx2d(t);
    g.fillStyle = e.color;
    g.fillRect(0, 0, W, H);
    put(clip(t), e.opacity / 100, e.blend);
  }
  // التوهج الداخلي
  if (fx.innerGlow?.on) {
    const e = fx.innerGlow;
    const size = Math.max(0.75, px(e.size));
    const choke = (size * (e.choke || 0)) / 100;
    const al = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (a[i] <= 0) continue;
      const t = smooth(choke, Math.max(choke + 0.75, size), dIn[i]);
      al[i] = (e.source === 'center' ? t : 1 - t) * a[i];
    }
    put(alphaCanvas(W, H, al, e.color), e.opacity / 100, e.blend);
  }
  // الظل الداخلي
  if (fx.innerShadow?.on) {
    const e = fx.innerShadow;
    const size = Math.max(0.75, px(e.size));
    const choke = (size * (e.choke || 0)) / 100;
    const ins = new Float32Array(N);
    for (let i = 0; i < N; i++) ins[i] = smooth(choke, Math.max(choke + 0.75, size), dIn[i]);
    const [dx, dy] = offsetOf(e.angle, px(e.distance));
    const ix = Math.round(dx);
    const iy = Math.round(dy);
    const al = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (a[i] <= 0) continue;
      const xs = x - ix, ys = y - iy;
      const v = xs >= 0 && ys >= 0 && xs < W && ys < H ? ins[ys * W + xs] : 0;
      al[i] = (1 - v) * a[i];
    }
    put(alphaCanvas(W, H, al, e.color), e.opacity / 100, e.blend);
  }
  // البروز والنقش
  if (fx.bevel?.on) {
    const e = fx.bevel;
    const size = Math.max(1, px(e.size));
    const hgt = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const inS = smooth(0, size, dIn[i]);
      const outS = 1 - smooth(0, size, dOut[i]);
      if (e.style === 'outer') hgt[i] = a[i] >= 0.5 ? 1 : outS;
      else if (e.style === 'emboss') hgt[i] = a[i] >= 0.5 ? 0.5 + 0.5 * inS : 0.5 * outS;
      else if (e.style === 'pillow') hgt[i] = a[i] >= 0.5 ? inS : outS;
      else hgt[i] = a[i] >= 0.5 ? inS : 0;
    }
    if (e.soften > 0) boxBlur(hgt, W, H, Math.round(px(e.soften)));
    const r = (e.angle * Math.PI) / 180;
    const alt = (e.altitude * Math.PI) / 180;
    const lx = Math.cos(r) * Math.cos(alt);
    const ly = -Math.sin(r) * Math.cos(alt);
    const lz = Math.sin(alt);
    const amp = (size * (e.depth ?? 100)) / 100 * (e.direction === 'down' ? -1 : 1);
    const hi = new Float32Array(N);
    const sh = new Float32Array(N);
    const inner = e.style === 'inner';
    const outerOnly = e.style === 'outer';
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const region = inner ? a[i] : outerOnly ? 1 - a[i] : 1;
      if (region <= 0) continue;
      let nx = -(hgt[i + 1] - hgt[i - 1]) * 0.5 * amp;
      let ny = -(hgt[i + W] - hgt[i - W]) * 0.5 * amp;
      const len = Math.hypot(nx, ny, 1);
      const shade = (nx * lx + ny * ly + lz) / len - lz;
      if (shade > 0) hi[i] = Math.min(1, shade * 1.6) * region;
      else sh[i] = Math.min(1, -shade * 1.6) * region;
    }
    put(alphaCanvas(W, H, hi, e.hiColor), e.hiOpacity / 100, 'screen');
    put(alphaCanvas(W, H, sh, e.shColor), e.shOpacity / 100, 'multiply');
  }
  // الحدود (فوق كل شيء)
  if (fx.stroke?.on) {
    const e = fx.stroke;
    const size = Math.max(0.5, px(e.size));
    const al = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      let v;
      if (e.position === 'inside') v = a[i] >= 0.5 ? 1 - smooth(size - 0.5, size + 0.5, dIn[i]) : 0;
      else if (e.position === 'center') v = a[i] >= 0.5 ? 1 - smooth(size / 2 - 0.5, size / 2 + 0.5, dIn[i]) : 1 - smooth(size / 2 - 0.5, size / 2 + 0.5, dOut[i]);
      else v = a[i] >= 0.5 ? 0 : (1 - smooth(size - 0.5, size + 0.5, dOut[i])) * (1 - a[i]);
      al[i] = v;
    }
    let sc = alphaCanvas(W, H, al, e.color);
    if (e.fill === 'gradient') {
      const t = mk(W, H);
      const g = ctx2d(t);
      g.fillStyle = gradientFill(g, { type: 'linear', angle: e.angle ?? 90, stops: e.stops, scale: 100 }, box, W, H, scale);
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(sc, 0, 0);
      sc = t;
    }
    put(sc, e.opacity / 100, e.blend);
  }
  return { outer, content, info: S };
}

function boxBlur(arr, W, H, r) {
  if (r < 1) return;
  const tmp = new Float32Array(arr.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < H; y++) {
      let s = 0;
      const row = y * W;
      for (let x = -r; x <= r; x++) s += arr[row + Math.min(W - 1, Math.max(0, x))];
      for (let x = 0; x < W; x++) {
        tmp[row + x] = s / (2 * r + 1);
        s += arr[row + Math.min(W - 1, x + r + 1)] - arr[row + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let y = -r; y <= r; y++) s += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
      for (let y = 0; y < H; y++) {
        arr[y * W + x] = s / (2 * r + 1);
        s += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
      }
    }
  }
}

/** المزج حسب السطوع (Blend If): يخفي بكسلات الطبقة حسب سطوعها أو سطوع ما تحتها */
export function blendIfMask(lc, backdrop, b) {
  const W = lc.width;
  const H = lc.height;
  const src = ctx2d(lc).getImageData(0, 0, W, H).data;
  const und = ctx2d(backdrop).getImageData(0, 0, W, H).data;
  const m = new Float32Array(W * H);
  const L = (d, j) => 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
  const feather = 12;
  const win = (v, lo, hi) => Math.min(lo <= 0 ? 1 : smooth(lo - feather, lo, v), hi >= 255 ? 1 : 1 - smooth(hi, hi + feather, v));
  for (let i = 0, j = 0; i < m.length; i++, j += 4) {
    m[i] = win(L(src, j), b.thisLo, b.thisHi) * (und[j + 3] < 8 ? 1 : win(L(und, j), b.underLo, b.underHi));
  }
  return alphaCanvas(W, H, m, '#000000');
}
