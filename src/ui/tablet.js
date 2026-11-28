// واجهة التابلت (الإصدار 2، المرحلة 2، على طريقة Procreate):
// منزلقان جانبيان لحجم الفرشاة وشفافيتها، وضغط القلم S Pen، وخيار «القلم يرسم فقط»،
// ولوحة الطبقات والخصائص قابلة للطي أو التعويم، وزر اختياري «عزل الطبقة».
import { h, iconBtn, slider } from './dom.js';
import { icon } from './icons.js';
import { getSetting, setSetting } from '../core/store.js';

const SIZE_RANGE = { cut: [4, 300], retouch: [4, 300], adjmask: [10, 400] };

/** منزلق عمودي: السحب لأعلى يزيد، نسبيًا من القيمة الحالية، واللمس المزدوج يعيد القيمة الأولى */
function vslider({ label, min, max, value, testid, onInput, onEnd }) {
  const fill = h('div', { class: 'vs-fill' });
  const thumb = h('div', { class: 'vs-thumb' });
  const val = h('span', { class: 'vs-val' });
  const track = h('div', { class: 'vs-track', role: 'slider', 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max, 'data-testid': testid, title: label }, fill, thumb);
  const el = h('div', { class: 'vs' }, val, track, h('span', { class: 'vs-lbl' }, label));
  let v = value;
  let init = value;
  let lastTap = 0;
  const set = (nv, emit = true) => {
    v = Math.round(Math.max(min, Math.min(max, nv)));
    const t = (v - min) / (max - min);
    fill.style.height = t * 100 + '%';
    thumb.style.bottom = `calc(${t * 100}% - 7px)`;
    val.textContent = v;
    track.setAttribute('aria-valuenow', v);
    if (emit) onInput(v);
  };
  let drag = null;
  track.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const now = Date.now();
    if (now - lastTap < 300) {
      set(init);
      onEnd?.(v);
      lastTap = 0;
      return;
    }
    lastTap = now;
    track.setPointerCapture(e.pointerId);
    drag = { y: e.clientY, v, hgt: track.getBoundingClientRect().height };
  });
  track.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dy = drag.y - e.clientY;
    if (Math.abs(dy) < 2) return;
    set(drag.v + (dy / drag.hgt) * (max - min));
  });
  const end = () => {
    if (drag) onEnd?.(v);
    drag = null;
  };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  track.addEventListener('keydown', (e) => {
    const st = (max - min) / 50;
    if (e.key === 'ArrowUp') set(v + st);
    else if (e.key === 'ArrowDown') set(v - st);
  });
  track.tabIndex = 0;
  set(value, false);
  el.setValue = (nv, range) => {
    if (range) {
      [min, max] = range;
      track.setAttribute('aria-valuemin', min);
      track.setAttribute('aria-valuemax', max);
    }
    init = nv;
    set(nv, false);
  };
  return el;
}

