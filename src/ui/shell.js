// هيكل الواجهة في الإصدار 2: برنامج واحد بثلاث واجهات تتبدل حسب الجهاز (المبادئ، القسم 1).
// الجوال: تبويبات أسفل، فوقها شريط الطبقات، فوقه أدوات التبويب، وصفحة عزل بـ ✓ و✕.
// التابلت واللابتوب: التبويبات أعلى، وأدوات التبويب في عمود جانبي، والطبقات والخصائص في الجانب الآخر.
import { h, iconBtn, toast, modal, confirmDialog, selectBox, slider, toggle } from './dom.js';
import { icon } from './icons.js';
import { buildTabs } from './tabs.js';
import { PropsPanel } from './props.js';
import { getSetting, setSetting, listProjects, loadProject } from '../core/store.js';
import { flattenForUi } from '../core/doc.js';
import { duplicateLayer, deleteLayer, moveLayer, mergeDown, groupLayer, ungroup, rasterizeLayer } from '../core/ops.js';
import { importDialog, newDocDialog, projectsDialog, importFiles } from './io.js';
import { pickFiles } from './dom.js';
import { rasterId } from '../core/util.js';
import { mk, ctx2d } from '../core/canvas.js';

// الأداة الرئيسية لكل أداة رسم: تحمل معرّف الاختبار tool-<الأداة>
const PRIMARY = { move: 'move', hand: 'hand', brush: 'cut', spot: 'retouch', persp: 'warp', light: 'harmony', adjmask: 'adjmask', gen: 'generate', addtext: 'text', crop: 'crop' };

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

