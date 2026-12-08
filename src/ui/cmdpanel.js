// أوامر الأداة (التصحيحات الموحّدة §6 و§8): صف واحد من الأيقونات الصغيرة، وتحته الأداة الواحدة التي
// يحتاجها الأمر المختار: منزلق رفيع، أو شريط الألوان الثلاثي، أو قائمة اختيار صغيرة.
// الإعدادات الأكبر (المنحنيات، والمستويات، والتدرج) تُفتح في ورقة سفلية.
// الصف نفسه أسفل صفحة العزل في الجوال، ولوحة عائمة بجانب الأداة في التابلت واللابتوب.
import { h, slider, colorInput, modal, selectBox } from './dom.js';
import { icon } from './icons.js';
import { cmdsOf } from './catalog.js';

export function cmdBtn(c, onClick, testid) {
  return h('button', { type: 'button', class: 'btn cmd', title: c.label, 'aria-label': c.label, 'data-testid': testid, onclick: onClick }, icon(c.icon, 20));
}

/** تشغيل أمر: الأفعال تعمل فورًا، والأدوات تظهر تحت الصف */
export async function runCmd(app, c, show) {
  if (c.run) await c.run(app);
  if (c.slider || c.color || c.choice || c.el) return show(control(app, c)), true;
  if (c.panel) {
    const el = await c.panel(app);
    if (el) await modal(c.label, el, [{ label: '✓', value: null, primary: true, testid: 'panel-done' }], { sheet: true, testid: 'cmd-sheet' });
    app.emit('props-refresh');
    return false;
  }
  return false;
}

/** منزلق أو لون أو اختيار مربوط بالأمر، مع نقطة تراجع لكل تعديل */
export function control(app, c) {
  if (c.el) return c.el(app);
  const hist = c.slider?.hist !== false;
  const live = () => app.changed({ save: false, structure: !!(c.slider?.sync || c.color?.sync) });
  if (c.color) {
    // نقطة تراجع واحدة لكل سحبة، تُغلق عند رفع الإصبع
    let began = false;
    return colorInput(c.color.get(app), (v) => {
      if (!began) app.checkpoint(c.label);
      began = false;
      c.color.set(app, v);
      app.changed();
      app.emit('props-refresh');
    }, {
      testid: 'cmd-color',
      onInput: (v) => {
        if (!began) { app.checkpoint(c.label); began = true; }
        c.color.set(app, v);
        live();
      }
    });
  }
  if (c.choice) {
    return selectBox(c.choice.options, c.choice.get(app), (v) => app.edit(c.label, () => c.choice.set(app, v)), { testid: 'cmd-choice' });
  }
  const s = c.slider;
  return slider({
    label: c.label, min: s.min, max: s.max, step: s.step || 1, unit: s.unit || '', value: Number(s.get(app)) || 0, testid: 'cmd-slider',
    onStart: () => hist && app.checkpoint(c.label),
    onInput: (v) => { s.set(app, v); if (hist) live(); },
    onChange: () => { if (hist) app.changed(); app.emit('props-refresh'); }
  });
}

