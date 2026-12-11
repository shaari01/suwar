import { oneWord } from './uicons.js';
// هيكل الواجهة بنموذج «كلمة» (التصحيحات الموحّدة §2 إلى §9، والرسالة 4):
// الجوال من الأعلى: الشريط العلوي (البيت يسارًا؛ وتحديد، ويد، وعدسة، وتراجع، وتقدّم، ومعاينة يمينًا)،
// ثم شاشة العمل، ثم صف أدوات التبويب، ثم صف الطبقات (صور مصغرة)، ثم التبويبات. كلها أيقونات بلا كلمات.
// اختيار أداة يفتح صفحة العزل: ✕ و✓ في الأعلى، وصف أوامر الأداة ومنزلق رفيع في الأسفل.
// التابلت واللابتوب: التبويبات أعلى، والأدوات في عمود جانبي، وأوامر الأداة في لوحة عائمة بجانبها.
import { h, toast, modal, confirmDialog, selectBox, toggle, slider, pickFiles, promptDialog } from './dom.js';
import { icon } from './icons.js';
import { CATS, buildCatalog, buildActions, needOf, cmdsOf, cmdsNow, hasClip, addFromFile, addFromStudio } from './catalog.js';
import { cmdPanel, cmdBtn, floatCmdPanel, closeFloat, popMenu, closeMenu } from './cmdpanel.js';
import { PropsPanel } from './props.js';
import { getSetting, setSetting, listProjects, loadProject, deleteProject } from '../core/store.js';
import { flattenForUi, findLayer, createGroup, layerBounds } from '../core/doc.js';
import { duplicateLayer, deleteLayer, mergeDown, groupLayer, ungroup, rasterizeLayer, layerFromDocCanvas } from '../core/ops.js';
import { importFiles, newDocDialog, projectsDialog } from './io.js';
import { rasterId } from '../core/util.js';
import { mk, ctx2d } from '../core/canvas.js';

/** يختار الواجهة: يدوي من الإعدادات، وإلا حسب العرض ونوع المؤشر */
export function detectUi(pref) {
  if (pref && pref !== 'auto') return pref;
  const w = window.innerWidth;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const fine = matchMedia('(any-pointer: fine)').matches;
  if (w < 600) return 'mobile';
  if (w < 1200 || (coarse && !fine)) return 'tablet';
  return 'laptop';
}

const tbtn = (ic, label, onclick, testid, cls = '') => h('button', { type: 'button', class: 'btn tb ' + cls, title: label, 'aria-label': label, 'data-testid': testid, onclick }, icon(ic, 20));

