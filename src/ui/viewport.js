// مساحة العمل: عرض المستند، والتكبير بإصبعين، والسحب، وتمرير اللمس إلى الأداة الحالية
import { mk } from '../core/canvas.js';

export class Viewport {
  constructor(app, host) {
    this.app = app;
    this.host = host;
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'view';
    this.canvas.setAttribute('data-testid', 'viewport');
    this.canvas.setAttribute('touch-action', 'none');
    host.append(this.canvas);
    this.g = this.canvas.getContext('2d');
    this.zoom = 1;
    this.tx = 0;
    this.ty = 0;
    this.pointers = new Map();
    this.pinch = null;
    this.panning = null;
    this.toolActive = false;
    this.spaceDown = false;
    this.checker = null;
    this.hover = null;

    new ResizeObserver(() => this.resize()).observe(host);
    this.bind();
    app.on('rendered', () => this.draw());
    app.on('fit', () => this.fit());
    app.on('select', () => this.draw());
    app.on('tool', () => this.draw());
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const r = this.host.getBoundingClientRect();
    this.dpr = dpr;
    this.cw = r.width;
    this.ch = r.height;
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.canvas.style.width = r.width + 'px';
    this.canvas.style.height = r.height + 'px';
    if (!this._fitted && r.width > 10) {
      this._fitted = true;
      this.fit();
    }
    this.draw();
  }

  fitZoom() {
    const d = this.app.doc;
    if (!this.cw) return this.zoom;
    const pad = this.cw < 500 ? 10 : 24;
    return Math.min((this.cw - pad * 2) / d.width, (this.ch - pad * 2) / d.height);
  }

  fit() {
    const d = this.app.doc;
    if (!this.cw) return;
    this.zoom = this.fitZoom();
    this.tx = (this.cw - d.width * this.zoom) / 2;
    this.ty = (this.ch - d.height * this.zoom) / 2;
    this.app.emit('zoom', this.zoom);
    this.draw();
  }

  setZoom(z, cx = this.cw / 2, cy = this.ch / 2) {
    z = Math.max(0.02, Math.min(32, z));
    const dx = (cx - this.tx) / this.zoom;
    const dy = (cy - this.ty) / this.zoom;
    this.zoom = z;
    this.tx = cx - dx * z;
    this.ty = cy - dy * z;
    this.app.emit('zoom', this.zoom);
    this.draw();
  }

  toDoc(sx, sy) {
    return { x: (sx - this.tx) / this.zoom, y: (sy - this.ty) / this.zoom };
  }

  toScreen(x, y) {
    return [x * this.zoom + this.tx, y * this.zoom + this.ty];
  }

  localPoint(e) {
    const r = this.canvas.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  }

