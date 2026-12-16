// أداة القص: الذكاء الاصطناعي، والنقر، والفرشاة، وفرشاة الشعر، والقص بالإصبع (لاسو)
import { h, iconBtn, slider, toast, busy, selectBox } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { layerMatrix, invertMatrix, applyMatrix } from '../core/doc.js';
import { mk, ctx2d, cloneCanvas, getData, maskToCanvas, canvasToMask, filledMask } from '../core/canvas.js';
import { selectSubject, saliency, warmup } from '../ai/segment.js';
import { componentAt, regionGrow, combineMasks, matteRegion, u8ToF32, f32ToU8 } from '../img/mask.js';
import { colorRange, pixelAt, toHex, fromHex, magneticSelect } from '../img/select2.js';

export const VIEW_MODES = [
  ['normal', 'عادي'],
  ['overlay', 'قناع أحمر'],
  ['white', 'على أبيض'],
  ['black', 'على أسود'],
  ['red', 'على أحمر'],
  ['checker', 'على شفاف']
];

export class CutTool {
  constructor() {
    this.label = 'القص';
    this.mode = 'brush'; // layer | click | color | magnetic | rect | ellipse | triangle (والقديمة: brush | hair | lasso)
    this.op = 'new'; // new (تحديد جديد) | add (إضافة) | sub (طرح)
    this.color = '#ffffff';
    this.last = null; // آخر تحديد بالنقر أو باللون: يُعاد حسابه عند تغيير الدرجات
    this.size = 40; // بكسل على الشاشة
    this.hardness = 70;
    this.opacity = 100; // شفافية الفرشاة (منزلق جانبي على التابلت)
    this.tolerance = 30;
    this.view = 'overlay';
    this.stroke = null;
    this.wantsCoalesced = true;
  }

  get layer() {
    const l = this.app.selected;
    return l && l.type === 'image' ? l : null;
  }

  activate() {
    warmup();
    this.app.requestRender();
  }

  deactivate() {
    this.app.viewport?.draw();
  }

  onSelect() {
    this.app.emit('tool-options');
  }

  options() {
    const app = this.app;
    const seg = (items, cur, set, testid) =>
      h('div', { class: 'segmented', 'data-testid': testid }, items.map(([v, label, ic]) =>
        h('button', { type: 'button', class: v === cur ? 'on' : '', 'data-v': v, onclick: () => { set(v); app.emit('tool-options'); } }, ic ? icon(ic, 22) : null, label)));
    const wrap = h('div', { class: 'row', style: { flexWrap: 'nowrap' } },
      h('button', { class: 'btn primary', type: 'button', 'data-testid': 'ai-subject', onclick: () => this.runSubject() }, icon('ai', 22), ' اختر العنصر الرئيسي'),
      seg([['click', 'نقر', 'click'], ['brush', 'فرشاة', 'brush'], ['hair', 'شعر', 'waves'], ['lasso', 'بالإصبع', 'lasso'], ['rect', 'مستطيل', 'square'], ['ellipse', 'بيضاوي', 'circle']], this.mode, (v) => (this.mode = v), 'cut-mode'),
      seg([['add', 'إضافة', 'plus'], ['sub', 'طرح', 'erase']], this.op, (v) => (this.op = v), 'cut-op'),
      this.mode === 'click'
        ? slider({ label: 'تسامح اللون', min: 5, max: 100, value: this.tolerance, onInput: (v) => (this.tolerance = v) })
        : this.mode === 'lasso' || this.mode === 'rect' || this.mode === 'ellipse' ? null : slider({ label: 'حجم الفرشاة', min: 4, max: 300, value: this.size, testid: 'brush-size', onInput: (v) => { this.size = v; app.viewport.draw(); } }),
      this.mode === 'brush' ? slider({ label: 'الصلابة', min: 0, max: 100, value: this.hardness, unit: '٪', onInput: (v) => (this.hardness = v) }) : null,
      selectBox(VIEW_MODES, this.view, (v) => { this.view = v; app.viewport.draw(); }, { testid: 'cut-view' }),
      iconBtn('contrast__Rewind', 'عكس', () => this.invert(), { testid: 'mask-invert' }),
      iconBtn('reset', 'مسح القناع', () => this.clearMask(), { testid: 'mask-clear' }),
      iconBtn('copy', 'نسخ المقصوص', () => this.extract(), { testid: 'mask-extract', title: 'نسخ العنصر المقصوص إلى طبقة جديدة' })
    );
    if (!this.layer) return h('div', { class: 'row' }, h('span', { class: 'hint' }, 'اختر طبقة صورة أولًا من لوحة الطبقات، ثم اقصص منها العنصر.'));
    return wrap;
  }

