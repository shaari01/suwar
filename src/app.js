// متحكّم التطبيق: يحمل المستند والتاريخ والعارض والأداة الحالية
import { History } from './core/history.js';
import { Renderer } from './core/render.js';
import { createDoc, findLayer, getLayer, allLayers } from './core/doc.js';
import { deviceMaxSide, thumbnail } from './core/canvas.js';
import { saveProject, setSetting } from './core/store.js';
import { debounce } from './core/util.js';

class Emitter {
  constructor() {
    this.h = {};
  }
  on(e, f) {
    (this.h[e] ||= new Set()).add(f);
    return () => this.h[e].delete(f);
  }
  emit(e, ...a) {
    if (this.h[e]) for (const f of [...this.h[e]]) f(...a);
  }
}


// تعديلات لا تحتاج معاينة واعتمادًا (تنظيم وتحريك، لا تأثير على شكل الصورة)
const NO_REVIEW = new Set(['نقل', 'تدوير', 'تحجيم', 'نسخ الطبقة', 'حذف الطبقة', 'نقل الطبقة', 'ترتيب الطبقة', 'تجميع', 'فك التجميع', 'إعادة تسمية', 'إخفاء', 'إظهار', 'قفل', 'فك القفل', 'استيراد صورة', 'طبقة فارغة', 'إضافة عنصر', 'تعطيل القناع', 'تفعيل القناع', 'دمج مع الأسفل', 'تسطيح الطبقة', 'تسطيح الكل']);

export class App extends Emitter {
  constructor() {
    super();
    this.doc = createDoc();
    this.history = new History();
    this.renderer = new Renderer();
    this.maxSide = deviceMaxSide();
    this.tools = {};
    this.toolName = 'move';
    this.comp = null; // آخر صورة مركبة للمعاينة
    this.previewScale = 1;
    this.saving = false;
    this.lastSaved = 0;
    this.dirty = false;
    this._renderQueued = false;
    this.autosave = debounce(() => this.saveNow(), 1500);
    this.history.on(() => this.emit('history'));
  }

  // ---------- المستند ----------
  setDoc(doc, { resetHistory = true } = {}) {
    this.doc = doc;
    this.review = null;
    this.emit('review');
    this.renderer.invalidate();
    if (resetHistory) this.history.clear();
    this.updatePreviewScale();
    this.emit('doc');
    this.emit('select');
    this.changed({ save: false });
    this.emit('fit');
  }

  updatePreviewScale() {
    const maxPrev = Math.min(this.maxSide, (window.innerWidth || 1500) > 1100 ? 3000 : 2048);
    this.previewScale = Math.min(1, maxPrev / Math.max(this.doc.width, this.doc.height));
  }

  /** نقطة حفظ للتراجع قبل أي تغيير */
  checkpoint(label) {
    // بداية «معاينة»: كل تعديل تأثيري يظهر مباشرة، ويبقى معلقًا حتى ✓ اعتماد أو ✗ إلغاء
    if (this.iso) {
      // داخل صفحة العزل: كل التغييرات معلّقة حتى ✓ أو ✕ في أعلى الصفحة
    } else if (!this.review && !NO_REVIEW.has(label)) {
      this.review = { base: this.history.undoStack.length, label };
      this.emit('review');
    } else if (this.review) {
      this.review.label = label;
      this.emit('review');
    }
    this.history.checkpoint(this.doc, label);
  }

  /** ✓ اعتماد ما في المعاينة (يبقى قابلًا للتراجع) */
  acceptReview() {
    if (!this.review) return;
    this.review = null;
    this.emit('review');
  }

  /** ✗ إلغاء كل ما تغيّر منذ بدء المعاينة */
  cancelReview() {
    const r = this.review;
    if (!r) return;
    this.review = null;
    let s = null;
    while (this.history.undoStack.length > r.base) s = this.history.undo(this.doc) || s;
    this.history.redoStack.length = 0;
    this.history.emit();
    if (s) this.restore(s);
    this.emit('review');
  }

  /** تغيير مع نقطة تراجع: app.edit('اسم', () => {...}) */
  edit(label, fn) {
    this.checkpoint(label);
    const r = fn(this.doc);
    this.changed();
    return r;
  }

  changed({ save = true, structure = true } = {}) {
    this.doc.updated = Date.now();
    this.requestRender();
    if (structure) this.emit('layers');
    this.emit('props');
    if (save) {
      this.dirty = true;
      this.autosave();
    }
  }

  undo() {
    const s = this.history.undo(this.doc);
    if (s) this.restore(s);
    if (this.review && !this.iso && this.history.undoStack.length <= this.review.base) {
      this.review = null;
      this.emit('review');
    }
  }