export function buildShell(app, parts) {
  const { top, tbActions, rail, stage, side, optBar, showSideTab } = parts;
  const catalog = buildCatalog(app);
  const actions = buildActions(app);
  app.catalog = catalog;
  app.actions = new Map(actions.map((a) => [a.id, a]));
  app.tabs = CATS.map((c) => ({ ...c, items: catalog[c.id] }));
  let activeTab = 'select';
  let ui = null;
  let uiPref = 'auto';

  // ---------- الشريط العلوي ----------
  let lensB;
  const selB = tbtn('pointer', 'تحديد', () => app.setTool('move'), 'tb-select');
  const handB = tbtn('hand', 'يد', () => app.setTool(app.toolName === 'hand' ? 'move' : 'hand'), 'tb-hand');
  lensB = tbtn('search', 'عدسة', () => lensPopover(app, lensB), 'tb-lens');
  const undoB = tbtn('undo', 'تراجع', () => app.undo(), 'undo');
  const redoB = tbtn('redo', 'تقدّم', () => app.redo(), 'redo');
  const playB = tbtn('play', 'معاينة', () => openPreview(app), 'tb-preview');
  const homeB = tbtn('home', 'البيت', () => showHome(true), 'home-btn', 'homeb');
  tbActions.replaceChildren(selB, handB, lensB, undoB, redoB, playB);
  top.append(homeB);
  const syncTop = () => {
    selB.classList.toggle('on', app.toolName === 'move');
    handB.classList.toggle('on', app.toolName === 'hand');
    undoB.disabled = !app.history.canUndo();
    redoB.disabled = !app.history.canRedo();
  };
  app.on('tool', syncTop);
  app.on('history', syncTop);
  app.openPreview = () => openPreview(app);
  app.isoOk = () => isoOk();

  // ---------- التبويبات ----------
  const catBar = h('nav', { class: 'catbar', role: 'tablist', 'data-testid': 'maintabs' });
  const tabBtns = {};
  for (const t of CATS.filter((c) => !c.hidden)) {
    const b = h('button', { type: 'button', class: 'btn mtab', role: 'tab', 'data-testid': 'mtab-' + t.id, 'data-cat': t.id, title: t.label, 'aria-label': t.label, onclick: () => selectTab(t.id) }, icon(t.icon, 20));
    tabBtns[t.id] = b;
    catBar.append(b);
  }

  // ---------- صف الأدوات ----------
  const itemBtns = new Map();
  function renderRail() {
    rail.replaceChildren();
    itemBtns.clear();
    for (const it of catalog[activeTab]) {
      const b = h('button', { type: 'button', class: 'btn titem', 'data-testid': 'ti-' + it.id, 'data-item': it.id, title: it.label, 'aria-label': it.label, onclick: () => activate(it, b) }, icon(it.icon, 20));
      itemBtns.set(it, b);
      rail.append(b);
    }
    syncItems();
  }
  let lastItem = null;
  function syncItems() {
    for (const [it, b] of itemBtns) b.classList.toggle('on', (it === lastItem && !!it.iso && app.toolName === it.iso.tool) || !!it.on?.(app));
  }
  function selectTab(id) {
    if (!catalog[id] || CATS.find((c) => c.id === id)?.hidden) id = 'select';
    activeTab = id;
    for (const [k, b] of Object.entries(tabBtns)) b.classList.toggle('on', k === id);
    closeFloat();
    renderRail();
    setSetting('lastTab', id).catch(() => {});
  }
  app.selectMainTab = selectTab;
  app.on('tool', syncItems);
  app.on('select', syncItems);
  app.on('history', syncItems);

  /** تشغيل أداة من السجل بمعرّفها (القوائم والاختصارات) */
  app.runItem = (tabId, itemId) => {
    const it = catalog[tabId]?.find((i) => i.id === itemId);
    if (!it) return;
    if (activeTab !== tabId && !CATS.find((c) => c.id === tabId)?.hidden) selectTab(tabId);
    return activate(it, itemBtns.get(it));
  };

  // ---------- تشغيل أداة ----------
  async function activate(it, anchor) {
    const why = needOf(app, it);
    if (why) return toast(why);
    lastItem = it;
    if (it.direct) {
      await it.direct(app);
      return syncItems();
    }
    if (it.menu) {
      const r = anchor?.getBoundingClientRect?.() || { left: innerWidth / 2, top: innerHeight / 2, width: 0 };
      const cmds = await cmdsOf(it);
      popMenu(r.left + r.width / 2, r.top, cmds.map((c, i) => ({ icon: c.icon, label: c.label, run: () => c.run(app), testid: 'mc-' + i })), { testid: 'toolmenu' });
      return;
    }
    if (!it.iso) return;
    if (ui === 'mobile') return enterIso(it);
    // التابلت واللابتوب: الأداة نفسها مع لوحة أوامرها العائمة
    const { tool, mode } = it.iso;
    if (mode && app.tools[tool]) app.tools[tool].setMode ? app.tools[tool].setMode(mode) : (app.tools[tool].mode = mode);
    app.setTool(tool);
    app.emit('tool-options');
    if (it.start) {
      app.checkpoint(it.label);
      await it.start(app);
    }
    syncItems();
    floatCmdPanel(app, it, anchor);
  }

  // ---------- صفحة العزل (الجوال) ----------
  let fade = 30;
  const isoUndo = tbtn('undo', 'تراجع', () => app.undo(), 'iso-undo');
  const isoRedo = tbtn('redo', 'تقدّم', () => app.redo(), 'iso-redo');
  let isoLens;
  const isoHand = tbtn('hand', 'يد', () => isoToggleHand(), 'iso-hand');
  isoLens = tbtn('search', 'عدسة', () => lensPopover(app, isoLens), 'iso-zoom');
  // شكل «لقطة» وترتيبها (4 ديسمبر): البيت ثم ✕ و✓ يسارًا، وأدوات «لوحة» يمينًا، صف واحد بلا إطارات
  const isoSel = tbtn('pointer', 'تحديد', () => { if (app.iso) { app.setTool(app.toolName === app.iso.tool ? 'move' : app.iso.tool); isoHand.classList.remove('on'); } }, 'iso-select');
  const isoBar = h('header', { class: 'isotop', 'data-testid': 'isobar' },
    tbtn('home', 'البيت', async () => { if (app.iso) await isoCancel(); if (!app.iso) showHome(true); }, 'iso-home', 'homeb'),
    tbtn('x', 'تجاهل', () => isoCancel(), 'iso-cancel', 'isono'),
    tbtn('check', 'اعتماد', () => isoOk(), 'iso-ok', 'isook'),
    h('span', { class: 'spacer' }),
    isoSel, isoHand, isoLens, isoUndo, isoRedo,
    tbtn('play', 'معاينة', () => openPreview(app), 'iso-preview'));
  const isoDock = h('section', { class: 'isodock', 'data-testid': 'isobottom' });
  let dockApi = null;

  async function enterIso(it) {
    const need = it.iso.layer ?? 'image';
    const l = app.selected;
    if (need === 'image' && l?.type !== 'image') return toast('اختر صورة');
    if (need === 'text' && !l?.text) return toast('اختر نصًّا');
    if (need === 'style' && !(l && (l.type === 'image' || l.type === 'group'))) return toast('اختر صورة');
    closeMenu();
    app.acceptReview();
    const base = app.history.undoStack.length;
    const { tool, mode } = it.iso;
    app.iso = { item: it, tool, layerId: need === 'none' ? null : l?.id, alpha: fade / 100, base, prevTool: app.toolName };
    app.review = { base, label: it.label };
    if (mode && app.tools[tool]) app.tools[tool].setMode ? app.tools[tool].setMode(mode) : (app.tools[tool].mode = mode);
    document.body.classList.add('iso');
    app.setTool(tool);
    app.emit('tool-options');
    app.emit('props-refresh');
    app.emit('review');
    history.pushState({ iso: true }, '');
    // مساحة العمل ثابتة: لا يتغير حجمها ولا تكبيرها عند فتح الأداة
    if (it.start) await it.start(app);
    if (!app.iso || app.iso.item !== it) return;
    const ghost = app.iso.layerId ? [{ icon: 'layers', label: 'البقية', slider: { min: 0, max: 100, unit: '٪', hist: false, get: () => fade, set: (a, v) => { fade = v; if (a.iso) { a.iso.alpha = v / 100; a.requestRender(); } } } }] : [];
    dockApi = await cmdPanel(app, it, { extra: ghost });
    if (ghost.length) dockApi.el.querySelector('.cmdrow .btn')?.classList.add('ghostcmd');
    isoDock.replaceChildren(dockApi.el);
    app.requestRender();
  }
  function exitIso() {
    const prev = app.iso;
    app.iso = null;
    dockApi = null;
    isoDock.replaceChildren();
    document.body.classList.remove('iso');
    app.setTool('move');
    app.emit('review');
    app.emit('props-refresh');
    app.requestRender();
    if (history.state?.iso) {
      skipPop = true;
      history.back();
    }
    lastItem = prev ? null : lastItem;
    syncItems();
  }
  function isoOk() {
    if (!app.iso) return;
    app.tool?.commit?.();
    app.review = null;
    exitIso();
    app.changed();
  }
  async function isoCancel(fromBack) {
    if (!app.iso) return;
    const changed = app.history.undoStack.length > app.iso.base;
    if (changed && !(await confirmDialog('تجاهل التغييرات؟', { ok: 'تجاهل', cancel: 'متابعة', danger: true }))) {
      if (fromBack) history.pushState({ iso: true }, '');
      return;
    }
    const base = app.iso.base;
    const st = app.iso;
    app.iso = null; // حتى يعمل الإلغاء كاملًا
    app.review = { base, label: '' };
    app.cancelReview();
    app.iso = st;
    if (fromBack) {
      app.iso = null;
      dockApi = null;
      isoDock.replaceChildren();
      document.body.classList.remove('iso');
      app.setTool('move');
      app.emit('props-refresh');
      app.requestRender();
    } else exitIso();
  }
  function isoToggleHand() {
    if (!app.iso) return;
    const on = app.toolName !== 'hand';
    app.setTool(on ? 'hand' : app.iso.tool);
    isoHand.classList.toggle('on', on);
  }
  let skipPop = false;
  window.addEventListener('popstate', () => {
    if (skipPop) return (skipPop = false);
    if (app.iso) isoCancel(true);
    else if (document.body.classList.contains('sheet-open')) closeSheet();
    else if (document.body.classList.contains('multisel')) endMulti();
  });
  app.on('history', () => {
    isoUndo.disabled = !app.iso || app.history.undoStack.length <= app.iso.base;
    isoRedo.disabled = !app.history.canRedo();
    dockApi?.sync();
  });
  app.isoCmds = () => (app.iso ? cmdsNow(app.iso.item) : []);
  app.isoPick = (i) => dockApi?.pick(i + (app.iso?.layerId ? 1 : 0));
  app.isoOk = isoOk;
  app.isoCancel = isoCancel;

  // ---------- صف الطبقات (الجوال) ----------
  const strip = h('div', { class: 'layerstrip', 'data-testid': 'layerstrip' });
  const stripList = h('div', { class: 'ls-list', role: 'list' });
  strip.append(h('button', { type: 'button', class: 'btn ls-add', 'aria-label': 'إضافة', title: 'إضافة', 'data-testid': 'ls-add', onclick: (e) => addMenu(e.currentTarget) }, icon('plus', 20)), stripList);
  const thumbs = new Map();
  function thumb(l) {
    let src = null;
    if (l.type === 'image') src = app.renderer.processLayer(l).canvas;
    const key = l.id + ':' + (src ? rasterId(src) : l.type);
    if (thumbs.has(key)) return thumbs.get(key);
    const S = 40;
    const c = mk(S, S);
    const g = ctx2d(c);
    for (let y = 0; y < S; y += 5) for (let x = 0; x < S; x += 5) {
      g.fillStyle = ((x + y) / 5) % 2 ? '#3a3a3a' : '#2c2c2c';
      g.fillRect(x, y, 5, 5);
    }
    if (src) {
      const k = Math.min(S / src.width, S / src.height);
      g.drawImage(src, (S - src.width * k) / 2, (S - src.height * k) / 2, src.width * k, src.height * k);
    }
    if (thumbs.size > 300) thumbs.clear();
    thumbs.set(key, c);
    return c;
  }
  const multi = new Set();
  app.multi = multi;
  function renderStrip() {
    if (ui !== 'mobile') return;
    const rows = flattenForUi(app.doc.layers).filter((r) => !r.hidden);
    stripList.replaceChildren();
    for (const { layer: l } of [...rows]) {
      let face;
      if (l.type === 'image') {
        const c = thumb(l);
        face = mk(c.width, c.height);
        ctx2d(face).drawImage(c, 0, 0);
        face.className = 'ls-thumb';
      } else face = h('div', { class: 'ls-thumb ls-icon' }, icon(l.type === 'group' ? 'open' : l.type === 'shadow' ? 'moon' : 'sliders', 18));
      const on = multi.size ? multi.has(l.id) : l.id === app.doc.selectedId;
      const card = h('div', { class: 'ls-card' + (on ? ' sel' : '') + (l.visible ? '' : ' off'), role: 'listitem', 'data-testid': 'ls-card', 'data-id': l.id, title: l.name },
        face,
        l.locked ? h('span', { class: 'ls-badge' }, icon('lock', 10)) : null,
        app.layerStyle?.hasStyle(l) ? h('span', { class: 'ls-fx', 'data-testid': 'ls-fx' }, 'fx') : null);
      bindCard(card, l);
      stripList.append(card);
    }
    stripList.querySelector('.sel')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }
  /** لمسة تختار، ولمسة على المختارة تفتح قائمتها، وضغط مطوّل = تحديد متعدد، وضغط مطوّل ثم سحب = ترتيب */
  function bindCard(card, l) {
    let st = null;
    card.addEventListener('pointerdown', (e) => {
      st = { x: e.clientX, y: e.clientY, on: false, moved: false, id: e.pointerId, sl: stripList.scrollLeft };
      st.t = setTimeout(() => {
        if (!st || st.moved) return;
        st.on = true;
        card.classList.add('dragging');
        try { card.setPointerCapture(e.pointerId); } catch {}
        navigator.vibrate?.(15);
      }, 420);
    });
    card.addEventListener('pointermove', (e) => {
      if (!st) return;
      const dx = e.clientX - st.x;
      if (!st.on) {
        if (Math.abs(dx) > 8 || Math.abs(e.clientY - st.y) > 8) {
          st.moved = true;
          clearTimeout(st.t);
        }
        return;
      }
      if (Math.abs(dx) > 8) st.dragged = true;
      card.style.transform = `translateX(${dx}px)`;
    });
    const end = (e) => {
      if (!st) return;
      clearTimeout(st.t);
      const s = st;
      st = null;
      card.style.transform = '';
      card.classList.remove('dragging');
      if (s.on && !s.dragged) return startMulti(l);
      if (s.on && s.dragged) {
        const target = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest?.('.ls-card')).find((c) => c && c.dataset.id !== l.id);
        if (target) reorderTo(l.id, target.dataset.id);
        return;
      }
      if (s.moved) return;
      if (multi.size) {
        if (multi.has(l.id)) multi.delete(l.id);
        else multi.add(l.id);
        if (!multi.size) return endMulti();
        app.emit('multi');
        return renderStrip();
      }
      if (l.id === app.doc.selectedId) layerMenu(l, card);
      else app.select(l.id);
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', () => {
      if (st) clearTimeout(st.t);
      st = null;
      card.style.transform = '';
      card.classList.remove('dragging');
    });
  }
  function reorderTo(id, targetId) {
    const a = findLayer(app.doc, id);
    const b = findLayer(app.doc, targetId);
    if (!a || !b || a.list !== b.list) return;
    app.edit('ترتيب الطبقة', () => {
      const [m] = a.list.splice(a.index, 1);
      const j = a.list.indexOf(b.layer);
      a.list.splice(a.index <= b.index ? j + 1 : j, 0, m);
    });
  }
  function anchorPt(el) {
    const r = el.getBoundingClientRect();
    return [r.left + r.width / 2, r.top];
  }
  function addMenu(anchor) {
    const [x, y] = anchorPt(anchor);
    // تعديلات 4 ديسمبر العامة: ملف، استوديو، مكتبتي — أيقونات فقط؛ ومعها النص والملصق بعد إزالة تبويب «صور»
    popMenu(x, y, [
      { icon: 'open', label: 'ملف', testid: 'add-file', run: () => addFromFile(app) },
      { icon: 'images', label: 'استوديو', testid: 'add-studio', run: () => addFromStudio(app) },
      { icon: 'library', label: 'مكتبتي', testid: 'add-lib', run: () => app.showPanel('library') },
      { icon: 'type', label: 'نص', testid: 'add-text', run: () => app.newText?.() },
      { icon: 'sticker', label: 'ملصق', testid: 'add-sticker', run: () => app.runItem('images', 'sticker') }
    ], { testid: 'add-menu', icons: true });
  }
  function layerMenu(l, anchor) {
    const [x, y] = anchorPt(anchor);
    popMenu(x, y, [
      { icon: 'trash', label: 'حذف', testid: 'lm-del', run: () => deleteLayer(app) },
      { icon: 'copyPlus', label: 'تكرار', testid: 'lm-dup', run: () => duplicateLayer(app) },
      l.type === 'image' && !l.text ? { icon: 'replace', label: 'استبدال', testid: 'lm-replace', run: () => app.runItem('images', 'replace') } : null,
      { icon: l.visible ? 'eyeOff' : 'eye', label: l.visible ? 'إخفاء' : 'إظهار', testid: 'lm-eye', run: () => app.edit(l.visible ? 'إخفاء' : 'إظهار', () => (l.visible = !l.visible)) },
      { icon: l.locked ? 'unlock' : 'lock', label: l.locked ? 'فتح' : 'قفل', testid: 'lm-lock', run: () => app.edit(l.locked ? 'فك القفل' : 'قفل', () => (l.locked = !l.locked)) },
      { icon: 'merge', label: 'دمج', testid: 'lm-merge', run: () => mergeDown(app) },
      { icon: l.type === 'group' ? 'ungroup' : 'group', label: l.type === 'group' ? 'فك' : 'تجميع', testid: 'lm-group', run: () => (l.type === 'group' ? ungroup(app) : groupLayer(app)) },
      { icon: 'layers2', label: 'تسطيح', testid: 'lm-flat', run: () => rasterizeLayer(app) },
      { icon: 'layers3', label: 'مزج', testid: 'lm-fx', run: () => app.openBlending?.(l) },
      { icon: 'textCursor', label: 'تسمية', testid: 'lm-name', run: async () => { const n = await promptDialog('الاسم', l.name); if (n) app.edit('إعادة تسمية', () => (l.name = n)); } }
    ], { testid: 'layer-menu' });
  }
  app.on('layers', () => queueStrip());
  app.on('select', () => queueStrip());
  app.on('rendered', () => queueStrip());
  let stripQ = false;
  function queueStrip() {
    if (stripQ) return;
    stripQ = true;
    requestAnimationFrame(() => {
      stripQ = false;
      renderStrip();
    });
  }

  // ---------- التحديد المتعدد (§9) ----------
  const multiBar = h('div', { class: 'multibar', 'data-testid': 'multibar' });
  function startMulti(l) {
    if (!multi.size && app.doc.selectedId && app.doc.selectedId !== l.id) multi.add(app.doc.selectedId);
    multi.add(l.id);
    document.body.classList.add('multisel');
    renderMultiBar();
    renderStrip();
    app.emit('multi');
  }
  function endMulti() {
    multi.clear();
    document.body.classList.remove('multisel');
    renderStrip();
    app.emit('multi');
  }
  app.startMulti = (ids) => {
    for (const id of ids) multi.add(id);
    if (!multi.size) return;
    document.body.classList.add('multisel');
    renderMultiBar();
    renderStrip();
  };
  app.endMulti = endMulti;
  /** الطبقات المحددة بترتيبها في القائمة (من الأسفل للأعلى)، من قائمة واحدة */
  function picked() {
    const fs = [...multi].map((id) => findLayer(app.doc, id)).filter(Boolean);
    if (!fs.length) return null;
    const list = fs[0].list;
    const same = fs.filter((f) => f.list === list).sort((a, b) => a.index - b.index);
    return { list, items: same };
  }
  function mergeMulti() {
    const p = picked();
    if (!p || p.items.length < 2) return toast('اختر طبقتين');
    const layers = p.items.map((f) => f.layer);
    const c = mk(app.doc.width, app.doc.height);
    app.renderer.renderDoc({ ...app.doc, layers, background: null }, { scale: 1, background: false, target: c });
    const merged = layerFromDocCanvas(app, c, layers.at(-1).name);
    app.edit('دمج', () => {
      const at = p.list.indexOf(layers.at(-1));
      p.list.splice(at, 1, merged);
      for (const l of layers.slice(0, -1)) p.list.splice(p.list.indexOf(l), 1);
      app.doc.selectedId = merged.id;
    });
    endMulti();
    app.emit('select');
  }
  function groupMulti() {
    const p = picked();
    if (!p || p.items.length < 2) return toast('اختر طبقتين');
    const layers = p.items.map((f) => f.layer);
    const g = createGroup();
    app.edit('تجميع', () => {
      const at = p.list.indexOf(layers.at(-1));
      p.list.splice(at, 1, g);
      for (const l of layers.slice(0, -1)) p.list.splice(p.list.indexOf(l), 1);
      g.children.push(...layers);
      app.doc.selectedId = g.id;
    });
    endMulti();
    app.emit('select');
  }
  /** محاذاة الطبقات المحددة مع بعضها (حدودها المجتمعة) */
  function alignMulti(how) {
    const ls = [...multi].map((id) => findLayer(app.doc, id)?.layer).filter((l) => l?.type === 'image');
    if (ls.length < 2) return toast('اختر صورتين');
    const bs = ls.map(layerBounds);
    const U = { x0: Math.min(...bs.map((b) => b.x)), y0: Math.min(...bs.map((b) => b.y)), x1: Math.max(...bs.map((b) => b.x + b.w)), y1: Math.max(...bs.map((b) => b.y + b.h)) };
    app.edit('محاذاة', () => ls.forEach((l, i) => {
      const b = bs[i];
      if (how === 'r') l.x += U.x1 - (b.x + b.w);
      if (how === 'l') l.x += U.x0 - b.x;
      if (how === 'ch') l.x += (U.x0 + U.x1) / 2 - (b.x + b.w / 2);
      if (how === 't') l.y += U.y0 - b.y;
      if (how === 'b') l.y += U.y1 - (b.y + b.h);
      if (how === 'cv') l.y += (U.y0 + U.y1) / 2 - (b.y + b.h / 2);
    }));
  }
  function deleteMulti() {
    const ids = [...multi];
    app.edit('حذف الطبقة', () => {
      for (const id of ids) {
        const f = findLayer(app.doc, id);
        if (f) f.list.splice(f.index, 1);
      }
      app.doc.selectedId = app.doc.layers.at(-1)?.id || null;
    });
    endMulti();
    app.emit('select');
  }
  function renderMultiBar() {
    const B = (ic, label, run, testid) => cmdBtn({ icon: ic, label }, run, testid);
    multiBar.replaceChildren(
      B('check', 'تم', () => endMulti(), 'multi-done'),
      B('merge', 'دمج', () => mergeMulti(), 'multi-merge'),
      B('group', 'تجميع', () => groupMulti(), 'multi-group'),
      B('alR', 'يمين', () => alignMulti('r'), 'multi-al-r'),
      B('alCH', 'وسط', () => alignMulti('ch'), 'multi-al-ch'),
      B('alL', 'يسار', () => alignMulti('l'), 'multi-al-l'),
      B('alT', 'فوق', () => alignMulti('t'), 'multi-al-t'),
      B('alCV', 'منتصف', () => alignMulti('cv'), 'multi-al-cv'),
      B('alB', 'تحت', () => alignMulti('b'), 'multi-al-b'),
      B('trash', 'حذف', () => deleteMulti(), 'multi-del'));
  }

  // ---------- القائمة السياقية (§8): ضغط مطوّل على الشاشة ----------
  app.on('longpress', (p) => {
    if (ui === 'laptop' && p.pointerType !== 'touch' && !p.rclick) return;
    if (app.iso) {
      const cmds = app.isoCmds();
      if (!cmds.length) return;
      return popMenu(p.clientX, p.clientY, cmds.map((c, i) => ({ icon: c.icon, label: c.label, testid: 'ctx-cmd-' + i, run: () => app.isoPick(i) })));
    }
    const hit = app.tools.move?.hitTest?.(p.x, p.y);
    if (hit && hit.id !== app.doc.selectedId) app.select(hit.id);
    const has = !!app.selected;
    const A = (id, testid) => { const a = app.actions.get(id); return { icon: a.icon, label: a.label, key: app.commands?.().get(id)?.cur ?? a.key, testid, run: a.run }; };
    popMenu(p.clientX, p.clientY, [
      { icon: 'marquee', label: 'الكل', testid: 'ctx-all', run: () => app.startMulti(flattenForUi(app.doc.layers).map((r) => r.layer.id)) },
      A('edit.copy', 'ctx-copy'),
      { ...A('edit.paste', 'ctx-paste'), disabled: !hasClip() },
      { ...A('edit.del', 'ctx-del'), disabled: !has },
      has ? '-' : null,
      has ? A('edit.dup', 'ctx-dup') : null,
      has && app.selected.type === 'image' ? { icon: 'layers3', label: 'مزج', testid: 'ctx-fx', run: () => app.openBlending?.(app.selected) } : null,
      has && app.selected.type === 'image' ? { icon: 'library', label: 'عناصر', testid: 'ctx-lib', run: async () => (await import('../features/library.js')).saveDialog(app, app.selected) } : null
    ], { laptop: ui === 'laptop' });
  });

  // ---------- الورقة السفلية (الجوال): الطبقات والخصائص والعناصر ----------
  const sheetClose = h('button', { type: 'button', class: 'btn sheet-close', 'aria-label': 'إغلاق', title: 'إغلاق', 'data-testid': 'sheet-close', onclick: () => closeSheet() }, icon('down', 20));
  side.prepend(sheetClose);
  function openSheet(id) {
    showSideTab(id);
    if (ui === 'mobile') {
      document.body.classList.add('sheet-open');
      history.pushState({ sheet: true }, '');
    }
  }
  function closeSheet() {
    document.body.classList.remove('sheet-open');
  }
  app.showPanel = (id) => (ui === 'mobile' ? openSheet(id) : ui === 'laptop' && app.showDock ? app.showDock(id) : showSideTab(id));
  app.closeSheet = closeSheet;

  // ---------- ترتيب العناصر حسب الواجهة ----------
  const shellEl = top.parentElement;
  const mainEl = rail.parentElement;
  const topMid = h('div', { class: 'top-mid' });
  top.insertBefore(topMid, tbActions.nextSibling);
  const toolArea = h('div', { class: 'bottombar', 'data-testid': 'bottombar' });
  function applyUi(mode) {
    if (mode === ui) return;
    ui = mode;
    document.body.dataset.ui = mode;
    app.ui = mode;
    if (app.iso && mode !== 'mobile') isoOk();
    closeSheet();
    closeFloat();
    if (mode === 'mobile') {
      // من الأعلى: الشريط العلوي، العمل، الأدوات، الطبقات، التبويبات
      toolArea.replaceChildren(rail, multiBar, strip, catBar);
      shellEl.append(isoBar, top, mainEl, isoDock, toolArea);
      shellEl.prepend(isoBar);
    } else {
      topMid.append(catBar);
      shellEl.append(isoDock, toolArea);
      shellEl.prepend(isoBar);
      mainEl.prepend(rail);
      stage.prepend(optBar);
    }
    renderStrip();
    app.emit('ui', mode);
    requestAnimationFrame(() => app.viewport?.fit());
  }
  const relayout = () => applyUi(detectUi(uiPref));
  window.addEventListener('resize', relayout);
  app.setUiPref = async (p) => {
    uiPref = p;
    await setSetting('uiPref', p);
    relayout();
  };
  app.getUiPref = () => uiPref;

  // ---------- البيت (§5): الشاشة الأولى نفسها ----------
  const home = h('div', { class: 'home', 'data-testid': 'home', hidden: true });
  async function showHome(fromApp = true) {
    if (app.iso) return;
    if (app.dirty) await app.saveNow();
    const projects = await listProjects();
    const go = (fn) => async () => { hideHome(true); await fn(); };
    const row = (ic, label, testid, fn) => h('button', { type: 'button', class: 'strow', 'data-testid': testid, title: label, onclick: fn }, icon(ic, 20), h('span', {}, label));
    // المشاريع السابقة (4 ديسمبر): المثبّتة أولًا، ولكل مشروع: تثبيت، فتح، حذف من القائمة — أيقونات فقط
    const pins = (await getSetting('pinnedProjects', [])) || [];
    const sorted = [...projects].sort((x, y) => (pins.includes(y.id) ? 1 : 0) - (pins.includes(x.id) ? 1 : 0));
    const openP = async (p) => {
      const doc = p.id === app.doc.id ? null : await loadProject(p.id);
      if (doc) app.setDoc(doc);
      hideHome(true);
    };
    const act = (ic, label, testid, fn, on) => h('button', { type: 'button', class: 'btn hp-act' + (on ? ' on' : ''), title: label, 'aria-label': label, 'data-testid': testid, onclick: (e) => { e.stopPropagation(); fn(); } }, icon(ic, 16));
    const cards = h('div', { class: 'home-grid', 'data-testid': 'home-projects' });
    for (const p of sorted.slice(0, 60)) {
      const img = h('img', { alt: '' });
      if (p.thumb) img.src = URL.createObjectURL(p.thumb);
      const pinned = pins.includes(p.id);
      cards.append(h('div', { class: 'home-proj' + (p.id === app.doc.id ? ' on' : '') + (pinned ? ' pinned' : ''), 'data-testid': 'home-proj', 'data-id': p.id, title: p.name },
        h('button', { type: 'button', class: 'hp-thumb', 'aria-label': p.name, onclick: () => openP(p) }, img),
        h('span', { class: 'hp-name' }, p.name),
        h('div', { class: 'hp-acts' },
          act('pin', 'تثبيت', 'hp-pin', async () => { await setSetting('pinnedProjects', pinned ? pins.filter((x) => x !== p.id) : [p.id, ...pins]); showHome(fromApp); }, pinned),
          act('open', 'فتح', 'hp-open', () => openP(p)),
          act('trash', 'حذف', 'hp-del', async () => {
            if (p.id === app.doc.id) return toast('مفتوح الآن');
            if (!(await confirmDialog(`حذف «${p.name}»؟`, { ok: 'حذف', cancel: 'إلغاء', danger: true }))) return;
            await deleteProject(p.id);
            await setSetting('pinnedProjects', pins.filter((x) => x !== p.id));
            showHome(fromApp);
          }))));
    }
    const open = app.doc && (fromApp === true || !app.doc.untouched);
    home.replaceChildren(
      h('div', { class: 'home-head' }, h('div', { class: 'home-brand', 'data-testid': 'home-brand' }, h('img', { src: './icons/icon-192.png', alt: '', width: 32, height: 32 }), h('h1', {}, 'لوحة')), h('span', { class: 'spacer' }), open ? h('button', { type: 'button', class: 'btn', title: 'رجوع', 'aria-label': 'رجوع', 'data-testid': 'home-close', onclick: () => hideHome(true) }, icon('x', 20)) : null),
      h('nav', { class: 'strows' },
        row('newFile', 'جديد', 'home-new', go(async () => { if (await newDocDialog(app)) await app.actions.get('home.add').run(); })),
        row('open', 'فتح', 'home-open', go(() => projectsDialog(app))),
        row('save', 'حفظ', 'home-save', async () => { await app.saveNow(); toast('حُفظ'); }),
        row('saveAll', 'حفظ باسم', 'home-saveas', go(() => app.saveAs?.())),
        row('package', 'موادي', 'home-assets', go(() => app.actions.get('home.assets').run())),
        row('settings', 'إعدادات', 'home-settings', () => settingsDialog(app)),
        row('logOut', 'إنهاء', 'home-exit', async () => { await app.saveNow(); toast('حُفظ'); setTimeout(() => window.close(), 300); })),
      cards);
    home.hidden = false;
    document.body.classList.add('at-home');
  }
  function hideHome(fs) {
    home.hidden = true;
    document.body.classList.remove('at-home');
    if (fs && ui === 'mobile' && document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
    requestAnimationFrame(() => app.viewport.fit());
  }
  shellEl.append(home);
  app.on('home', () => showHome(false));
  app.showHome = showHome;
  app.hideHome = hideHome;

  // ---------- التلميح: اسم الأداة بكلمة واحدة عند الضغط المطوّل ----------
  installTooltips();

  return {
    async init({ withHome }) {
      uiPref = (await getSetting('uiPref', 'auto')) || 'auto';
      relayout();
      selectTab((await getSetting('lastTab', 'select')) || 'select');
      syncTop();
      if (withHome) await showHome(false);
    },
    selectTab,
    mainTabs: catBar
  };
}