  // ---------- العمليات ----------
  setMask(l, f32, label) {
    const c = maskToCanvas(f32ToU8(f32), l.src.width, l.src.height);
    this.app.edit(label, () => {
      l.mask = c;
      l.maskOn = true;
    });
  }

  currentMaskF32(l, def = 1) {
    if (l.mask) return u8ToF32(canvasToMask(l.mask));
    const f = new Float32Array(l.src.width * l.src.height);
    f.fill(def);
    return f;
  }

  /** يدمج قناعًا جديدًا مع التحديد الحالي حسب العملية (جديد، إضافة، طرح) */
  combine(l, m, base) {
    const W = l.src.width;
    const H = l.src.height;
    const mode = this.op === 'new' ? 'replace' : this.op;
    const b = base === undefined ? (l.mask && this.op !== 'new' ? this.currentMaskF32(l) : null) : base;
    return combineMasks(mode === 'sub' && !b ? new Float32Array(W * H).fill(1) : b, m, mode);
  }

  applyOp(l, m, label) {
    this.setMask(l, this.combine(l, m), label);
  }

  /** يعيد حساب آخر تحديد بالنقر أو باللون بعد تغيير الدرجات أو اللون (ضمن خطوة التراجع نفسها) */
  recompute() {
    const s = this.last;
    const l = this.layer;
    if (!s || !l || s.l !== l) return;
    const m = this.buildLast(s);
    if (!m) return;
    const op = this.op;
    this.op = s.op;
    const res = this.combine(l, m, s.base);
    this.op = op;
    l.mask = maskToCanvas(f32ToU8(res), l.src.width, l.src.height);
    l.maskOn = true;
    this.app.renderer.invalidate(l.id);
    this.app.changed({ save: false, structure: false });
  }

  buildLast(s) {
    const l = s.l;
    const W = l.src.width;
    const H = l.src.height;
    const rgba = getData(l.src).data;
    if (s.kind === 'click') return regionGrow(rgba, W, H, s.u, s.v, this.tolerance);
    if (s.kind === 'color') return colorRange(rgba, W, H, fromHex(this.color), this.tolerance);
    return null;
  }

  /** تحديد اللون في الصورة كلها، من لون مختار */
  selectColor(hex) {
    const l = this.layer;
    if (!l) return;
    this.color = hex || this.color;
    const base = l.mask && this.op !== 'new' ? this.currentMaskF32(l) : null;
    this.last = { kind: 'color', l, base, op: this.op };
    this.applyOp(l, this.buildLast(this.last), 'تحديد لون');
  }

  /** تحديد طبقة كاملة (حسب شفافيتها) في مساحة الطبقة المحددة */
  layerAlpha(l, src) {
    const W = l.src.width;
    const H = l.src.height;
    if (src === l) {
      // الطبقة نفسها: كل محتواها، بلا التحديد الحالي
      const d = getData(l.src).data;
      const out = new Float32Array(W * H);
      for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
      return out;
    }
    const c = mk(W, H);
    const g = ctx2d(c);
    const p = this.app.renderer.processLayer(src);
    g.setTransform(...invertMatrix(layerMatrix(l)));
    g.transform(...layerMatrix(src));
    g.drawImage(p.canvas, p.ox, p.oy);
    const d = g.getImageData(0, 0, W, H).data;
    const out = new Float32Array(W * H);
    for (let i = 0; i < out.length; i++) out[i] = d[i * 4 + 3] / 255;
    return out;
  }