/** صف الأوامر + منطقة الأداة */
export async function cmdPanel(app, it, { extra = [], compact = false } = {}) {
  const cmds = [...extra, ...(await cmdsOf(it))];
  const opts = h('div', { class: 'cmdopts', hidden: true });
  const row = h('div', { class: 'cmdrow', role: 'toolbar', 'aria-label': it.label, 'data-testid': 'cmdrow' });
  let cur = -1;
  const show = (el) => {
    opts.replaceChildren();
    if (el) opts.append(el);
    opts.hidden = !el;
  };
  const isSet = (c) => c.slider?.zero !== undefined && Math.abs(Number(c.slider.get(app)) - c.slider.zero) > 1e-6;
  const sync = () => cmds.forEach((c, k) => {
    const b = row.children[k];
    if (!b) return;
    b.classList.toggle('on', k === cur || !!c.on?.(app));
    b.classList.toggle('set', isSet(c)); // نقطة صغيرة: المعيار مُعدَّل عن الأصل
  });
  opts.addEventListener('change', () => sync());
  const pick = async (i) => {
    const c = cmds[i];
    if (!c) return;
    // على طريقة سامسونج: لمسة ثانية على المعيار المفتوح تعيده إلى الصفر (الأصل)، ولمسة أخرى تعيد قيمته، للمقارنة
    if (c.slider?.zero !== undefined && cur === i && !opts.hidden) {
      const v = Number(c.slider.get(app));
      app.checkpoint(c.label);
      if (Math.abs(v - c.slider.zero) > 1e-6) { c._saved = v; c.slider.set(app, c.slider.zero); }
      else if (c._saved !== undefined) { c.slider.set(app, c._saved); c._saved = undefined; }
      app.changed();
      app.emit('props-refresh');
      show(control(app, c));
      sync();
      return;
    }
    const ctl = !!(c.slider || c.color || c.choice || c.el);
    if (ctl && cur === i && !opts.hidden) { cur = -1; show(null); sync(); return; }
    if (ctl) cur = i;
    else if (!c.on) { /* فعل: لا يبقى مضيئًا */ }
    await runCmd(app, c, show);
    sync();
  };
  cmds.forEach((c, i) => row.append(cmdBtn(c, () => pick(i), 'cmd-' + i)));
  const el = h('div', { class: 'cmdpanel' + (compact ? ' compact' : '') }, opts, row);
  sync();
  // أداة لها منزلق أو لون أو شبكة يُفتح أولها مباشرة
  const firstCtl = cmds.findIndex((c, i) => i >= extra.length && (c.slider || c.color || c.el));
  if (firstCtl >= 0 && !cmds.slice(extra.length, firstCtl).some((c) => c.run && !c.on)) pick(firstCtl);
  return { el, pick, cmds, sync };
}

/** التابلت واللابتوب: لوحة الأوامر تطفو بجانب زر الأداة */
export async function floatCmdPanel(app, it, anchor) {
  closeFloat();
  const cmds = await cmdsOf(it);
  if (!cmds.length) return;
  const { el } = await cmdPanel(app, it, { compact: true });
  const box = h('div', { class: 'cmdfloat', 'data-testid': 'cmdfloat' }, el);
  document.body.append(box);
  const r = anchor?.getBoundingClientRect?.() || { left: 80, top: 80, right: 80, bottom: 80 };
  const br = box.getBoundingClientRect();
  // الأدوات في جهة اليمين (RTL): اللوحة إلى يسار الزر
  const left = r.left - br.width - 8 > 8 ? r.left - br.width - 8 : r.right + 8;
  box.style.left = `${Math.max(8, Math.min(left, innerWidth - br.width - 8))}px`;
  box.style.top = `${Math.max(8, Math.min(r.top, innerHeight - br.height - 8))}px`;
  setTimeout(() => document.addEventListener('pointerdown', offFloat, true), 0);
}
function offFloat(e) {
  if (e.target.closest?.('.cmdfloat, .mback, .ctxmenu') || e.target.closest?.('.toolrail')) return;
  closeFloat();
}
export function closeFloat() {
  document.querySelector('.cmdfloat')?.remove();
  document.removeEventListener('pointerdown', offFloat, true);
}

/** قائمة أوامر صغيرة قرب نقطة (القائمة السياقية): أيقونة + كلمة، ومعها الاختصار على اللابتوب */
export function popMenu(x, y, items, { testid = 'ctxmenu', laptop = false, icons = false } = {}) {
  closeMenu();
  // icons: صف أيقونات فقط بلا كلمات (قائمة «+»)
  const m = h('div', { class: 'ctxmenu' + (icons ? ' iconrow' : ''), role: 'menu', 'data-testid': testid },
    items.filter(Boolean).map((it) => it === '-' ? h('hr') : h('button', { type: 'button', class: 'cmi', disabled: it.disabled, 'data-testid': it.testid, title: it.label, 'aria-label': it.label, onclick: () => { closeMenu(); it.run(); } },
      icon(it.icon, icons ? 20 : 18), icons ? null : h('span', {}, it.label), laptop && it.key ? h('kbd', {}, it.key) : null)));
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = `${Math.max(6, Math.min(x - r.width / 2, innerWidth - r.width - 6))}px`;
  m.style.top = `${Math.max(6, Math.min(y - r.height - 12 > 40 ? y - r.height - 12 : y + 12, innerHeight - r.height - 6))}px`;
  setTimeout(() => document.addEventListener('pointerdown', offMenu, true), 0);
  return m;
}
function offMenu(e) {
  if (!e.target.closest?.('.ctxmenu')) closeMenu();
}
export function closeMenu() {
  document.querySelector('.ctxmenu')?.remove();
  document.removeEventListener('pointerdown', offMenu, true);
}