// ---------- العدسة ----------
function lensPopover(app, anchor) {
  document.querySelector('.lenspop')?.remove();
  const vp = app.viewport;
  const toZ = (v) => Math.pow(2, v / 50);
  const fromZ = (z) => Math.round(Math.log2(z) * 50);
  const lbl = h('b', { 'data-testid': 'lens-val' }, `${Math.round(vp.zoom * 100)}%`);
  const rng = h('input', { type: 'range', min: -250, max: 250, value: fromZ(vp.zoom), 'aria-label': 'التكبير', 'data-testid': 'lens-range' });
  const upd = () => { lbl.textContent = `${Math.round(vp.zoom * 100)}%`; rng.value = fromZ(vp.zoom); };
  rng.addEventListener('input', () => { vp.setZoom(toZ(+rng.value)); lbl.textContent = `${Math.round(vp.zoom * 100)}%`; });
  const b = (ic, label, fn, testid) => h('button', { type: 'button', class: 'btn', title: label, 'aria-label': label, 'data-testid': testid, onclick: () => { fn(); upd(); } }, icon(ic, 20));
  const pop = h('div', { class: 'lenspop', 'data-testid': 'lenspop' },
    b('zoomOut', 'تصغير', () => vp.setZoom(vp.zoom / 1.25), 'lens-out'), rng, b('zoomIn', 'تكبير', () => vp.setZoom(vp.zoom * 1.25), 'lens-in'), lbl,
    b('fit', 'ملاءمة', () => vp.fit(), 'lens-fit'), b('scan', '100%', () => vp.setZoom(1), 'lens-100'));
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.top = `${r.bottom + 6}px`;
  setTimeout(() => document.addEventListener('pointerdown', function off(e) {
    if (!pop.contains(e.target) && !anchor.contains(e.target)) {
      pop.remove();
      document.removeEventListener('pointerdown', off, true);
    }
  }, true), 0);
}

