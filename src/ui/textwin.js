// «نافذة النص» (الرسالة 4، البند 2): في الجوال والتابلت تغطي لوحة المفاتيح ثلث الشاشة، فتُكتب الكلمات
// في نافذة صغيرة ملتصقة بأعلى لوحة المفاتيح، بالخط المختار وبحجم مريح، تنمو حتى أربعة أسطر ثم تُمرَّر.
// ✕ تلغي و✓ تعتمد. في اللابتوب يبقى التعديل في نافذة الإدخال المعتادة.
import { h, promptDialog } from './dom.js';
import { icon } from './icons.js';
import { addTextLayer, rerender, ensureFont } from '../features/assets.js';

const PLACEHOLDER = 'اكتب هنا';
let cur = null;

/** ارتفاع لوحة المفاتيح على الشاشة (صفر إن كانت مخفية) */
function keyboardHeight() {
  const vk = navigator.virtualKeyboard?.boundingRect?.height || 0;
  const vv = window.visualViewport;
  const byVV = vv ? Math.max(0, innerHeight - vv.height - vv.offsetTop) : 0;
  return Math.max(vk, byVV);
}

export function isTextWinOpen() {
  return !!cur;
}

export function installTextWindow(app) {
  app.newText = async (at) => {
    if (app.ui === 'laptop') return addTextLayer(app, at);
    const base = app.history.undoStack.length;
    const l = await addTextLayer(app, at, PLACEHOLDER);
    if (l) openTextWin(app, l, { isNew: true, base });
    return l;
  };
  app.editText = async (l) => {
    if (!l?.text) return;
    if (app.ui === 'laptop') {
      const v = await promptDialog('النص', l.text.value);
      if (v == null || v === l.text.value) return;
      app.edit('تعديل النص', () => setValue(l, v));
      return;
    }
    openTextWin(app, l);
  };
}

function setValue(l, v) {
  l.text.value = v;
  l.name = 'نص: ' + v.slice(0, 20);
  rerender(l);
}

export function openTextWin(app, l, { isNew = false, base = app.history.undoStack.length } = {}) {
  closeTextWin();
  if (!l?.text) return;
  // التعديل كله معاينة واحدة: ✓ تعتمد و✕ تعيد ما كان (وتحذف النص الجديد).
  // داخل صفحة (عزل) تبقى معاينة الصفحة نفسها، و✕ هنا ترجع إلى ما قبل النافذة فقط
  const inIso = !!app.iso;
  if (!isNew && !inIso) {
    app.acceptReview();
    app.review = { base: app.history.undoStack.length, label: 'تعديل النص' };
    app.emit('review');
  }
  const id = l.id;
  const live = () => app.doc && findById(app.doc.layers, id);
  let began = isNew;
  const ta = h('textarea', { class: 'twta', dir: 'rtl', rows: 1, spellcheck: false, 'aria-label': 'النص', enterkeyhint: 'enter', 'data-testid': 'textwin-input' });
  ta.value = l.text.value;
  const grow = () => {
    ta.style.height = 'auto';
    const cs = getComputedStyle(ta);
    const lh = parseFloat(cs.lineHeight) || 34;
    const pad = (parseFloat(cs.paddingTop) || 0) * 2;
    ta.style.height = `${Math.min(ta.scrollHeight, lh * 4 + pad)}px`;
  };
  ta.addEventListener('input', () => {
    const t = live();
    if (!t) return;
    if (!began) {
      app.checkpoint('تعديل النص');
      began = true;
    }
    setValue(t, ta.value || ' ');
    app.changed({ save: false, structure: true });
    grow();
  });
  const ok = () => {
    const t = live();
    closeTextWin();
    if (t && !ta.value.trim()) {
      app.edit('حذف النص', (doc) => removeById(doc.layers, id));
      if (!inIso) app.acceptReview();
      return;
    }
    if (!inIso) app.acceptReview();
    app.changed();
    app.emit('props-refresh');
    // نص جديد: تُفتح صفحة النص بإعداداته وحدها
    if (isNew && !inIso && app.ui === 'mobile') app.runItem?.('text', 'write');
  };
  const no = () => {
    closeTextWin();
    if (inIso) {
      while (app.history.undoStack.length > base) app.undo();
      app.history.redoStack.length = 0;
      app.history.emit();
    } else app.cancelReview();
    app.emit('props-refresh');
  };
  const bar = h('div', { class: 'twbar' },
    h('button', { type: 'button', class: 'btn twno', title: 'إلغاء', 'aria-label': 'إلغاء', 'data-testid': 'textwin-cancel', onclick: no }, icon('x', 20)),
    h('div', { class: 'spacer' }),
    h('button', { type: 'button', class: 'btn twok', title: 'تم', 'aria-label': 'تم', 'data-testid': 'textwin-ok', onclick: ok }, icon('check', 20)));
  const el = h('div', { class: 'textwin', role: 'dialog', 'aria-label': 'النص', 'data-testid': 'textwin' }, ta, bar);
  // ملتصقة بأعلى لوحة المفاتيح
  const place = () => (el.style.bottom = `${keyboardHeight()}px`);
  const vv = window.visualViewport;
  vv?.addEventListener('resize', place);
  vv?.addEventListener('scroll', place);
  navigator.virtualKeyboard?.addEventListener?.('geometrychange', place);
  document.body.append(el);
  document.body.classList.add('textwin-open');
  cur = { el, ok, no, off: () => { vv?.removeEventListener('resize', place); vv?.removeEventListener('scroll', place); navigator.virtualKeyboard?.removeEventListener?.('geometrychange', place); } };
  place();
  ta.style.fontFamily = `"${l.text.font}", Tajawal, sans-serif`;
  ta.style.fontWeight = l.text.bold ? 700 : 400;
  ensureFont(l.text).then(grow);
  grow();
  ta.focus();
  if (ta.value === PLACEHOLDER) ta.select();
  else ta.setSelectionRange(ta.value.length, ta.value.length);
}

export function closeTextWin() {
  if (!cur) return;
  const c = cur;
  cur = null;
  c.off();
  c.el.querySelector('textarea')?.blur();
  c.el.remove();
  document.body.classList.remove('textwin-open');
}

function findById(list, id) {
  for (const l of list) {
    if (l.id === id) return l;
    if (l.children) {
      const f = findById(l.children, id);
      if (f) return f;
    }
  }
  return null;
}
function removeById(list, id) {
  const i = list.findIndex((l) => l.id === id);
  if (i >= 0) return list.splice(i, 1);
  for (const l of list) if (l.children) removeById(l.children, id);
}
