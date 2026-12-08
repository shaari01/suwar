// أدوات التحديد الجديدة (رسالة علي 8 ديسمبر): تحديد لون في الصورة كلها، والتحديد المغناطيسي.
// كل دالة ترجع Float32Array بحجم الطبقة (0..1).

/** كل البكسلات القريبة من اللون (في الصورة كلها، لا المتصلة فقط). tol بوحدات 0..255 */
export function colorRange(rgba, w, h, [r0, g0, b0], tol) {
  const out = new Float32Array(w * h);
  const t = Math.max(1, tol);
  const soft = t * 0.25 + 2;
  for (let i = 0, k = 0; i < out.length; i++, k += 4) {
    if (rgba[k + 3] < 8) continue;
    const dr = rgba[k] - r0;
    const dg = rgba[k + 1] - g0;
    const db = rgba[k + 2] - b0;
    const d = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
    out[i] = d <= t ? 1 : d < t + soft ? 1 - (d - t) / soft : 0;
  }
  return out;
}

/** لون البكسل (u,v) */
export function pixelAt(rgba, w, h, u, v) {
  const x = Math.min(w - 1, Math.max(0, Math.round(u)));
  const y = Math.min(h - 1, Math.max(0, Math.round(v)));
  const k = (y * w + x) * 4;
  return [rgba[k], rgba[k + 1], rgba[k + 2]];
}

export const toHex = ([r, g, b]) => '#' + [r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('');
export const fromHex = (hex) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  const n = m ? parseInt(m[1], 16) : 0xffffff;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};

/** مضلع (بإحداثيات الطبقة) إلى قناع */
export function polygonMask(pts, w, h, mk, ctx2d) {
  const c = mk(w, h);
  const g = ctx2d(c);
  g.fillStyle = '#fff';
  g.beginPath();
  pts.forEach((p, i) => (i ? g.lineTo(p.u, p.v) : g.moveTo(p.u, p.v)));
  g.closePath();
  g.fill();
  const d = g.getImageData(0, 0, w, h).data;
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
  return out;
}

/**
 * التحديد المغناطيسي (على طريقة «تحديد يدوي» في سامسونج): ترسم حلقة تقريبية حول العنصر،
 * فتؤخذ ألوان الخلفية من مسار الحلقة، ويُزال من داخلها كل ما يتصل بالحافة ويشبه الخلفية،
 * فيبقى العنصر بحدوده. الثقوب الداخلية بلون الخلفية تبقى من العنصر.
 */
export function magneticSelect(rgba, w, h, pts, tol, mk, ctx2d) {
  const R = polygonMask(pts, w, h, mk, ctx2d);
  // عينات ألوان الخلفية على مسار الحلقة
  const samples = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const n = Math.max(1, Math.ceil(Math.hypot(b.u - a.u, b.v - a.v) / 2));
    for (let j = 0; j < n; j++) {
      const u = a.u + ((b.u - a.u) * j) / n;
      const v = a.v + ((b.v - a.v) * j) / n;
      if (u < 0 || v < 0 || u >= w || v >= h) continue;
      const k = ((v | 0) * w + (u | 0)) * 4;
      if (rgba[k + 3] < 8) continue;
      samples.push([rgba[k], rgba[k + 1], rgba[k + 2]]);
    }
  }
  if (!samples.length) return R;
  const centers = kmeans(samples.length > 1500 ? samples.filter((_, i) => i % Math.ceil(samples.length / 1500) === 0) : samples, 8);
  const t2 = tol * tol * 3;
  const bgLike = (i) => {
    const k = i * 4;
    if (rgba[k + 3] < 8) return true;
    for (const c of centers) {
      const dr = rgba[k] - c[0];
      const dg = rgba[k + 1] - c[1];
      const db = rgba[k + 2] - c[2];
      if (dr * dr + dg * dg + db * db <= t2) return true;
    }
    return false;
  };
  // حدود المنطقة
  let x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (const p of pts) {
    x0 = Math.min(x0, p.u); y0 = Math.min(y0, p.v); x1 = Math.max(x1, p.u); y1 = Math.max(y1, p.v);
  }
  x0 = Math.max(0, Math.floor(x0) - 1); y0 = Math.max(0, Math.floor(y0) - 1);
  x1 = Math.min(w - 1, Math.ceil(x1) + 1); y1 = Math.min(h - 1, Math.ceil(y1) + 1);
  // الخلفية: ما يشبه ألوان الحافة ويتصل بها من داخل الحلقة
  const bg = new Uint8Array(w * h);
  const q = new Int32Array((x1 - x0 + 1) * (y1 - y0 + 1) + 4);
  let qh = 0, qt = 0;
  const inside = (i) => R[i] > 0.5;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = y * w + x;
      if (!inside(i)) continue;
      const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 || !inside(i - 1) || !inside(i + 1) || !inside(i - w) || !inside(i + w);
      if (edge && bgLike(i)) { bg[i] = 1; q[qt++] = i; }
    }
  }
  while (qh < qt) {
    const i = q[qh++];
    const x = i % w;
    const y = (i / w) | 0;
    const nb = [x > x0 ? i - 1 : -1, x < x1 ? i + 1 : -1, y > y0 ? i - w : -1, y < y1 ? i + w : -1];
    for (const j of nb) {
      if (j < 0 || bg[j] || !inside(j) || !bgLike(j)) continue;
      bg[j] = 1;
      q[qt++] = j;
    }
  }
  const out = new Float32Array(w * h);
  let n = 0;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const i = y * w + x;
    if (inside(i) && !bg[i]) { out[i] = 1; n++; }
  }
  if (n < 16) return R; // لم يُعثر على عنصر مختلف عن الخلفية: تبقى الحلقة نفسها
  // حافة ناعمة بكسل واحد
  return soften(out, w, h, x0, y0, x1, y1);
}

function soften(m, w, h, x0, y0, x1, y1) {
  const o = new Float32Array(m);
  for (let y = Math.max(1, y0); y <= Math.min(h - 2, y1); y++) for (let x = Math.max(1, x0); x <= Math.min(w - 2, x1); x++) {
    const i = y * w + x;
    o[i] = (m[i] * 4 + m[i - 1] + m[i + 1] + m[i - w] + m[i + w]) / 8;
  }
  return o;
}

function kmeans(s, k) {
  k = Math.min(k, s.length);
  let c = Array.from({ length: k }, (_, i) => s[Math.floor((i * s.length) / k)].slice());
  for (let it = 0; it < 6; it++) {
    const acc = c.map(() => [0, 0, 0, 0]);
    for (const p of s) {
      let bi = 0, bd = Infinity;
      for (let j = 0; j < k; j++) {
        const d = (p[0] - c[j][0]) ** 2 + (p[1] - c[j][1]) ** 2 + (p[2] - c[j][2]) ** 2;
        if (d < bd) { bd = d; bi = j; }
      }
      const a = acc[bi];
      a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++;
    }
    c = c.map((cc, j) => (acc[j][3] ? [acc[j][0] / acc[j][3], acc[j][1] / acc[j][3], acc[j][2] / acc[j][3]] : cc));
  }
  return c;
}