// ---------- المعاينة ▶: التصميم وحده كما سيُحفظ ----------
function openPreview(app) {
  document.querySelector('.previewscreen')?.remove();
  const c = app.renderer.renderDoc(app.doc, { scale: Math.min(1, 2000 / Math.max(app.doc.width, app.doc.height)), background: true });
  c.className = 'pv-img';
  const el = h('div', { class: 'previewscreen', role: 'dialog', 'aria-label': 'معاينة', 'data-testid': 'preview', onclick: () => el.remove() }, c);
  document.body.append(el);
}

// ---------- التلميح ----------
let tipsOn = false;
function installTooltips() {
  if (tipsOn) return;
  tipsOn = true;
  let timer = null;
  let tip = null;
  const hide = () => {
    clearTimeout(timer);
    tip?.remove();
    tip = null;
  };
  document.addEventListener('pointerdown', (e) => {
    hide();
    if (e.pointerType === 'mouse') return;
    const b = e.target.closest?.('.btn[title]');
    if (!b || b.closest('.ctxmenu,.modal')) return;
    timer = setTimeout(() => {
      tip = h('div', { class: 'tipbubble', 'data-testid': 'tip' }, oneWord(b, b.getAttribute('title')));
      document.body.append(tip);
      const r = b.getBoundingClientRect();
      const t = tip.getBoundingClientRect();
      tip.style.left = `${Math.max(8, Math.min(innerWidth - t.width - 8, r.left + r.width / 2 - t.width / 2))}px`;
      tip.style.top = `${r.top > t.height + 16 ? r.top - t.height - 8 : r.bottom + 8}px`;
      b._longTip = true;
      setTimeout(hide, 1800);
    }, 450);
  }, true);
  document.addEventListener('pointerup', () => clearTimeout(timer), true);
  document.addEventListener('pointercancel', hide, true);
  // بعد التلميح لا تُنفَّذ الأداة
  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('.btn');
    if (b?._longTip) {
      b._longTip = false;
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}

// ---------- الإعدادات ----------
export async function settingsDialog(app) {
  const theme = (await getSetting('theme', 'dark')) || 'dark';
  const body = h('div', { class: 'form' },
    selectBox([['auto', 'تلقائي'], ['mobile', 'جوال'], ['tablet', 'تابلت'], ['laptop', 'لابتوب']], app.getUiPref(), (v) => app.setUiPref(v), { label: 'الواجهة', testid: 'set-ui' }),
    selectBox([['dark', 'داكنة'], ['light', 'فاتحة']], theme, async (v) => { await setSetting('theme', v); applyTheme(v); }, { label: 'السمة', testid: 'set-theme' }),
    toggle('الإيماءات', app.gestures !== false, (v) => app.setGestures?.(v), 'set-gestures'),
    toggle('ضغط القلم', app.pressureOn !== false, (v) => app.setPressure?.(v), 'set-pressure'),
    toggle('القلم فقط', !!app.penOnly, (v) => app.setPenOnly?.(v), 'set-penonly'),
    h('div', { class: 'row-btns' },
      app.openGuide ? h('button', { type: 'button', class: 'btn small', 'data-testid': 'set-guide', onclick: () => app.openGuide() }, icon('guide', 18), ' الدليل') : null,
      app.openShortcuts ? h('button', { type: 'button', class: 'btn small', 'data-testid': 'set-keys', onclick: () => app.openShortcuts() }, icon('keyboard', 18), ' الاختصارات') : null),
    h('p', { class: 'ver' }, 'لوحة ' + __APP_VERSION__));
  await modal('الإعدادات', body, [{ label: 'تم', value: null, primary: true, testid: 'set-done' }]);
}

export function applyTheme(t) {
  document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark';
}

export { pickFiles, importFiles, slider, PropsPanel };