  redo() {
    const s = this.history.redo(this.doc);
    if (s) this.restore(s);
  }

  restore(state) {
    this.doc = state;
    if (this.doc.selectedId && !getLayer(this.doc, this.doc.selectedId)) this.doc.selectedId = null;
    this.emit('select');
    this.changed();
    this.emit('restored');
  }

  // ---------- التحديد ----------
  get selected() {
    return this.doc.selectedId ? getLayer(this.doc, this.doc.selectedId) : null;
  }

  select(id) {
    if (id !== this.doc.selectedId && !this.iso) this.acceptReview();
    this.doc.selectedId = id;
    this.emit('select');
    this.emit('layers');
    this.emit('props');
    this.requestRender();
  }

  // ---------- إضافة الطبقات ----------
  /** يضيف طبقة فوق المحددة (أو في الأعلى) */
  addLayer(layer, { above = this.doc.selectedId, label = 'إضافة طبقة' } = {}) {
    this.edit(label, (doc) => {
      const f = above ? findLayer(doc, above) : null;
      if (f) {
        if (f.layer.type === 'group' && f.layer.open) f.layer.children.push(layer);
        else f.list.splice(f.index + 1, 0, layer);
      } else doc.layers.push(layer);
      doc.selectedId = layer.id;
    });
    this.emit('select');
    return layer;
  }

  insertBelow(layer, refId, label = 'إضافة طبقة') {
    this.edit(label, () => {
      const f = findLayer(this.doc, refId);
      if (f) f.list.splice(f.index, 0, layer);
      else this.doc.layers.unshift(layer);
    });
    return layer;
  }

  // ---------- الأدوات ----------
  registerTool(name, tool) {
    this.tools[name] = tool;
    tool.app = this;
  }

  setTool(name) {
    if (!this.tools[name]) return;
    if (name !== this.toolName && !this.iso) this.acceptReview();
    const prev = this.tools[this.toolName];
    if (prev?.deactivate) prev.deactivate();
    this.toolName = name;
    const t = this.tools[name];
    if (t.activate) t.activate();
    this.emit('tool', name);
    this.requestRender();
  }

  get tool() {
    return this.tools[this.toolName];
  }

  // ---------- الرسم ----------
  requestRender() {
    if (this._renderQueued) return;
    this._renderQueued = true;
    requestAnimationFrame(() => {
      this._renderQueued = false;
      try {
        this.comp = this.renderer.renderDoc(this.doc, { scale: this.previewScale, target: this.comp, fade: this.fadeOpts() });
      } catch (e) {
        console.error(e);
        this.emit('error', e);
      }
      this.emit('rendered');
    });
  }

  /** يرسم فورًا (للاختبارات والتصدير) */
  /** في صفحة العزل: كل ما عدا الطبقة المعزولة (وظلالها ومجموعاتها) شفاف بنسبة قابلة للتعديل */
  fadeOpts() {
    // صفحة العزل (الجوال) أو زر «عزل الطبقة» (التابلت)
    const iso = this.iso?.layerId ? this.iso : this.isolate;
    if (!iso || !iso.layerId) return null;
    const keep = new Set([iso.layerId]);
    const walk = (list, anc) => {
      for (const l of list) {
        if (l.id === iso.layerId) anc.forEach((a) => keep.add(a));
        if (l.type === 'shadow' && l.ref === iso.layerId) keep.add(l.id);
        if (l.children) walk(l.children, [...anc, l.id]);
      }
    };
    walk(this.doc.layers, []);
    return { keep, alpha: iso.alpha };
  }

  renderNow() {
    this.comp = this.renderer.renderDoc(this.doc, { scale: this.previewScale, target: this.comp, fade: this.fadeOpts() });
    this.emit('rendered');
    return this.comp;
  }

  // ---------- الحفظ التلقائي ----------
  async saveNow() {
    if (this.saving) {
      this._saveAgain = true;
      return;
    }
    this.saving = true;
    this.emit('saving', true);
    try {
      const comp = this.comp || this.renderNow();
      await saveProject(this.doc, comp?.width ? thumbnail(comp, 320) : null);
      await setSetting('lastProject', this.doc.id);
      this.lastSaved = Date.now();
      this.dirty = false;
    } catch (e) {
      console.error('فشل الحفظ', e);
      this.emit('error', new Error('تعذّر الحفظ التلقائي: ' + e.message));
    } finally {
      this.saving = false;
      this.emit('saving', false);
      if (this._saveAgain) {
        this._saveAgain = false;
        this.saveNow();
      }
    }
  }

  imageLayers() {
    return allLayers(this.doc.layers).filter((l) => l.type === 'image');
  }
}
