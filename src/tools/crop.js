// قص اللوحة: اسحب مستطيلًا، ثم ✓ (أو «تطبيق») يقص اللوحة إليه دون المساس بدقة الطبقات
import { h, iconBtn, toast } from '../ui/dom.js';
import { resizeCanvas } from '../ui/tabs.js';

export class CropTool {
  constructor() {
    this.label = 'قص اللوحة';
    this.rect = null;
    this.drag = null;
  }
  activate() {
    this.rect = null;
  }
  deactivate() {
    this.rect = null;
    this.app.viewport?.draw();
  }
  options() {
    return h('div', { class: 'row', style: { flexWrap: 'nowrap' } },
      h('span', { class: 'hint' }, this.rect ? `${Math.round(this.rect.w)} × ${Math.round(this.rect.h)} بكسل` : 'اسحب مستطيلًا على اللوحة لتحديد ما يبقى منها.'),
      iconBtn('check', 'تطبيق القص', () => this.commit(), { testid: 'crop-apply' }));
  }
  down(e) {
    this.drag = { x0: e.x, y0: e.y };
    this.rect = { x: e.x, y: e.y, w: 0, h: 0 };
  }
  move(e) {
    if (!this.drag) return;
    const d = this.app.doc;
    const cl = (v, m) => Math.max(0, Math.min(m, v));
    const x0 = cl(this.drag.x0, d.width), y0 = cl(this.drag.y0, d.height), x1 = cl(e.x, d.width), y1 = cl(e.y, d.height);
    this.rect = { x: Math.min(x0, x1), y: Math.min(y0, y1), w: Math.abs(x1 - x0), h: Math.abs(y1 - y0) };
    this.app.viewport.draw();
  }
  up() {
    this.drag = null;
    this.app.emit('tool-options');
  }
  /** يُستدعى من زر «تطبيق» أو من ✓ في صفحة العزل */
  commit() {
    const r = this.rect;
    if (!r || r.w < 8 || r.h < 8) return false;
    this.rect = null;
    resizeCanvas(this.app, Math.round(r.w), Math.round(r.h), -Math.round(r.x), -Math.round(r.y), 'قص اللوحة');
    toast(`قُصّت اللوحة إلى ${Math.round(r.w)}×${Math.round(r.h)}`);
    return true;
  }
  drawOverlay(g, vp) {
    const r = this.rect;
    if (!r) return;
    const d = this.app.doc;
    const [ax, ay] = vp.toScreen(0, 0);
    const [x, y] = vp.toScreen(r.x, r.y);
    g.save();
    g.fillStyle = 'rgba(0,0,0,.55)';
    g.beginPath();
    g.rect(ax, ay, d.width * vp.zoom, d.height * vp.zoom);
    g.rect(x, y, r.w * vp.zoom, r.h * vp.zoom);
    g.fill('evenodd');
    g.strokeStyle = '#8db600';
    g.lineWidth = 2;
    g.strokeRect(x, y, r.w * vp.zoom, r.h * vp.zoom);
    g.restore();
  }
}