  bind() {
    const c = this.canvas;
    c.addEventListener('pointerdown', (e) => this.onDown(e));
    c.addEventListener('pointermove', (e) => this.onMove(e));
    c.addEventListener('pointerup', (e) => this.onUp(e));
    c.addEventListener('pointercancel', (e) => this.onUp(e, true));
    c.addEventListener('pointerleave', () => {
      this.hover = null;
      this.draw();
    });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      const { sx, sy } = this.localPoint(e);
      // اللابتوب مثل Photoshop: العجلة تمرّر، وCtrl مع العجلة يكبّر
      if (this.app.ui === 'laptop' && !e.ctrlKey && !e.metaKey) {
        if (e.shiftKey) this.tx -= e.deltaY || e.deltaX;
        else {
          this.tx -= e.deltaX;
          this.ty -= e.deltaY;
        }
        this.draw();
      } else if (e.ctrlKey || e.metaKey || !e.shiftKey) {
        const f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
        this.setZoom(this.zoom * f, sx, sy);
      } else {
        this.tx -= e.deltaX || e.deltaY;
        this.draw();
      }
    }, { passive: false });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keydown', (e) => {
      if (e.code === 'Space' && !e.target.closest?.('input,textarea,select')) {
        this.spaceDown = true;
        c.style.cursor = 'grab';
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.code === 'Space') {
        this.spaceDown = false;
        c.style.cursor = '';
      }
    });
  }

  makeEvt(e) {
    const { sx, sy } = this.localPoint(e);
    const p = this.toDoc(sx, sy);
    return { x: p.x, y: p.y, sx, sy, pressure: e.pressure || 0.5, pr: e.pointerType === 'pen' && this.app.pressureOn !== false && e.pressure > 0 ? Math.max(0.08, Math.min(1, e.pressure * 1.25)) : 1, pointerType: e.pointerType, button: e.button, shift: e.shiftKey, alt: e.altKey, ctrl: e.ctrlKey || e.metaKey, raw: e };
  }

  // ---------- الإيماءات (التصحيحات الموحّدة §4) ----------
  // نقرة بإصبعين = تراجع، وبثلاثة = تقدّم، وقرصة سريعة = ملاءمة، وقرصة بطيئة = تكبير،
  // وإصبعان على الصورة المحددة = تحجيم وتدوير، وضغط مطوّل بإصبع = القائمة السياقية.
  gesturesOn() {
    return this.app.gestures !== false;
  }
  tapTrack(e) {
    if (e.pointerType !== 'touch') return;
    if (this.pointers.size === 1) {
      clearTimeout(this.longT);
      this.tap = { t: performance.now(), n: 1, start: new Map([[e.pointerId, [e.clientX, e.clientY]]]), moved: false };
      this.longT = setTimeout(() => {
        const t = this.tap;
        if (!t || t.moved || t.n !== 1 || this.pointers.size !== 1 || !this.gesturesOn()) return;
        t.long = true;
        this.cancelStroke();
        this.panning = null;
        navigator.vibrate?.(15);
        const { sx, sy } = this.localPoint(e);
        const p = this.toDoc(sx, sy);
        this.app.emit('longpress', { x: p.x, y: p.y, clientX: e.clientX, clientY: e.clientY, pointerType: 'touch' });
      }, 550);
    } else if (this.tap) {
      this.tap.n = Math.max(this.tap.n, this.pointers.size);
      this.tap.start.set(e.pointerId, [e.clientX, e.clientY]);
      clearTimeout(this.longT);
    }
  }
  tapMove(e) {
    const t = this.tap;
    if (!t) return;
    const p = t.start.get(e.pointerId);
    if (p && Math.hypot(e.clientX - p[0], e.clientY - p[1]) > 12) {
      t.moved = true;
      clearTimeout(this.longT);
    }
  }
  tapEnd() {
    const t = this.tap;
    if (!t) return null;
    if (this.pointers.size) return t.long ? 'long' : null;
    this.tap = null;
    clearTimeout(this.longT);
    if (t.long) return 'long';
    if (!this.gesturesOn() || t.moved || performance.now() - t.t > 300) return null;
    if (t.n === 2) {
      if (this.app.iso && this.app.history.undoStack.length <= this.app.iso.base) return null;
      this.app.undo();
      flash('↶');
      return 'undo';
    }
    if (t.n === 3) {
      this.app.redo();
      flash('↷');
      return 'redo';
    }
    return null;
  }
  cancelStroke() {
    if (!this.toolActive) return;
    this.toolActive = false;
    const t = this.app.tool;
    if (t?.cancel) t.cancel();
    else t?.up?.(this.makeEvt({ clientX: 0, clientY: 0, pointerType: 'touch' }));
  }
  /** إصبعان على الصورة المحددة (أداة التحديد): تحجيم وتدوير ونقل معًا */
  elementPinch(a, b) {
    const app = this.app;
    const l = app.selected;
    if (!this.gesturesOn() || app.toolName !== 'move' || !l || l.type !== 'image' || l.locked || !app.tools.move?.hitTest) return null;
    const pa = this.toDoc(a.sx, a.sy);
    const pb = this.toDoc(b.sx, b.sy);
    const pc = this.toDoc((a.sx + b.sx) / 2, (a.sy + b.sy) / 2);
    const on = (p) => app.tools.move.hitTest(p.x, p.y)?.id === l.id;
    if (!(on(pa) || on(pb) || on(pc))) return null;
    return { l, d0: Math.hypot(a.sx - b.sx, a.sy - b.sy) || 1, ang0: Math.atan2(b.sy - a.sy, b.sx - a.sx), c0: pc, x0: l.x, y0: l.y, sx0: l.sx, sy0: l.sy, rot0: l.rot, began: false };
  }

  onDown(e) {
    this.canvas.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, this.localPoint(e));
    this.tapTrack(e);
    if (this.pointers.size === 1) this.lastPinch = null;
    if (this.pointers.size === 2) {
      // بدء التكبير بإصبعين: نلغي ضربة الأداة إن بدأت
      this.cancelStroke();
      this.panning = null;
      const [a, b] = [...this.pointers.values()];
      this.pinch = { d: Math.hypot(a.sx - b.sx, a.sy - b.sy), cx: (a.sx + b.sx) / 2, cy: (a.sy + b.sy) / 2, zoom: this.zoom, tx: this.tx, ty: this.ty, t0: performance.now(), k: 1, el: e.pointerType === 'touch' ? this.elementPinch(a, b) : null };
      return;
    }
    if (this.pointers.size > 2) {
      // الإصبع الثالث: تبقى النقرة (تقدّم) ولا يتغيّر العرض
      if (this.pinch) Object.assign(this, { zoom: this.pinch.zoom, tx: this.pinch.tx, ty: this.pinch.ty });
      if (this.pinch?.el?.began) this.undoElement(this.pinch.el);
      this.lastPinch = this.pinch || this.lastPinch;
      this.pinch = null;
      this.draw();
      return;
    }
    // «القلم يرسم فقط»: الإصبع يحرّك العرض ولا يرسم (التابلت مع S Pen)
    const fingerPans = this.app.penOnly && e.pointerType === 'touch';
    const useHand = this.app.toolName === 'hand' || this.spaceDown || e.button === 1 || (e.button === 2 && this.app.ui !== 'laptop') || fingerPans;
    if (useHand) {
      const { sx, sy } = this.localPoint(e);
      this.panning = { sx, sy, tx: this.tx, ty: this.ty };
      return;
    }
    const t = this.app.tool;
    if (t?.down) {
      this.toolActive = true;
      t.down(this.makeEvt(e));
      this.draw();
    }
  }

  undoElement(g) {
    const l = g.l;
    Object.assign(l, { x: g.x0, y: g.y0, sx: g.sx0, sy: g.sy0, rot: g.rot0 });
    this.app.history.undoStack.pop();
    this.app.history.emit();
    g.began = false;
    this.app.changed({ save: false, structure: false });
  }

  onMove(e) {
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, this.localPoint(e));
    this.tapMove(e);
    if (this.tap?.long) return;
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.sx - b.sx, a.sy - b.sy);
      const cx = (a.sx + b.sx) / 2;
      const cy = (a.sy + b.sy) / 2;
      const p = this.pinch;
      p.k = d / (p.d || 1);
      if (this.tap && Math.abs(p.k - 1) > 0.08) this.tap.moved = true;
      if (p.el) {
        const g = p.el;
        const k = (d || 1) / g.d0;
        const rot = Math.atan2(b.sy - a.sy, b.sx - a.sx) - g.ang0;
        if (!g.began && (Math.abs(k - 1) > 0.03 || Math.abs(rot) > 0.03 || this.tap?.moved)) {
          this.app.checkpoint('تحجيم وتدوير');
          g.began = true;
          if (this.tap) this.tap.moved = true;
        }
        if (!g.began) return;
        const c = this.toDoc(cx, cy);
        const l = g.l;
        l.sx = g.sx0 * k;
        l.sy = g.sy0 * k;
        l.rot = g.rot0 + rot;
        // يدور ويتحجّم حول نقطة البداية بين الإصبعين، ثم يتبعهما
        const ox = g.x0 - g.c0.x;
        const oy = g.y0 - g.c0.y;
        const cs = Math.cos(rot) * k;
        const sn = Math.sin(rot) * k;
        l.x = c.x + cs * ox - sn * oy;
        l.y = c.y + sn * ox + cs * oy;
        this.app.changed({ save: false, structure: false });
        return;
      }
      const z = Math.max(0.02, Math.min(32, p.zoom * (d / p.d)));
      // نقطة المستند تحت المركز الأصلي تبقى تحت المركز الجديد
      const docX = (p.cx - p.tx) / p.zoom;
      const docY = (p.cy - p.ty) / p.zoom;
      this.zoom = z;
      this.tx = cx - docX * z;
      this.ty = cy - docY * z;
      this.app.emit('zoom', this.zoom);
      this.draw();
      return;
    }
    if (this.panning) {
      const { sx, sy } = this.localPoint(e);
      this.tx = this.panning.tx + (sx - this.panning.sx);
      this.ty = this.panning.ty + (sy - this.panning.sy);
      this.draw();
      return;
    }
    const ev = this.makeEvt(e);
    this.hover = ev;
    if (this.toolActive) {
      const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
      if (evs.length > 1 && this.app.tool.wantsCoalesced) for (const ce of evs) this.app.tool.move(this.makeEvt(ce));
      else this.app.tool.move?.(ev);
    } else this.app.tool?.hover?.(ev);
    this.draw();
  }

  onUp(e, cancelled) {
    this.pointers.delete(e.pointerId);
    const g = this.tapEnd();
    if (g === 'long') {
      this.panning = null;
      return;
    }
    if (g === 'undo' || g === 'redo') {
      // نقرة بأصابع: لا يتغيّر العرض
      const p = this.lastPinch;
      if (p) Object.assign(this, { zoom: p.zoom, tx: p.tx, ty: p.ty });
      this.lastPinch = null;
      this.pinch = null;
      this.draw();
      return;
    }
    if (this.pinch) {
      if (this.pointers.size < 2) {
        const p = this.pinch;
        this.pinch = null;
        this.lastPinch = p;
        if (p.el?.began) this.app.changed();
        else if (!p.el && this.gesturesOn() && performance.now() - p.t0 < 300 && (p.k > 1.25 || p.k < 0.8)) {
          this.fit();
          flash('⤢');
        }
        // يبقى إصبع واحد: لا يبدأ ضربة ولا تحريكًا
        this.pointers.clear();
      }
      return;
    }
    if (g === 'redo' || g === 'undo') return;
    if (this.panning) {
      this.panning = null;
      return;
    }
    if (this.toolActive) {
      this.toolActive = false;
      if (cancelled && this.app.tool.cancel) this.app.tool.cancel();
      else this.app.tool.up?.(this.makeEvt(e));
      this.draw();
    }
  }

  getChecker() {
    if (this.checker) return this.checker;
    const c = mk(16, 16);
    const g = c.getContext('2d');
    g.fillStyle = '#cfcfd4';
    g.fillRect(0, 0, 16, 16);
    g.fillStyle = '#f4f4f6';
    g.fillRect(0, 0, 8, 8);
    g.fillRect(8, 8, 8, 8);
    this.checker = this.g.createPattern(c, 'repeat');
    return this.checker;
  }

  draw() {
    if (this._drawQueued) return;
    this._drawQueued = true;
    requestAnimationFrame(() => {
      this._drawQueued = false;
      this.drawNow();
      this.app.emit('view');
    });
  }

  drawNow() {
    const g = this.g;
    const d = this.app.doc;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.cw, this.ch);
    const x = this.tx;
    const y = this.ty;
    const w = d.width * this.zoom;
    const h = d.height * this.zoom;
    g.save();
    g.shadowColor = 'rgba(0,0,0,.45)';
    g.shadowBlur = 18;
    g.fillStyle = this.app.testBg || this.getChecker();
    g.fillRect(x, y, w, h);
    g.restore();
    if (this.app.comp) {
      g.imageSmoothingEnabled = this.zoom < 2;
      g.imageSmoothingQuality = 'high';
      g.drawImage(this.app.comp, x, y, w, h);
    }
    const t = this.app.tool;
    if (t?.drawOverlay) {
      g.save();
      t.drawOverlay(g, this);
      g.restore();
    }
  }
}

/** علامة صغيرة تدل على أن الإيماءة عملت (↶ ↷ ⤢) */
function flash(ch) {
  const el = document.createElement('div');
  el.className = 'gflash';
  el.setAttribute('data-testid', 'gflash');
  el.textContent = ch;
  document.body.append(el);
  setTimeout(() => el.remove(), 600);
}