export function buildShell(app, parts) {
  const { top, rail, stage, side, optBar, sidePanes, showSideTab, menuBtn, undoB, redoB } = parts;
  const tabs = buildTabs(app);
  app.tabs = tabs;
  let activeTab = 'edit';
  let uiPref = 'auto';

  // ---------- التبويبات الرئيسية ----------
  const mainTabs = h('nav', { class: 'maintabs', role: 'tablist', 'data-testid': 'maintabs' });
  const tabBtns = {};
  for (const t of tabs) {
    const b = h('button', { type: 'button', class: 'mtab', role: 'tab', 'data-testid': 'mtab-' + t.id, title: t.label, onclick: () => selectTab(t.id) }, icon(t.icon, 20), h('span', { class: 'lbl' }, t.label));
    tabBtns[t.id] = b;
    mainTabs.append(b);
  }

  // ---------- أدوات التبويب ----------
  const itemBtns = new Map();
  function itemButton(it) {
    const tool = PRIMARY[it.id] && it.id !== 'move' && it.id !== 'hand' ? PRIMARY[it.id] : PRIMARY[it.id];
    const b = h('button', {
      type: 'button', class: 'ibtn titem', 'data-testid': tool ? 'tool-' + tool : 'ti-' + it.id,
      title: it.label + (it.tip ? ': ' + it.tip : '') + (it.key ? ` (${it.key})` : ''), 'aria-label': it.label
    }, icon(it.icon, 20), h('span', { class: 'lbl' }, it.label));
    // ضغط مطوّل: تلميح بسطر واحد (الجوال والتابلت)
    let timer = null;
    let long = false;
    b.addEventListener('pointerdown', (e) => {
      long = false;
      if (e.pointerType === 'mouse') return;
      timer = setTimeout(() => {
        long = true;
        toast(it.label + (it.tip ? ': ' + it.tip : ''), { ms: 2500 });
      }, 550);
    });
    const clear = () => clearTimeout(timer);
    b.addEventListener('pointerup', clear);
    b.addEventListener('pointerleave', clear);
    b.addEventListener('pointercancel', clear);
    b.addEventListener('click', (e) => {
      if (long) {
        e.preventDefault();
        long = false;
        return;
      }
      activate(it);
    });
    itemBtns.set(it, b);
    return b;
  }
  function renderRail() {
    rail.replaceChildren();
    const t = tabs.find((x) => x.id === activeTab);
    if (t.id === 'fx' && !t.items.length) rail.append(h('span', { class: 'hint rail-empty' }, 'مؤثرات الطبقة قادمة في المرحلة الرابعة'));
    for (const it of t.items) rail.append(itemButton(it));
    syncItems();
  }
  function syncItems() {
    for (const [it, b] of itemBtns) {
      const iso = it.iso;
      // الأداة المضغوطة آخرًا فقط (عدة عناصر قد تشترك في أداة واحدة)
      const on = iso ? it === lastItem && app.toolName === iso.tool : PRIMARY[it.id] && app.toolName === PRIMARY[it.id] && (!lastItem?.iso || lastItem.iso.tool !== app.toolName);
      b.classList.toggle('on', !!on);
    }
  }
  function selectTab(id) {
    activeTab = id;
    for (const [k, b] of Object.entries(tabBtns)) b.classList.toggle('on', k === id);
    itemBtns.clear();
    renderRail();
    setSetting('lastTab', id).catch(() => {});
    if (id === 'home' && ui === 'mobile') return;
  }
  app.selectMainTab = selectTab;
  /** تشغيل أداة أو أمر من سجل التبويبات بمعرّفه (للقوائم والاختصارات) */
  app.runItem = (tabId, itemId) => {
    const it = tabs.find((t) => t.id === tabId)?.items.find((i) => i.id === itemId);
    if (!it) return;
    if (activeTab !== tabId) selectTab(tabId);
    return activate(it);
  };
  app.on('tool', syncItems);
  app.on('tool-options', syncItems);

  // ---------- تشغيل أداة ----------
  let lastItem = null;
  async function activate(it) {
    lastItem = it;
    syncItems();
    if (it.iso && ui === 'mobile') return enterIso(it);
    if (it.iso) {
      const { tool, mode, sections } = it.iso;
      if (mode && app.tools[tool]) app.tools[tool].setMode ? app.tools[tool].setMode(mode) : (app.tools[tool].mode = mode);
      app.setTool(tool);
      app.emit('tool-options');
      if (it.run) await it.run(app);
      if (it.iso.after) await it.iso.after();
      if (sections?.length && sections[0] !== 'basic') showSideTab('props');
      return;
    }
    await it.run?.(app);
  }

  // ---------- صفحة العزل (الجوال) ----------
  const fadeVal = { v: 30 };
  const isoTitle = h('span', { class: 'iso-title', 'data-testid': 'iso-title' });
  const isoUndo = iconBtn('undo', 'تراجع', () => app.undo(), { testid: 'iso-undo', showLabel: false });
  const isoRedo = iconBtn('redo', 'تقدّم', () => app.redo(), { testid: 'iso-redo', showLabel: false });
  const isoBar = h('header', { class: 'isobar', 'data-testid': 'isobar' },
    h('button', { type: 'button', class: 'iso-x', 'aria-label': 'تجاهل', title: 'تجاهل والعودة', 'data-testid': 'iso-cancel', onclick: () => isoCancel() }, icon('x', 22)),
    isoUndo, isoRedo,
    iconBtn('zoomIn', 'عدسة: ملاءمة/تكبير', () => (app.viewport.zoom < app.viewport.fitZoom() * 1.5 ? app.viewport.setZoom(app.viewport.zoom * 2) : app.viewport.fit()), { testid: 'iso-zoom', showLabel: false }),
    iconBtn('hand', 'تحريك الشاشة', () => isoToggleHand(), { testid: 'iso-hand', showLabel: false, cls: 'iso-hand' }),
    iconBtn('move', 'تحديد ونقل', () => isoToggleMove(), { testid: 'iso-move', showLabel: false, cls: 'iso-move' }),
    isoTitle,
    h('button', { type: 'button', class: 'iso-ok', 'aria-label': 'اعتماد', title: 'اعتماد', 'data-testid': 'iso-ok', onclick: () => isoOk() }, icon('check', 22)));
  const isoProps = h('div', { class: 'iso-props' });
  let isoPanel = null;
  const isoFade = slider({ label: 'شفافية بقية اللوحة', min: 0, max: 100, value: fadeVal.v, unit: '٪', testid: 'iso-fade', onInput: (v) => { fadeVal.v = v; if (app.iso) { app.iso.alpha = v / 100; app.requestRender(); } } });
  const isoBottom = h('section', { class: 'isobottom', 'data-testid': 'isobottom' }, optBar, isoProps, isoFade);
  // لوحة الخصائص المصغرة في العزل: أقسام الأداة فقط
  isoPanel = new PropsPanel(app, isoProps, { filter: () => app.iso?.sections || [], testid: 'iso-props', active: () => !!app.iso });

  function enterIso(it) {
    const iso = it.iso;
    const needs = iso.layer ?? 'image';
    const l = app.selected;
    if (needs === 'image' && (!l || l.type !== 'image')) return toast('اختر طبقة صورة أولًا من شريط الطبقات', { kind: 'warn' });
    if (needs === 'text' && (!l || !l.text)) return toast('اختر طبقة نص أولًا', { kind: 'warn' });
    if (needs === 'adjust' && (!l || l.type !== 'adjust')) return toast('اختر طبقة ضبط أولًا (أضفها من تبويب «ضبط»)', { kind: 'warn' });
    app.acceptReview();
    const base = app.history.undoStack.length;
    app.iso = { item: it, tool: iso.tool, sections: iso.sections || [], layerId: needs === 'none' || needs === 'adjust' ? null : l?.id, alpha: fadeVal.v / 100, base, prevTool: app.toolName };
    app.review = { base, label: it.label };
    if (iso.mode && app.tools[iso.tool]) app.tools[iso.tool].setMode ? app.tools[iso.tool].setMode(iso.mode) : (app.tools[iso.tool].mode = iso.mode);
    document.body.classList.add('iso');
    isoTitle.textContent = it.label;
    app.setTool(iso.tool);
    app.emit('tool-options');
    app.emit('props-refresh');
    app.emit('review');
    isoFade.style.display = app.iso.layerId ? '' : 'none';
    history.pushState({ iso: true }, '');
    requestAnimationFrame(() => app.viewport.fit());
    app.requestRender();
    (async () => {
      if (it.run) await it.run(app);
      if (iso.after) await iso.after();
    })();
  }
  async function exitIso() {
    const prev = app.iso;
    app.iso = null;
    document.body.classList.remove('iso');
    app.setTool(prev?.prevTool && prev.prevTool !== prev.tool ? prev.prevTool : 'move');
    app.emit('review');
    app.emit('props-refresh');
    app.requestRender();
    requestAnimationFrame(() => app.viewport.fit());
    if (history.state?.iso) history.back();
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
    if (changed && !(await confirmDialog('تجاهل كل التغييرات والعودة؟', { ok: 'تجاهل', danger: true }))) {
      if (fromBack) history.pushState({ iso: true }, '');
      return;
    }
    const base = app.iso.base;
    app.review = { base, label: '' };
    const isoState = app.iso;
    app.iso = null; // حتى يعمل الإلغاء كاملًا
    app.cancelReview();
    app.iso = isoState;
    if (fromBack) {
      app.iso = null;
      document.body.classList.remove('iso');
      app.setTool('move');
      app.emit('props-refresh');
      app.requestRender();
      requestAnimationFrame(() => app.viewport.fit());
    } else exitIso();
  }
  let handOn = false;
  function isoToggleHand() {
    if (!app.iso) return;
    handOn = !handOn;
    app.setTool(handOn ? 'hand' : app.iso.tool);
    isoBar.querySelector('.iso-hand').classList.toggle('on', handOn);
  }
  function isoToggleMove() {
    if (!app.iso) return;
    const on = app.toolName !== 'move';
    app.setTool(on ? 'move' : app.iso.tool);
    isoBar.querySelector('.iso-move').classList.toggle('on', on);
  }
  // زر الرجوع في أندرويد يعمل مثل ✕
  window.addEventListener('popstate', () => {
    if (app.iso) isoCancel(true);
    else if (document.body.classList.contains('sheet-open')) closeSheet();
  });
  app.on('history', () => {
    isoUndo.disabled = !app.iso || app.history.undoStack.length <= app.iso.base;
    isoRedo.disabled = !app.history.canRedo();
  });
  app.isoFocus = (secId) => {
    const d = isoProps.querySelector(`[data-sec="${secId}"]`) || side.querySelector(`[data-sec="${secId}"]`);
    if (d) {
      d.open = true;
      d.scrollIntoView({ block: 'start' });
    }
  };

  // ---------- شريط الطبقات (الجوال) ----------
  const strip = h('div', { class: 'layerstrip', 'data-testid': 'layerstrip' });
  const stripList = h('div', { class: 'ls-list', role: 'list' });
  strip.append(h('button', { type: 'button', class: 'ls-add', 'aria-label': 'إضافة صورة', title: 'إضافة صورة', 'data-testid': 'ls-add', onclick: () => importDialog(app) }, icon('plus', 22)), stripList);
  const thumbs = new Map();
  function thumb(l) {
    let src = null;
    if (l.type === 'image') src = app.renderer.processLayer(l).canvas;
    const key = l.id + ':' + (src ? rasterId(src) : l.type);
    if (thumbs.has(key)) return thumbs.get(key);
    const S = 52;
    const c = mk(S, S);
    const g = ctx2d(c);
    for (let y = 0; y < S; y += 6) for (let x = 0; x < S; x += 6) {
      g.fillStyle = ((x + y) / 6) % 2 ? '#3a3a3a' : '#2c2c2c';
      g.fillRect(x, y, 6, 6);
    }
    if (src) {
      const k = Math.min(S / src.width, S / src.height);
      g.drawImage(src, (S - src.width * k) / 2, (S - src.height * k) / 2, src.width * k, src.height * k);
    }
    if (thumbs.size > 300) thumbs.clear();
    thumbs.set(key, c);
    return c;
  }
  function renderStrip() {
    if (ui !== 'mobile') return;
    const rows = flattenForUi(app.doc.layers).filter((r) => !r.hidden);
    stripList.replaceChildren();
    for (const { layer: l } of rows) {
      const c = thumb(l);
      const img = mk(c.width, c.height);
      ctx2d(img).drawImage(c, 0, 0);
      img.className = 'ls-thumb';
      const sel = l.id === app.doc.selectedId;
      const card = h('div', { class: 'ls-card' + (sel ? ' sel' : '') + (l.visible ? '' : ' off'), role: 'listitem', 'data-testid': 'ls-card', 'data-id': l.id, title: l.name },
        l.type === 'image' ? img : h('div', { class: 'ls-thumb ls-icon' }, icon(l.type === 'group' ? 'open' : l.type === 'shadow' ? 'moon' : l.text ? 'type' : 'sliders', 22)),
        h('span', { class: 'ls-name' }, l.name),
        l.locked ? h('span', { class: 'ls-badge' }, icon('lock', 12)) : null,
        app.layerStyle?.hasStyle(l) ? h('span', { class: 'ls-fx', 'data-testid': 'ls-fx' }, 'fx') : null,
        h('button', { type: 'button', class: 'ls-more', 'aria-label': 'قائمة الطبقة', 'data-testid': 'ls-more', onclick: (e) => { e.stopPropagation(); app.select(l.id); layerMenu(l); } }, icon('more', 16)));
      bindDrag(card, l);
      card.addEventListener('click', () => app.select(l.id));
      stripList.append(card);
    }
    const selCard = stripList.querySelector('.sel');
    selCard?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  }
  // ترتيب الطبقات بالسحب: اضغط مطولًا ثم اسحب
  function bindDrag(card, l) {
    let st = null;
    card.addEventListener('pointerdown', (e) => {
      if (e.target.closest('.ls-more')) return;
      st = { x: e.clientX, t: setTimeout(() => { st && (st.on = true); card.classList.add('dragging'); card.setPointerCapture(e.pointerId); }, 380), id: e.pointerId };
    });
    card.addEventListener('pointermove', (e) => {
      if (!st) return;
      if (!st.on) {
        if (Math.abs(e.clientX - st.x) > 8) {
          clearTimeout(st.t);
          st = null;
        }
        return;
      }
      card.style.transform = `translateX(${e.clientX - st.x}px)`;
    });
    const end = (e) => {
      if (!st) return;
      clearTimeout(st.t);
      if (st.on) {
        const w = card.getBoundingClientRect().width + 6;
        const steps = Math.round((e.clientX - st.x) / w);
        card.style.transform = '';
        card.classList.remove('dragging');
        // الشريط من اليمين لليسار: الأعلى أولًا، فالسحب يسارًا يعني إرجاعًا للخلف
        if (steps) for (let i = 0; i < Math.abs(steps); i++) moveLayer(app, l.id, steps < 0 ? -1 : +1);
      }
      st = null;
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }
  async function layerMenu(l) {
    const items = [
      ['plus', 'إضافة صورة', () => importDialog(app), 'lm-add'],
      ['trash', 'حذف', async () => { if (await confirmDialog(`حذف «${l.name}»؟ يمكنك التراجع لاحقًا.`, { ok: 'حذف', danger: true })) deleteLayer(app); }, 'lm-del'],
      ['layers2', 'تكرار', () => duplicateLayer(app), 'lm-dup'],
      [l.visible ? 'eyeOff' : 'eye', l.visible ? 'إخفاء' : 'إظهار', () => app.edit(l.visible ? 'إخفاء' : 'إظهار', () => (l.visible = !l.visible)), 'lm-eye'],
      [l.locked ? 'unlock' : 'lock', l.locked ? 'فك القفل' : 'قفل', () => app.edit(l.locked ? 'فك القفل' : 'قفل', () => (l.locked = !l.locked)), 'lm-lock'],
      ['bringFront', 'تقديم للأمام', () => moveLayer(app, l.id, +1), 'lm-front'],
      ['sendBack', 'إرجاع للخلف', () => moveLayer(app, l.id, -1), 'lm-back'],
      ['merge', 'دمج مع السفلى', () => mergeDown(app), 'lm-merge'],
      ['group', l.type === 'group' ? 'فك التجميع' : 'تجميع', () => (l.type === 'group' ? ungroup(app) : groupLayer(app)), 'lm-group'],
      ['image', 'تسطيح', () => rasterizeLayer(app), 'lm-flat'],
      ['fx', 'خيارات المزج', () => app.openBlending ? app.openBlending(l) : toast('خيارات المزج قادمة في المرحلة الرابعة'), 'lm-fx'],
      ['sliders', 'الخصائص', () => openSheet('props'), 'lm-props']
    ];
    const list = h('div', { class: 'menu-list sheet-list' });
    const body = h('div', {}, list);
    for (const [ic, label, run, tid] of items) list.append(h('button', { class: 'menu-item', type: 'button', 'data-testid': tid, onclick: () => { body.closeModal(null); run(); } }, icon(ic, 20), h('span', {}, label)));
    modal(l.name, body, [], { sheet: true, testid: 'layer-menu' });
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

  // ---------- الورقة السفلية (الجوال): الطبقات والخصائص والعناصر ----------
  const sheetClose = h('button', { type: 'button', class: 'sheet-close', 'aria-label': 'إغلاق', 'data-testid': 'sheet-close', onclick: () => closeSheet() }, icon('down', 22));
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
  top.insertBefore(topMid, top.children[1]);
  let ui = null;
  function applyUi(mode) {
    if (mode === ui) return;
    ui = mode;
    document.body.dataset.ui = mode;
    app.ui = mode;
    if (app.iso && mode !== 'mobile') isoOk();
    closeSheet();
    if (mode === 'mobile') {
      // من الأعلى: الشريط العلوي، العمل، الأدوات، الطبقات، التبويبات
      shellEl.append(isoBar, top, mainEl, isoBottom, rail, strip, mainTabs);
      shellEl.prepend(isoBar);
    } else {
      topMid.append(mainTabs);
      shellEl.append(isoBottom);
      shellEl.prepend(isoBar);
      mainEl.prepend(rail);
      stage.prepend(optBar);
    }
    if (mode === 'mobile') isoBottom.prepend(optBar);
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

  // ---------- الشاشة الأم ----------
  const home = h('div', { class: 'home', 'data-testid': 'home', hidden: true });
  async function showHome() {
    if (app.dirty) await app.saveNow();
    const projects = await listProjects();
    const grid = h('div', { class: 'home-grid', 'data-testid': 'home-projects' });
    for (const p of projects.slice(0, 24)) {
      const img = h('img', { alt: '' });
      if (p.thumb) img.src = URL.createObjectURL(p.thumb);
      grid.append(h('button', { type: 'button', class: 'home-proj', 'data-testid': 'home-proj', onclick: async () => {
        const doc = p.id === app.doc.id ? null : await loadProject(p.id);
        if (doc) app.setDoc(doc);
        hideHome(true);
      } }, img, h('span', { class: 'hp-name' }, p.name)));
    }
    if (!projects.length) grid.append(h('p', { class: 'hint' }, 'لا مشاريع بعد. ابدأ بمشروع جديد أو افتح صورة.'));
    home.replaceChildren(
      h('div', { class: 'home-head' }, h('img', { src: 'icons/icon-192.png', alt: '', width: 44, height: 44 }), h('div', {}, h('h1', {}, 'لوحة'), h('p', { class: 'hint' }, 'تركيب الصور'))),
      h('div', { class: 'home-actions' },
        homeBtn('newFile', 'مشروع جديد', 'home-new', async () => { hideHome(true); await newDocDialog(app); }),
        homeBtn('open', 'فتح ملف من الجهاز', 'home-open', async () => {
          const files = await pickFiles({ accept: 'image/*,.psd,.lawha', multiple: true });
          if (!files.length) return;
          hideHome(true);
          await importFiles(app, files);
        }),
        homeBtn('settings', 'الإعدادات', 'home-settings', () => settingsDialog(app)),
        app.doc && !app.doc.untouched ? homeBtn('arrowUp', 'متابعة: ' + app.doc.name, 'home-continue', () => hideHome(true)) : null),
      h('h2', { class: 'home-h' }, 'مشاريعي'),
      grid);
    home.hidden = false;
    document.body.classList.add('at-home');
  }
  function homeBtn(ic, label, testid, fn) {
    return h('button', { type: 'button', class: 'home-btn', 'data-testid': testid, onclick: fn }, icon(ic, 22), h('span', {}, label));
  }
  function hideHome(fs) {
    home.hidden = true;
    document.body.classList.remove('at-home');
    // ملء الشاشة على الجوال عند فتح مشروع
    if (fs && ui === 'mobile' && document.documentElement.requestFullscreen && !document.fullscreenElement) {
      document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    }
    requestAnimationFrame(() => app.viewport.fit());
  }
  shellEl.append(home);
  app.on('home', () => showHome());
  app.showHome = showHome;
  app.hideHome = hideHome;

  return {
    async init({ withHome }) {
      uiPref = (await getSetting('uiPref', 'auto')) || 'auto';
      relayout();
      selectTab((await getSetting('lastTab', 'edit')) || 'edit');
      if (withHome) await showHome();
    },
    selectTab,
    mainTabs
  };
}

// ---------- الإعدادات ----------
export async function settingsDialog(app) {
  const theme = (await getSetting('theme', 'dark')) || 'dark';
  const body = h('div', { class: 'form' },
    selectBox([['auto', 'تلقائي حسب الجهاز'], ['mobile', 'واجهة الجوال'], ['tablet', 'واجهة التابلت'], ['laptop', 'واجهة اللابتوب']], app.getUiPref(), (v) => app.setUiPref(v), { label: 'الواجهة', testid: 'set-ui' }),
    selectBox([['dark', 'داكنة (الافتراضي)'], ['light', 'فاتحة']], theme, async (v) => { await setSetting('theme', v); applyTheme(v); }, { label: 'السمة', testid: 'set-theme' }),
    toggle('ضغط القلم يغيّر حجم الفرشاة (S Pen)', app.pressureOn !== false, (v) => app.setPressure?.(v), 'set-pressure'),
    toggle('القلم يرسم فقط، والإصبع يحرّك العرض', !!app.penOnly, (v) => app.setPenOnly?.(v), 'set-penonly'),
    h('p', { class: 'hint' }, 'الإصدار ' + __APP_VERSION__ + ' — يعمل بلا إنترنت، وملفاتك على جهازك فقط.'));
  if (app.openGuide) body.append(iconBtn('guide', 'دليل الأدوات', () => app.openGuide(), { testid: 'set-guide' }));
  if (app.openShortcuts) body.append(iconBtn('keyboard', 'اختصارات لوحة المفاتيح', () => app.openShortcuts(), { testid: 'set-keys' }));
  await modal('الإعدادات', body, [{ label: 'تم', value: null, primary: true, testid: 'set-done' }]);
}

export function applyTheme(t) {
  document.documentElement.dataset.theme = t === 'light' ? 'light' : 'dark';
}
