// أداة النقل والتحجيم والتدوير
import { layerCorners, layerMatrix, invertMatrix, applyMatrix, allLayers } from '../core/doc.js';

const HANDLE = 22; // نصف قطر مقبض اللمس بالبكسل على الشاشة

export class MoveTool {
  constructor() {
    this.drag = null;
    this.label = 'نقل وتحجيم';
  }

  /** أعلى طبقة صورة تحت النقطة (مع مراعاة الشفافية) */
  hitTest(x, y) {
    const app = this.app;
    const layers = allLayers(app.doc.layers).filter((l) => l.type === 'image' && l.visible);
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      const inv = invertMatrix(layerMatrix(l));
      const [u, v] = applyMatrix(inv, x, y);
      if (u < 0 || v < 0 || u >= l.src.width || v >= l.src.height) continue;
      try {
        const p = app.renderer.processLayer(l);
        const px = Math.floor(u - p.ox);
        const py = Math.floor(v - p.oy);
        if (px < 0 || py < 0 || px >= p.canvas.width || py >= p.canvas.height) continue;
        const a = p.canvas.getContext('2d').getImageData(px, py, 1, 1).data[3];
        if (a > 10) return l;
      } catch {
        return l;
      }
    }
    return null;
  }

  /** إطار الطبقة وأزرار زواياه (على طريقة VivaVideo): ✕ حذف، ✎ تعديل النص (أو ⧉ تكرار للصورة)،
   *  ↻ سحبه يكبّر ويدير معًا، ⇋ قلب. الأزرار خارج الزوايا قليلًا حتى لا تغطي الطبقة */
  handles(l, vp) {
    const pts = layerCorners(l).map(([x, y]) => vp.toScreen(x, y));
    const [cx, cy] = vp.toScreen(l.x, l.y);
    const out = (p) => {
      const dx = p[0] - cx;
      const dy = p[1] - cy;
      const d = Math.hypot(dx, dy) || 1;
      return [p[0] + (dx / d) * 6, p[1] + (dy / d) * 6];
    };
    const [tl, tr, br, bl] = pts.map(out);
    // 8 ديسمبر: \ / المنظور أعلى اليمين (بدل ✕)، و✎ للنص أو ⇵ قلب رأسي للصورة (بدل التكرار) أعلى اليسار،
    // و↻ أسفل اليسار، و⇋ قلب أفقي أسفل اليمين
    return { corners: pts, center: [cx, cy], btn: { persp: tr, edit: tl, rs: bl, flip: br } };
  }

  down(e) {
    const app = this.app;
    const vp = app.viewport;
    const sel = app.selected;
    if (sel && sel.type === 'image' && !sel.locked) {
      const hd = this.handles(sel, vp);
      const near = (p) => Math.hypot(e.sx - p[0], e.sy - p[1]) < HANDLE;
      if (near(hd.btn.persp)) {
        // صفحة المنظور: الزوايا والحدود تُسحب فتبدو الطبقة على الأرض أو على جدار جانبي
        this.drag = null;
        if (app.iso) app.isoOk?.();
        app.runItem?.('transform', 'persp');
        return;
      }
      if (near(hd.btn.edit)) {
        this.drag = null;
        if (sel.text && app.editText) app.editText(sel);
        else app.edit('قلب رأسي', () => (sel.sy = -sel.sy));
        return;
      }
      if (near(hd.btn.flip)) {
        this.drag = null;
        app.edit('قلب أفقي', () => (sel.sx = -sel.sx));
        return;
      }
      if (near(hd.btn.rs)) {
        // سحبة واحدة تكبّر وتدير حول المركز
        app.checkpoint('تحجيم وتدوير');
        this.drag = { kind: 'rs', l: sel, d0: Math.max(1, Math.hypot(e.x - sel.x, e.y - sel.y)), a0: Math.atan2(e.y - sel.y, e.x - sel.x), sx0: sel.sx, sy0: sel.sy, rot0: sel.rot };
        return;
      }
    }
    // داخل الطبقة المحددة؟ نسحبها حتى لو تحتها طبقة أخرى
    let target = null;
    if (sel && sel.type === 'image') {
      const inv = invertMatrix(layerMatrix(sel));
      const [u, v] = applyMatrix(inv, e.x, e.y);
      if (u >= 0 && v >= 0 && u < sel.src.width && v < sel.src.height) target = sel;
    }
    if (!target) target = this.hitTest(e.x, e.y);
    if (target && target.id !== app.doc.selectedId) app.select(target.id);
    if (!target) {
      this.drag = null;
      return;
    }
    if (target.locked) return;
    app.checkpoint('نقل');
    this.drag = { kind: 'move', l: target, x0: e.x, y0: e.y, lx: target.x, ly: target.y, moved: false };
  }

  move(e) {
    const d = this.drag;
    if (!d) return;
    const l = d.l;
    if (d.kind === 'move') {
      l.x = d.lx + (e.x - d.x0);
      l.y = d.ly + (e.y - d.y0);
      d.moved = true;
    } else if (d.kind === 'scale') {
      const k = Math.max(0.01, Math.hypot(e.x - l.x, e.y - l.y) / Math.max(1, d.d0));
      l.sx = d.sx0 * k;
      l.sy = d.sy0 * k;
    } else if (d.kind === 'rs') {
      const k = Math.max(0.01, Math.hypot(e.x - l.x, e.y - l.y) / d.d0);
      l.sx = d.sx0 * k;
      l.sy = d.sy0 * k;
      let r = d.rot0 + Math.atan2(e.y - l.y, e.x - l.x) - d.a0;
      // يلتصق بالزوايا القائمة عند الاقتراب منها
      const q = Math.round(r / (Math.PI / 2)) * (Math.PI / 2);
      if (Math.abs(r - q) < 0.05 || e.shift) r = e.shift ? Math.round(r / (Math.PI / 12)) * (Math.PI / 12) : q;
      l.rot = r;
    } else if (d.kind === 'rot') {
      let r = d.rot0 + Math.atan2(e.y - l.y, e.x - l.x) - d.start;
      if (e.shift) r = Math.round(r / (Math.PI / 12)) * (Math.PI / 12);
      l.rot = r;
    }
    this.app.changed({ save: false, structure: false });
  }

  up() {
    if (!this.drag) return;
    const d = this.drag;
    this.drag = null;
    if (d.kind === 'move' && !d.moved) {
      // نقرة بلا سحب: لا داعي لنقطة تراجع
      this.app.history.undoStack.pop();
      this.app.history.emit();
      return;
    }
    this.app.changed();
  }

  /** إلغاء السحب (إصبع ثانٍ أو ضغط مطوّل): يعيد القيم ويحذف نقطة التراجع بلا أثر في «تقدّم» */
  cancel() {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    const l = d.l;
    if (d.lx != null) [l.x, l.y] = [d.lx, d.ly];
    if (d.sx0 != null) [l.sx, l.sy] = [d.sx0, d.sy0];
    if (d.rot0 != null) l.rot = d.rot0;
    const app = this.app;
    app.history.undoStack.pop();
    app.history.emit();
    if (app.review && !app.iso && app.history.undoStack.length <= app.review.base) {
      app.review = null;
      app.emit('review');
    }
    app.changed({ save: false, structure: false });
  }

  drawOverlay(g, vp) {
    const l = this.app.selected;
    if (!l || l.type !== 'image' || !l.visible) return;
    const hd = this.handles(l, vp);
    g.lineWidth = 1.5;
    g.strokeStyle = '#ffffff';
    g.setLineDash([5, 4]);
    g.beginPath();
    hd.corners.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.stroke();
    g.setLineDash([]);
    if (l.locked) return;
    const R = 11;
    const disc = ([x, y], fill) => {
      g.beginPath();
      g.arc(x, y, R, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = '#fff';
      g.stroke();
    };
    g.lineCap = 'round';
    g.lineJoin = 'round';
    // \ / المنظور
    const [dx, dy] = hd.btn.persp;
    disc(hd.btn.persp, '#2a2a2a');
    g.lineWidth = 2;
    g.strokeStyle = '#fff';
    g.beginPath();
    g.moveTo(dx - 2, dy - 5); g.lineTo(dx - 6, dy + 5);
    g.moveTo(dx + 2, dy - 5); g.lineTo(dx + 6, dy + 5);
    g.stroke();
    // ✎ تعديل النص، أو ⧉ تكرار
    const [ex, ey] = hd.btn.edit;
    disc(hd.btn.edit, '#8db600');
    g.lineWidth = 2;
    g.strokeStyle = '#121212';
    g.beginPath();
    if (l.text) {
      g.moveTo(ex - 4, ey + 4); g.lineTo(ex + 4, ey - 4);
      g.moveTo(ex - 5, ey + 5); g.lineTo(ex - 2, ey + 5);
    } else {
      // ⇵ قلب رأسي
      g.moveTo(ex - 6, ey); g.lineTo(ex + 6, ey);
      g.moveTo(ex - 4, ey - 2); g.lineTo(ex + 4, ey - 6); g.lineTo(ex + 4, ey - 2); g.closePath();
      g.moveTo(ex - 4, ey + 2); g.lineTo(ex + 4, ey + 6); g.lineTo(ex + 4, ey + 2); g.closePath();
    }
    g.stroke();
    // ↻ تكبير وتدوير
    const [rx, ry] = hd.btn.rs;
    disc(hd.btn.rs, '#2a2a2a');
    g.strokeStyle = '#fff';
    g.beginPath();
    g.arc(rx, ry, 5, -Math.PI * 0.1, Math.PI * 1.4);
    g.stroke();
    g.beginPath();
    g.moveTo(rx + 5, ry - 4); g.lineTo(rx + 5, ry + 1); g.lineTo(rx + 1, ry - 1);
    g.stroke();
    // ⇋ قلب
    const [fx, fy] = hd.btn.flip;
    disc(hd.btn.flip, '#2a2a2a');
    g.beginPath();
    g.moveTo(fx, fy - 6); g.lineTo(fx, fy + 6);
    g.moveTo(fx - 2, fy - 4); g.lineTo(fx - 6, fy + 4); g.lineTo(fx - 2, fy + 4); g.closePath();
    g.moveTo(fx + 2, fy - 4); g.lineTo(fx + 6, fy + 4); g.lineTo(fx + 2, fy + 4); g.closePath();
    g.stroke();
  }
}

export class HandTool {
  constructor() {
    this.label = 'تحريك العرض';
  }
}