  async runSubject() {
    const l = this.layer;
    if (!l) return toast('اختر طبقة صورة أولًا', { kind: 'warn' });
    const b = busy('الذكاء الاصطناعي يحدد العنصر الرئيسي…');
    try {
      const t0 = performance.now();
      const m = await selectSubject(l.src);
      this.setMask(l, m, 'اختيار العنصر الرئيسي');
      toast(`تم القص خلال ${((performance.now() - t0) / 1000).toFixed(1)} ث. نقّح الحواف بالفرشاة أو من «الخصائص».`, { kind: 'ok' });
    } catch (e) {
      console.error(e);
      toast('تعذّر تشغيل الذكاء الاصطناعي: ' + e.message, { kind: 'error' });
    } finally {
      b.done();
    }
  }

  invert() {
    const l = this.layer;
    if (!l) return;
    const m = this.currentMaskF32(l, 1);
    for (let i = 0; i < m.length; i++) m[i] = 1 - m[i];
    this.setMask(l, m, 'عكس القناع');
  }

  clearMask() {
    const l = this.layer;
    if (!l || !l.mask) return;
    this.app.edit('مسح القناع', () => {
      l.mask = null;
    });
  }

  async extract() {
    const l = this.layer;
    if (!l || !l.mask) return toast('لا يوجد قناع بعد', { kind: 'warn' });
    const { rasterizeToDoc, layerFromDocCanvas } = await import('../core/ops.js');
    const c = rasterizeToDoc(this.app, { ...l, opacity: 1, blend: 'normal', visible: true });
    const nl = layerFromDocCanvas(this.app, c, l.name + ' (مقصوص)');
    this.app.addLayer(nl, { label: 'نسخ المقصوص' });
  }

  toLocal(e, l) {
    const inv = invertMatrix(layerMatrix(l));
    const [u, v] = applyMatrix(inv, e.x, e.y);
    return { u, v, pr: e.pr ?? 1 };
  }

  /** حجم الفرشاة بإحداثيات الأصل */
  localRadius(l) {
    const z = this.app.viewport.zoom * Math.abs(l.sx);
    return this.size / 2 / Math.max(1e-3, z);
  }

  async clickSelect(e, l) {
    const { u, v } = this.toLocal(e, l);
    const W = l.src.width;
    const H = l.src.height;
    if (u < 0 || v < 0 || u >= W || v >= H) return;
    // التحديد بالنقر على المساحات الملونة المتصلة، بدرجات قابلة للزيادة والتنقيص
    const base = l.mask && this.op !== 'new' ? this.currentMaskF32(l) : null;
    this.last = { kind: 'click', l, u, v, base, op: this.op };
    const m = this.buildLast(this.last);
    if (m) this.applyOp(l, m, this.op === 'sub' ? 'طرح بالنقر' : 'تحديد بالنقر');
  }