export function installTablet(app, { stage, side, top }) {
  // ---------- المنزلقان الجانبيان ----------
  const sizeS = vslider({ label: 'الحجم', min: 4, max: 300, value: 40, testid: 'vs-size', onInput: (v) => { if (app.tool && 'size' in app.tool) { app.tool.size = v; app.viewport.draw(); } }, onEnd: () => app.emit('tool-options') });
  const opS = vslider({ label: 'الشفافية', min: 1, max: 100, value: 100, testid: 'vs-opacity', onInput: (v) => { if (app.tool && 'opacity' in app.tool) app.tool.opacity = v; }, onEnd: () => app.emit('tool-options') });
  const penB = h('button', { type: 'button', class: 'vs-pen', title: 'القلم يرسم فقط، والإصبع يحرّك العرض', 'aria-label': 'القلم يرسم فقط', 'data-testid': 'pen-only', onclick: () => setPenOnly(!app.penOnly) }, icon('pen', 18));
  const vs = h('div', { class: 'vsliders', 'data-testid': 'vsliders' }, sizeS, opS, penB);
  stage.append(vs);
  const syncSliders = () => {
    const t = app.tool;
    const n = app.toolName;
    const has = t && 'size' in t && (n === 'cut' ? ['brush', 'hair'].includes(t.mode) : n === 'retouch' ? !['remove', 'extend'].includes(t.mode) : n === 'adjmask' ? t.mode === 'brush' : true);
    vs.classList.toggle('show', !!has);
    if (!has) return;
    sizeS.setValue(t.size, SIZE_RANGE[app.toolName] || [4, 400]);
    opS.style.display = 'opacity' in t ? '' : 'none';
    if ('opacity' in t) opS.setValue(t.opacity);
  };
  app.on('tool', syncSliders);
  app.on('tool-options', syncSliders);
  function setPenOnly(on) {
    app.penOnly = !!on;
    penB.classList.toggle('on', app.penOnly);
    setSetting('penOnly', app.penOnly).catch(() => {});
  }
  app.setPenOnly = setPenOnly;
  app.setPressure = (on) => {
    app.pressureOn = !!on;
    setSetting('pressure', app.pressureOn).catch(() => {});
  };

  // ---------- طي اللوحة الجانبية وتعويمها ----------
  const state = { hidden: false, float: false, x: 16, y: 70 };
  const save = () => setSetting('sideState', { ...state }).catch(() => {});
  const apply = () => {
    document.body.classList.toggle('side-hidden', state.hidden);
    document.body.classList.toggle('side-float', state.float);
    side.style.left = state.float ? state.x + 'px' : '';
    side.style.top = state.float ? state.y + 'px' : '';
    collapseB.classList.toggle('on', !state.hidden);
    floatB.classList.toggle('on', state.float);
    requestAnimationFrame(() => app.viewport?.resize());
  };
  const collapseB = iconBtn('panel', 'إظهار أو طي اللوحات', () => { state.hidden = !state.hidden; apply(); save(); }, { testid: 'side-toggle', showLabel: false, cls: 'side-toggle' });
  top.querySelector('.tb-actions')?.prepend(collapseB);
  const floatB = iconBtn('float', 'لوحة عائمة', () => { state.float = !state.float; state.hidden = false; apply(); save(); }, { testid: 'side-float', showLabel: false, cls: 'flat side-float-btn' });
  const grip = h('div', { class: 'side-grip', title: 'اسحب لتحريك اللوحة' }, h('span'), floatB);
  side.prepend(grip);
  grip.addEventListener('pointerdown', (e) => {
    if (!state.float || e.target.closest('button')) return;
    grip.setPointerCapture(e.pointerId);
    const r = side.getBoundingClientRect();
    const d = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    const mv = (ev) => {
      state.x = Math.max(0, Math.min(innerWidth - 120, ev.clientX - d.dx));
      state.y = Math.max(0, Math.min(innerHeight - 80, ev.clientY - d.dy));
      side.style.left = state.x + 'px';
      side.style.top = state.y + 'px';
    };
    const up = () => {
      grip.removeEventListener('pointermove', mv);
      grip.removeEventListener('pointerup', up);
      save();
    };
    grip.addEventListener('pointermove', mv);
    grip.addEventListener('pointerup', up);
  });

  // ---------- عزل الطبقة (اختياري) ----------
  let isoAlpha = 30;
  const fade = slider({ label: 'شفافية البقية', min: 0, max: 100, value: isoAlpha, unit: '٪', testid: 'isolate-fade', onInput: (v) => { isoAlpha = v; if (app.isolate) { app.isolate.alpha = v / 100; app.requestRender(); } } });
  const isoB = h('button', { type: 'button', class: 'isolate-btn', 'data-testid': 'isolate', title: 'عزل الطبقة: بقية الطبقات شبه شفافة', onclick: () => setIsolate(!app.isolate) }, icon('focus', 18), h('span', {}, 'عزل الطبقة'));
  const isoBox = h('div', { class: 'isolate-box' }, isoB, h('div', { class: 'isolate-fade' }, fade));
  stage.append(isoBox);
  function setIsolate(on) {
    app.isolate = on && app.doc.selectedId ? { layerId: app.doc.selectedId, alpha: isoAlpha / 100 } : null;
    isoBox.classList.toggle('on', !!app.isolate);
    app.requestRender();
  }
  app.setIsolate = setIsolate;
  app.on('select', () => {
    if (app.isolate) {
      app.isolate.layerId = app.doc.selectedId;
      if (!app.isolate.layerId) setIsolate(false);
      app.requestRender();
    }
  });
  app.on('doc', () => app.isolate && setIsolate(false));

  return {
    async init() {
      Object.assign(state, (await getSetting('sideState', null)) || {});
      app.penOnly = !!(await getSetting('penOnly', false));
      app.pressureOn = (await getSetting('pressure', true)) !== false;
      penB.classList.toggle('on', app.penOnly);
      apply();
      syncSliders();
    }
  };
}
