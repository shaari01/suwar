// الإصدار 2، المرحلة 4: «خيارات المزج» (Layer Style) كما في Photoshop.
// الجوال: قائمة مؤثرات، وكل مؤثر يفتح إعداداته في ورقة سفلية.
// التابلت: لوحة جانبية بقائمة المؤثرات وعلامات تفعيل.
// اللابتوب: نافذة Layer Style كاملة، القائمة في جانب والإعدادات بالأرقام في الجانب الآخر.
import { h, toast, modal, slider, selectBox, toggle, pickFiles, colorField } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { styleRenderer } from '../core/render.js';
import { blendToComposite, BLEND_MODES } from '../core/doc.js';
import { mk, ctx2d, blobToCanvas } from '../core/canvas.js';
import { rasterId, deepCloneKeepRasters, uid } from '../core/util.js';
import { EFFECTS, PATTERNS, defaultEffect, defaultStyle, hasStyle, hasEffects, renderStyle, blendIfMask } from './layerstyle-engine.js';

export { hasStyle, hasEffects };

// ---------------------------------------------------------------- الربط بالمحرك
const cache = new Map(); // layerId -> { key, res }
function styleKey(r, l, lc, scale) {
  const st = JSON.stringify(l.style, (k, v) => (v && typeof v === 'object' && (v instanceof HTMLCanvasElement || (typeof OffscreenCanvas !== 'undefined' && v instanceof OffscreenCanvas)) ? 'r' + rasterId(v) : v));
  const px = l.type === 'group' ? 'g' + Math.random() : r.layerKey(l) + [l.x, l.y, l.sx, l.sy, l.rot].join(',');
  return st + '|' + px + '|' + lc.width + 'x' + lc.height + '|' + scale;
}
/** يصلح قيمًا تالفة (كائن أو NaN مكان رقم أو لون) كتبها خطأ سابق في أوامر المؤثرات، فلا يتعطل الرسم ولا الحفظ */
const prim = (v) => v == null || typeof v !== 'object' || Array.isArray(v) || v instanceof HTMLCanvasElement;
export function repairStyle(l) {
  if (!Number.isFinite(l.opacity)) l.opacity = 1;
  if (typeof l.blend !== 'string' && l.blend != null) l.blend = 'normal';
  const s = l.style;
  if (!s || typeof s !== 'object') return;
  const ds = defaultStyle();
  if (!Number.isFinite(s.fill)) s.fill = 100;
  if (!s.blendIf || typeof s.blendIf !== 'object') s.blendIf = ds.blendIf;
  for (const k in ds.blendIf) if (!Number.isFinite(s.blendIf[k])) s.blendIf[k] = ds.blendIf[k];
  if (!s.effects || typeof s.effects !== 'object') s.effects = {};
  for (const id in s.effects) {
    const e = s.effects[id];
    if (!e || typeof e !== 'object') { delete s.effects[id]; continue; }
    const d = defaultEffect(id);
    for (const k in e) {
      if (!(k in d) || d[k] === null) continue;
      const v = e[k];
      const bad = typeof d[k] === 'number' ? !Number.isFinite(v) : typeof d[k] === 'string' || typeof d[k] === 'boolean' ? typeof v !== typeof d[k] : !prim(v);
      if (bad) e[k] = d[k];
    }
  }
}
styleRenderer.applies = (l) => {
  if (l?.style) repairStyle(l);
  return hasStyle(l);
};
styleRenderer.draw = (r, g, l, lc, backdrop, scale) => {
  const key = styleKey(r, l, lc, scale);
  let c = cache.get(l.id);
  if (!c || c.key !== key) {
    c = { key, res: renderStyle(lc, l.style, scale) };
    if (l.type !== 'group') cache.set(l.id, c);
    if (cache.size > 64) cache.delete(cache.keys().next().value);
  }
  const { outer, content } = c.res;
  const b = l.style.blendIf;
  const ifOn = b && (b.thisLo > 0 || b.thisHi < 255 || b.underLo > 0 || b.underHi < 255);
  const m = ifOn ? blendIfMask(lc, backdrop, b) : null;
  const masked = (cv) => {
    if (!m) return cv;
    const t = mk(cv.width, cv.height);
    const tg = ctx2d(t);
    tg.drawImage(cv, 0, 0);
    tg.globalCompositeOperation = 'destination-in';
    tg.drawImage(m, 0, 0);
    return t;
  };
  for (const o of outer) {
    g.save();
    g.globalAlpha = l.opacity * o.opacity;
    g.globalCompositeOperation = !o.blend || o.blend === 'normal' ? 'source-over' : o.blend;
    g.drawImage(masked(o.canvas), 0, 0);
    g.restore();
  }
  g.save();
  g.globalAlpha = l.opacity;
  g.globalCompositeOperation = blendToComposite(l.blend);
  g.drawImage(masked(content), 0, 0);
  g.restore();
};