  down(e) {
    const l = this.layer;
    if (!l) return toast('اختر طبقة صورة أولًا', { kind: 'warn' });
    if (l.locked) return toast('الطبقة مقفلة', { kind: 'warn' });
    if (this.mode === 'click') {
      this.clickSelect(e, l);
      return;
    }
    if (this.mode === 'color') {
      const { u, v } = this.toLocal(e, l);
      if (u < 0 || v < 0 || u >= l.src.width || v >= l.src.height) return;
      this.selectColor(toHex(pixelAt(getData(l.src).data, l.src.width, l.src.height, u, v)));
      this.app.emit('props-refresh');
      return;
    }
    if (this.mode === 'layer') {
      // لمسة على طبقة: تحديدها كاملة (حسب شفافيتها)، أو إضافتها أو طرحها من التحديد
      const src = this.app.tools.move?.hitTest(e.x, e.y) || l;
      this.applyOp(l, this.layerAlpha(l, src), 'تحديد طبقة');
      return;
    }
    const W = l.src.width;
    const H = l.src.height;
    this.app.checkpoint(this.mode === 'magnetic' ? 'تحديد مغناطيسي' : this.mode === 'lasso' ? 'قص بالإصبع' : this.mode === 'hair' ? 'فرشاة الشعر' : this.op === 'add' ? 'فرشاة إضافة' : 'فرشاة طرح');
    const p = this.toLocal(e, l);
    if (this.mode === 'lasso' || this.mode === 'magnetic') {
      this.stroke = { l, pts: [p] };
      return;
    }
    if (this.mode === 'rect' || this.mode === 'ellipse' || this.mode === 'triangle') {
      this.stroke = { l, pts: [p], start: p, shape: this.mode };
      return;
    }
    let mask;
    if (this.mode === 'hair') {
      mask = l.mask ? cloneCanvas(l.mask) : filledMask(W, H, 255);
      this.stroke = { l, region: mk(W, H), mask, last: p, r: this.localRadius(l) };
      this.stampRegion(this.stroke, p);
      return;
    }
    if (l.mask && this.op !== 'new') mask = cloneCanvas(l.mask);
    else mask = this.op !== 'sub' ? mk(W, H) : filledMask(W, H, 255);
    l.mask = mask;
    l.maskOn = true;
    this.stroke = { l, mask, last: p, r: this.localRadius(l) };
    this.app.fastPreview = true;
    this.stamp(this.stroke, p);
    this.app.renderer.invalidate(l.id);
    this.app.changed({ save: false, structure: false });
  }

  brushStamp(r) {
    const key = r.toFixed(1) + ':' + this.hardness;
    if (this._stampKey === key) return this._stamp;
    const d = Math.max(2, Math.ceil(r * 2));
    const c = mk(d, d);
    const g = ctx2d(c);
    const gr = g.createRadialGradient(d / 2, d / 2, 0, d / 2, d / 2, d / 2);
    const hard = this.hardness / 100;
    gr.addColorStop(0, 'rgba(255,255,255,1)');
    gr.addColorStop(Math.min(0.99, hard), 'rgba(255,255,255,1)');
    gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, d, d);
    this._stamp = c;
    this._stampKey = key;
    return c;
  }

  /** يرسم خطًا من آخر نقطة إلى الحالية على القناع */
  stamp(s, p) {
    const g = ctx2d(s.mask);
    g.globalCompositeOperation = this.op === 'sub' ? 'destination-out' : 'source-over';
    const st = this.brushStamp(s.r);
    g.globalAlpha = Math.max(0.02, (this.opacity ?? 100) / 100);
    const pr0 = s.last.pr ?? 1;
    const pr1 = p.pr ?? 1;
    const dist = Math.hypot(p.u - s.last.u, p.v - s.last.v);
    const step = Math.max(1, s.r * 0.25);
    const n = Math.max(1, Math.ceil(dist / step));
    for (let i = 1; i <= n || (i === 1 && n === 0); i++) {
      const t = n ? i / n : 1;
      const x = s.last.u + (p.u - s.last.u) * t;
      const y = s.last.v + (p.v - s.last.v) * t;
      const k = pr0 + (pr1 - pr0) * t; // ضغط القلم يصغّر الفرشاة
      if (k === 1) g.drawImage(st, x - st.width / 2, y - st.height / 2);
      else g.drawImage(st, x - (st.width * k) / 2, y - (st.height * k) / 2, st.width * k, st.height * k);
    }
    g.globalAlpha = 1;
    s.last = p;
  }

  stampRegion(s, p) {
    const g = ctx2d(s.region);
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.lineWidth = s.r * 2;
    g.beginPath();
    g.moveTo(s.last.u, s.last.v);
    g.lineTo(p.u + 0.01, p.v);
    g.stroke();
    s.last = p;
  }

  move(e) {
    const s = this.stroke;
    if (!s) return;
    const p = this.toLocal(e, s.l);
    if (s.shape) {
      // مستطيل أو بيضاوي من نقطة البداية إلى الإصبع
      const a = s.start;
      if (s.shape === 'rect') s.pts = [a, { u: p.u, v: a.v }, p, { u: a.u, v: p.v }];
      else if (s.shape === 'triangle') s.pts = [{ u: (a.u + p.u) / 2, v: a.v }, { u: p.u, v: p.v }, { u: a.u, v: p.v }];
      else {
        const cx = (a.u + p.u) / 2, cy = (a.v + p.v) / 2, rx = Math.abs(p.u - a.u) / 2, ry = Math.abs(p.v - a.v) / 2;
        s.pts = Array.from({ length: 64 }, (_, i) => ({ u: cx + rx * Math.cos((i / 64) * Math.PI * 2), v: cy + ry * Math.sin((i / 64) * Math.PI * 2) }));
      }
      this.app.viewport.draw();
      return;
    }
    if (this.mode === 'lasso' || this.mode === 'magnetic') {
      s.pts.push(p);
      this.app.viewport.draw();
      return;
    }
    if (this.mode === 'hair') {
      this.stampRegion(s, p);
      return;
    }
    this.stamp(s, p);
    this.app.renderer.invalidate(s.l.id);
    this.app.changed({ save: false, structure: false });
  }

  up() {
    const s = this.stroke;
    this.stroke = null;
    this.app.fastPreview = false;
    if (!s) return;
    const l = s.l;
    const W = l.src.width;
    const H = l.src.height;
    if (this.mode === 'magnetic' && !s.shape) {
      if (s.pts.length < 3) {
        this.app.history.undoStack.pop();
        return;
      }
      const b = busy('تحديد العنصر…');
      try {
        const rgba = getData(l.src).data;
        const m = this.op === 'sub' ? null : magneticSelect(rgba, W, H, s.pts, this.tolerance, mk, ctx2d);
        const poly = m || (() => { const c = mk(W, H); const g = ctx2d(c); g.fillStyle = '#fff'; g.beginPath(); s.pts.forEach((q, i) => (i ? g.lineTo(q.u, q.v) : g.moveTo(q.u, q.v))); g.closePath(); g.fill(); return u8ToF32(canvasToMask(c)); })();
        const res = this.combine(l, poly);
        l.mask = maskToCanvas(f32ToU8(res), W, H);
        l.maskOn = true;
      } finally {
        b.done();
      }
    } else if (this.mode === 'lasso' || s.shape) {
      if (s.pts.length < 3) {
        this.app.history.undoStack.pop();
        return;
      }
      const base = l.mask && this.op !== 'new' ? cloneCanvas(l.mask) : this.op !== 'sub' ? mk(W, H) : filledMask(W, H, 255);
      const g = ctx2d(base);
      g.globalCompositeOperation = this.op === 'sub' ? 'destination-out' : 'source-over';
      g.fillStyle = '#fff';
      g.beginPath();
      s.pts.forEach((p, i) => (i ? g.lineTo(p.u, p.v) : g.moveTo(p.u, p.v)));
      g.closePath();
      g.fill();
      l.mask = base;
      l.maskOn = true;
    } else if (this.mode === 'hair') {
      const b = busy('فرشاة الشعر تلتقط الخصلات…');
      try {
        const rgba = getData(l.src).data;
        const alpha = u8ToF32(canvasToMask(s.mask));
        const region = u8ToF32(canvasToMask(s.region));
        const out = matteRegion(rgba, alpha, region, W, H, s.r * 1.5);
        l.mask = maskToCanvas(f32ToU8(out), W, H);
        l.maskOn = true;
      } finally {
        b.done();
      }
    }
    this.app.renderer.invalidate(l.id);
    this.app.changed();
  }

  cancel() {
    if (!this.stroke) return;
    this.stroke = null;
    this.app.fastPreview = false;
    this.app.undo();
  }

  hover() {}

  // ---------- العرض ----------
  drawOverlay(g, vp) {
    const l = this.layer;
    const app = this.app;
    if (l && l.visible) {
      const m = layerMatrix(l);
      if (this.view === 'overlay') {
        g.save();
        g.transform(vp.zoom, 0, 0, vp.zoom, vp.tx, vp.ty);
        g.transform(...m);
        g.globalAlpha = 1;
        g.drawImage(l.src, 0, 0);
        g.drawImage(this.redOverlay(l), 0, 0);
        g.restore();
      } else if (this.view !== 'normal') {
        const d = app.doc;
        g.save();
        g.fillStyle = this.view === 'checker' ? vp.getChecker() : { white: '#ffffff', black: '#000000', red: '#e0201b' }[this.view];
        g.fillRect(vp.tx, vp.ty, d.width * vp.zoom, d.height * vp.zoom);
        g.transform(vp.zoom, 0, 0, vp.zoom, vp.tx, vp.ty);
        g.transform(...m);
        const p = app.renderer.processLayer(l);
        g.drawImage(p.canvas, p.ox, p.oy);
        g.restore();
      }
      if (this.stroke && (this.mode === 'lasso' || this.mode === 'magnetic' || this.stroke.shape)) {
        g.save();
        g.transform(vp.zoom, 0, 0, vp.zoom, vp.tx, vp.ty);
        g.transform(...m);
        g.lineWidth = 2 / (vp.zoom * Math.abs(l.sx));
        g.strokeStyle = '#8db600';
        g.setLineDash([6 / vp.zoom, 4 / vp.zoom]);
        g.beginPath();
        this.stroke.pts.forEach((p, i) => (i ? g.lineTo(p.u, p.v) : g.moveTo(p.u, p.v)));
        g.stroke();
        g.restore();
      }
      if (this.stroke && this.mode === 'hair') {
        g.save();
        g.transform(vp.zoom, 0, 0, vp.zoom, vp.tx, vp.ty);
        g.transform(...m);
        g.globalAlpha = 0.35;
        g.drawImage(this.tint(this.stroke.region, '#00d0ff'), 0, 0);
        g.restore();
      }
    }
    // مؤشر الفرشاة
    const hv = vp.hover;
    if (hv && (this.mode === 'brush' || this.mode === 'hair')) {
      g.beginPath();
      g.arc(hv.sx, hv.sy, this.size / 2, 0, Math.PI * 2);
      g.strokeStyle = 'rgba(0,0,0,.7)';
      g.lineWidth = 3;
      g.stroke();
      g.strokeStyle = this.op === 'add' ? '#ffffff' : '#ff8080';
      g.lineWidth = 1.5;
      g.stroke();
    }
  }

  tint(c, color) {
    const t = mk(c.width, c.height);
    const g = ctx2d(t);
    g.drawImage(c, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color;
    g.fillRect(0, 0, t.width, t.height);
    return t;
  }

  /** طبقة حمراء فوق المناطق المستبعدة (أسلوب القناع السريع) */
  redOverlay(l) {
    const key = l.mask;
    if (this._ovKey === key && this._ovCanvas && !this.stroke) return this._ovCanvas;
    const W = l.src.width;
    const H = l.src.height;
    const t = this._ovCanvas && this._ovCanvas.width === W && this._ovCanvas.height === H ? this._ovCanvas : mk(W, H);
    const g = ctx2d(t);
    g.globalCompositeOperation = 'source-over';
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,40,60,0.55)';
    g.fillRect(0, 0, W, H);
    if (l.mask && l.maskOn) {
      g.globalCompositeOperation = 'destination-out';
      g.drawImage(l.mask, 0, 0);
    } else if (!l.mask) g.clearRect(0, 0, W, H);
    this._ovCanvas = t;
    this._ovKey = key;
    return t;
  }
}