// ---------------------------------------------------------------- الحقول
const BLENDS = BLEND_MODES;
const ANG = { min: -180, max: 180, unit: '°' };
export const FIELDS = {
  general: [
    ['blend', 'select', 'نمط الدمج', { options: BLENDS, layer: true }],
    ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪', layer: true }],
    ['fill', 'range', 'شفافية التعبئة (Fill)', { min: 0, max: 100, unit: '٪' }],
    ['blendIf.thisLo', 'range', 'هذه الطبقة: أدنى سطوع', { min: 0, max: 255 }],
    ['blendIf.thisHi', 'range', 'هذه الطبقة: أعلى سطوع', { min: 0, max: 255 }],
    ['blendIf.underLo', 'range', 'الطبقة السفلية: أدنى سطوع', { min: 0, max: 255 }],
    ['blendIf.underHi', 'range', 'الطبقة السفلية: أعلى سطوع', { min: 0, max: 255 }]
  ],
  dropShadow: [['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['color', 'color', 'اللون'], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }], ['angle', 'range', 'الزاوية', ANG], ['distance', 'range', 'المسافة', { min: 0, max: 300, unit: 'px' }], ['spread', 'range', 'الانتشار', { min: 0, max: 100, unit: '٪' }], ['size', 'range', 'الحجم', { min: 0, max: 250, unit: 'px' }]],
  innerShadow: [['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['color', 'color', 'اللون'], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }], ['angle', 'range', 'الزاوية', ANG], ['distance', 'range', 'المسافة', { min: 0, max: 300, unit: 'px' }], ['choke', 'range', 'الانقباض', { min: 0, max: 100, unit: '٪' }], ['size', 'range', 'الحجم', { min: 0, max: 250, unit: 'px' }]],
  outerGlow: [['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['color', 'color', 'اللون'], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }], ['spread', 'range', 'الانتشار', { min: 0, max: 100, unit: '٪' }], ['size', 'range', 'الحجم', { min: 0, max: 250, unit: 'px' }]],
  innerGlow: [['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['color', 'color', 'اللون'], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }], ['source', 'select', 'المصدر', { options: [['edge', 'من الحافة'], ['center', 'من المركز']] }], ['choke', 'range', 'الانقباض', { min: 0, max: 100, unit: '٪' }], ['size', 'range', 'الحجم', { min: 0, max: 250, unit: 'px' }]],
  bevel: [['style', 'select', 'النوع', { options: [['inner', 'بروز داخلي'], ['outer', 'بروز خارجي'], ['emboss', 'نقش'], ['pillow', 'نقش وسادي']] }], ['depth', 'range', 'العمق', { min: 1, max: 1000, unit: '٪' }], ['direction', 'select', 'الاتجاه', { options: [['up', 'أعلى'], ['down', 'أسفل']] }], ['size', 'range', 'الحجم', { min: 0, max: 250, unit: 'px' }], ['soften', 'range', 'النعومة', { min: 0, max: 16, unit: 'px' }], ['angle', 'range', 'زاوية الضوء', ANG], ['altitude', 'range', 'ارتفاع الضوء', { min: 0, max: 90, unit: '°' }], ['hiColor', 'color', 'لون الإضاءة'], ['hiOpacity', 'range', 'شفافية الإضاءة', { min: 0, max: 100, unit: '٪' }], ['shColor', 'color', 'لون الظل'], ['shOpacity', 'range', 'شفافية الظل', { min: 0, max: 100, unit: '٪' }]],
  satin: [['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['color', 'color', 'اللون'], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }], ['angle', 'range', 'الزاوية', ANG], ['distance', 'range', 'المسافة', { min: 1, max: 250, unit: 'px' }], ['size', 'range', 'الحجم', { min: 0, max: 250, unit: 'px' }], ['invert', 'toggle', 'عكس']],
  colorOverlay: [['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['color', 'color', 'اللون'], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }]],
  gradientOverlay: [['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }], ['type', 'select', 'النوع', { options: [['linear', 'خطي'], ['radial', 'مركزي'], ['angle', 'زاوي']] }], ['angle', 'range', 'الزاوية', ANG], ['scale', 'range', 'المقياس', { min: 10, max: 150, unit: '٪' }], ['reverse', 'toggle', 'عكس الاتجاه'], ['stops', 'stops', 'الألوان']],
  patternOverlay: [['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }], ['pattern', 'pattern', 'النقش'], ['color', 'color', 'لون النقش'], ['scale', 'range', 'المقياس', { min: 10, max: 1000, unit: '٪' }]],
  stroke: [['size', 'range', 'الحجم', { min: 1, max: 250, unit: 'px' }], ['position', 'select', 'الموضع', { options: [['outside', 'خارج'], ['inside', 'داخل'], ['center', 'منتصف']] }], ['blend', 'select', 'نمط الدمج', { options: BLENDS }], ['opacity', 'range', 'الشفافية', { min: 0, max: 100, unit: '٪' }], ['fill', 'select', 'التعبئة', { options: [['color', 'لون'], ['gradient', 'تدرج']] }], ['color', 'color', 'اللون', { when: (e) => e.fill !== 'gradient' }], ['angle', 'range', 'زاوية التدرج', { ...ANG, when: (e) => e.fill === 'gradient' }], ['stops', 'stops', 'ألوان التدرج', { when: (e) => e.fill === 'gradient' }]]
};

export const getP = (o, path) => path.split('.').reduce((a, k) => a?.[k], o);
export const setP = (o, path, v) => {
  const ks = path.split('.');
  let a = o;
  for (const k of ks.slice(0, -1)) a = a[k] ??= {};
  a[ks.at(-1)] = v;
};

/** منزلق: على الجوال والتابلت المنزلق الآمن للّمس، وعلى اللابتوب منزلق + خانة رقم */
function rangeField(app, label, value, o, onInput, testid) {
  if (app.ui !== 'laptop') return slider({ label, min: o.min, max: o.max, value, unit: o.unit || '', testid, onInput });
  const num = h('input', { type: 'number', class: 'text ls-num', min: o.min, max: o.max, value, 'data-testid': testid ? testid + '-n' : undefined, 'aria-label': label });
  const rng = h('input', { type: 'range', min: o.min, max: o.max, value, 'data-testid': testid, 'aria-label': label });
  rng.addEventListener('input', () => {
    num.value = rng.value;
    onInput(+rng.value);
  });
  num.addEventListener('change', () => {
    const v = Math.max(o.min, Math.min(o.max, +num.value || 0));
    num.value = v;
    rng.value = v;
    onInput(v);
  });
  return h('label', { class: 'ls-row' }, h('span', { class: 'ls-lbl' }, label), rng, num, h('span', { class: 'ls-u' }, o.unit || ''));
}

export function stopsField(e, key, onChange) {
  const box = h('div', { class: 'ls-stops' });
  const render = () => {
    box.replaceChildren();
    const stops = e[key];
    stops.forEach((s, i) => {
      const c = h('input', { type: 'color', value: s.c, 'aria-label': 'لون' });
      c.addEventListener('input', () => { s.c = c.value; onChange(); });
      const p = h('input', { type: 'number', class: 'text ls-num', min: 0, max: 100, value: s.p, 'aria-label': 'الموضع' });
      p.addEventListener('change', () => { s.p = Math.max(0, Math.min(100, +p.value || 0)); onChange(); });
      const del = h('button', { type: 'button', class: 'mini', 'aria-label': 'حذف اللون', disabled: stops.length <= 2, onclick: () => { stops.splice(i, 1); render(); onChange(); } }, icon('trash', 16));
      box.append(h('div', { class: 'ls-stop' }, c, p, h('span', { class: 'ls-u' }, '٪'), del));
    });
    box.append(h('button', { type: 'button', class: 'btn small', 'data-testid': 'ls-add-stop', onclick: () => { stops.push({ c: '#808080', p: 50 }); render(); onChange(); } }, '+ لون'));
  };
  render();
  return box;
}

export function patternField(e, onChange) {
  const sel = selectBox(PATTERNS, e.pattern, async (v) => {
    if (v === 'image') {
      const [f] = await pickFiles({ accept: 'image/*', multiple: false });
      if (!f) return;
      const { canvas } = await blobToCanvas(f, 512);
      e.image = canvas;
    }
    e.pattern = v;
    onChange();
  }, { label: 'النقش', testid: 'ls-pattern' });
  return sel;
}

/** يبني إعدادات مؤثر واحد (أو العامة) */
function effectForm(app, l, id, onChange) {
  const body = h('div', { class: 'ls-form', 'data-testid': 'ls-form-' + id });
  const e = id === 'general' ? null : l.style.effects[id];
  const render = () => {
    body.replaceChildren();
    for (const [key, type, label, o = {}] of FIELDS[id]) {
      const target = id === 'general' ? (o.layer ? l : l.style) : e;
      if (o.when && !o.when(e)) continue;
      const tid = 'ls-' + id + '-' + key.replace('.', '-');
      let v = getP(target, key);
      if (id === 'general' && key === 'opacity') v = Math.round(l.opacity * 100);
      const set = (nv) => {
        if (id === 'general' && key === 'opacity') l.opacity = nv / 100;
        else setP(target, key, nv);
        onChange();
      };
      if (type === 'range') body.append(rangeField(app, label, v, o, set, tid));
      else if (type === 'select') body.append(selectBox(o.options, v, (nv) => { set(nv); if (FIELDS[id].some((f) => f[3]?.when)) render(); }, { label, testid: tid }));
      else if (type === 'color') {
        body.append(colorField(label, v, set, { onInput: set, testid: tid }));
      } else if (type === 'toggle') body.append(toggle(label, !!v, set, tid));
      else if (type === 'stops') body.append(h('div', { class: 'field' }, h('span', {}, label), stopsField(e, key, onChange)));
      else if (type === 'pattern') body.append(patternField(e, onChange));
    }
      };
  render();
  return body;
}

// ---------------------------------------------------------------- النافذة
export function ensure(l, id) {
  l.style ??= defaultStyle();
  l.style.effects ??= {};
  if (id && id !== 'general' && !l.style.effects[id]) l.style.effects[id] = defaultEffect(id);
}

export async function openBlending(app, l = app.selected, focus = null) {
  if (!l) return toast('اختر طبقة أولًا', { kind: 'warn' });
  if (l.type !== 'image' && l.type !== 'group') return toast('خيارات المزج لطبقات الصور والنص والمجموعات', { kind: 'warn' });
  app.acceptReview?.();
  app.checkpoint('خيارات المزج');
  ensure(l, focus);
  if (focus && focus !== 'general') l.style.effects[focus].on = true;
  let q = false;
  const changed = () => {
    if (q) return;
    q = true;
    requestAnimationFrame(() => {
      q = false;
      app.changed({ save: false, structure: false });
      app.emit('layers');
    });
  };
  if (focus && focus !== 'general') changed();
  const ui = app.ui;
  let result;
  if (ui === 'mobile') result = await mobileEditor(app, l, focus, changed);
  else result = await deskEditor(app, l, focus, changed);
  if (result === 'ok') {
    // نحذف المؤثرات المطفأة حتى يبقى الملف خفيفًا
    for (const [k, e] of Object.entries(l.style.effects)) if (!e.on) delete l.style.effects[k];
    app.acceptReview();
    app.changed();
    app.emit('layers');
  } else {
    app.cancelReview();
    app.emit('layers');
  }
}

function effectList(app, l, current, onPick, changed) {
  const list = h('div', { class: 'lsx-list', role: 'list', 'data-testid': 'ls-list' });
  const rows = [['general', 'خيارات المزج العامة']].concat(EFFECTS.map((e) => [e.id, e.label]));
  const render = () => {
    list.replaceChildren();
    for (const [id, label] of rows) {
      const e = l.style.effects[id];
      const cb = id === 'general' ? null : h('input', { type: 'checkbox', 'data-testid': 'ls-on-' + id, 'aria-label': 'تفعيل ' + label });
      if (cb) {
        cb.checked = !!e?.on;
        cb.addEventListener('click', (ev) => ev.stopPropagation());
        cb.addEventListener('change', () => {
          ensure(l, id);
          l.style.effects[id].on = cb.checked;
          changed();
          if (cb.checked) onPick(id);
        });
      }
      list.append(h('div', { class: 'ls-item' + (id === current() ? ' on' : ''), role: 'listitem', 'data-testid': 'ls-item-' + id, onclick: () => { ensure(l, id); onPick(id); } },
        cb || h('span', { class: 'ls-cb-sp' }), h('span', { class: 'lsx-name' }, label), app.ui === 'mobile' ? icon('left', 16) : null));
    }
  };
  render();
  list.refresh = render;
  return list;
}

function toolsRow(app, l, refresh, changed) {
  return h('div', { class: 'ls-tools' },
    h('button', { type: 'button', class: 'btn small', 'data-testid': 'ls-copy', onclick: () => copyStyle(app, l) }, 'نسخ المؤثرات'),
    h('button', { type: 'button', class: 'btn small', 'data-testid': 'ls-paste', onclick: () => { if (pasteInto(l)) { refresh(); changed(); } } }, 'لصق'),
    h('button', { type: 'button', class: 'btn small', 'data-testid': 'ls-clear', onclick: () => { l.style = defaultStyle(); refresh(); changed(); } }, 'مسح'));
}

async function deskEditor(app, l, focus, changed) {
  let cur = focus || 'general';
  const detail = h('div', { class: 'ls-detail' });
  const title = h('h3', { class: 'ls-h' });
  const showDetail = () => {
    title.textContent = cur === 'general' ? 'خيارات المزج العامة' : EFFECTS.find((e) => e.id === cur).label + ' (' + EFFECTS.find((e) => e.id === cur).en + ')';
    detail.replaceChildren(title, effectForm(app, l, cur, () => { changed(); }));
  };
  const list = effectList(app, l, () => cur, (id) => { cur = id; list.refresh(); showDetail(); }, changed);
  const refresh = () => { list.refresh(); showDetail(); };
  showDetail();
  const body = h('div', { class: 'ls-wrap' }, h('div', { class: 'ls-side' }, list), detail);
  const foot = toolsRow(app, l, refresh, changed);
  return modal('خيارات المزج: ' + l.name, h('div', {}, body, foot), [
    { label: 'إلغاء', value: 'cancel', testid: 'ls-cancel' },
    { label: 'تم', value: 'ok', primary: true, testid: 'ls-ok' }
  ], { wide: true, testid: 'layer-style' });
}

async function mobileEditor(app, l, focus, changed) {
  let cur = null;
  const list = effectList(app, l, () => cur, async (id) => {
    cur = id;
    const lbl = id === 'general' ? 'خيارات المزج العامة' : EFFECTS.find((e) => e.id === id).label;
    await modal(lbl, effectForm(app, l, id, changed), [{ label: 'تم', value: null, primary: true, testid: 'ls-sheet-done' }], { sheet: true, testid: 'ls-sheet' });
    cur = null;
    list.refresh();
  }, changed);
  const p = modal('خيارات المزج', h('div', {}, list, toolsRow(app, l, () => list.refresh(), changed)), [
    { label: 'إلغاء', value: 'cancel', testid: 'ls-cancel' },
    { label: 'تم', value: 'ok', primary: true, testid: 'ls-ok' }
  ], { sheet: true, testid: 'layer-style' });
  if (focus) setTimeout(() => list.querySelector(`[data-testid=ls-item-${focus}]`)?.click(), 50);
  return p;
}

// ---------------------------------------------------------------- نسخ ولصق وأنماطي
let clip = null;
export function copyStyle(app, l = app.selected) {
  if (!l?.style || !hasStyle(l)) return toast('لا مؤثرات في هذه الطبقة', { kind: 'warn' });
  clip = deepCloneKeepRasters(l.style);
  toast('نُسخت المؤثرات');
}
function pasteInto(l) {
  if (!clip) {
    toast('لا مؤثرات منسوخة بعد', { kind: 'warn' });
    return false;
  }
  l.style = deepCloneKeepRasters(clip);
  return true;
}
export function pasteStyle(app, l = app.selected) {
  if (!l) return toast('اختر طبقة أولًا', { kind: 'warn' });
  if (!clip) return toast('لا مؤثرات منسوخة بعد', { kind: 'warn' });
  app.edit('لصق المؤثرات', () => pasteInto(l));
  app.emit('layers');
}
export function clearStyle(app, l = app.selected) {
  if (!l?.style) return toast('لا مؤثرات في هذه الطبقة', { kind: 'warn' });
  app.edit('مسح المؤثرات', () => (l.style = null));
  app.emit('layers');
}

// ---------------------------------------------------------------- أوامر صفحة العزل (نموذج «كلمة»)
// كل حقل في المؤثر يصير أمرًا بأيقونة وكلمة واحدة: المنزلق منزلق رفيع، واللون المنزلقات الثلاثة،
// والاختيار قائمة صغيرة، والتدرج والنقش يفتحان في ورقة سفلية.
const ONE = {
  blend: ['blend', 'دمج'], opacity: ['droplet', 'شفافية'], fill: ['bucket', 'تعبئة'], color: ['pipette', 'لون'], angle: ['sunDir', 'زاوية'],
  distance: ['move', 'مسافة'], spread: ['fullscreen', 'انتشار'], size: ['circle__Scaling', 'حجم'], choke: ['shrink', 'انقباض'], source: ['crosshair', 'مصدر'],
  style: ['gem', 'نوع'], depth: ['arrowDown', 'عمق'], direction: ['arrowUp', 'اتجاه'], soften: ['feather', 'نعومة'], altitude: ['sunset', 'ارتفاع'],
  hiColor: ['sun__Lightbulb', 'إضاءة'], hiOpacity: ['sunMedium', 'شدتها'], shColor: ['moon', 'ظل'], shOpacity: ['sunDim', 'شدته'], invert: ['contrast__Rewind', 'عكس'],
  type: ['shapes', 'نوع'], scale: ['scaling', 'مقياس'], reverse: ['flip', 'عكس'], stops: ['rainbow', 'ألوان'], pattern: ['grid', 'نقش'], position: ['frame', 'موضع'],
  'blendIf.thisLo': ['levels', 'أدنى'], 'blendIf.thisHi': ['levels', 'أعلى'], 'blendIf.underLo': ['layers', 'تحتها'], 'blendIf.underHi': ['layers2', 'فوقها']
};

/** تفعيل مؤثر (أو خيارات المزج العامة) على الطبقة عند فتح أداته */
export function enableEffect(app, l, id) {
  if (!l || (l.type !== 'image' && l.type !== 'group')) return;
  ensure(l, id);
  if (id !== 'general') l.style.effects[id].on = true;
  app.changed({ save: false, structure: false });
  app.emit('layers');
}

export function fxCmds(app, id) {
  const L = () => app.selected;
  const changed = () => {
    app.changed({ save: false, structure: false });
    app.emit('layers');
  };
  const target = (o) => {
    const l = L();
    if (!l?.style) return null;
    if (id === 'general') return o.layer ? l : l.style;
    return l.style.effects?.[id] || null;
  };
  const cmds = [];
  for (const [key, type, label, o = {}] of FIELDS[id]) {
    const [ic, word] = ONE[key] || ['sliders', label.split(' ')[0]];
    const get = () => {
      const t = target(o);
      if (!t) return 0;
      if (id === 'general' && key === 'opacity') return Math.round(L().opacity * 100);
      return getP(t, key);
    };
    // الأوامر تنادي set(app, v): الوسيط الأول هو البرنامج لا القيمة
    const set = (a, v) => {
      const t = target(o);
      if (!t) return;
      if (id === 'general' && key === 'opacity') L().opacity = v / 100;
      else setP(t, key, v);
    };
    if (type === 'range') cmds.push({ icon: ic, label: word, slider: { min: o.min, max: o.max, unit: o.unit || '', get, set } });
    else if (type === 'color') cmds.push({ icon: ic, label: word, color: { get, set } });
    else if (type === 'select') cmds.push({ icon: ic, label: word, choice: { options: o.options, get, set } });
    else if (type === 'toggle') cmds.push({ icon: ic, label: word, run: () => { app.checkpoint(label); set(app, !get()); app.changed(); }, on: () => !!get() });
    else if (type === 'stops') cmds.push({ icon: ic, label: word, panel: () => { const t = target(o); return t ? stopsField(t, key, changed) : null; } });
    else if (type === 'pattern') cmds.push({ icon: ic, label: word, panel: () => { const t = target(o); return t ? patternField(t, changed) : null; } });
  }
  if (id !== 'general') {
    cmds.push({ icon: 'eyeOff', label: 'إيقاف', run: () => { const e = target({}); if (!e) return; app.checkpoint('إيقاف المؤثر'); e.on = !e.on; app.changed(); app.emit('layers'); }, on: () => target({})?.on === false });
  }
  return cmds;
}

// ---------------------------------------------------------------- التركيب
export default {
  install({ app }) {
    app.openBlending = (l, focus) => openBlending(app, l, focus);
    app.layerStyle = { copy: () => copyStyle(app), paste: () => pasteStyle(app), clear: () => clearStyle(app), hasStyle, hasEffects, EFFECTS };
  }
};
