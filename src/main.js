import '@fontsource/tajawal/arabic-400.css';
import '@fontsource/tajawal/arabic-500.css';
import '@fontsource/tajawal/arabic-700.css';
import '@fontsource/tajawal/latin-400.css';
import '@fontsource/tajawal/latin-700.css';
import './styles.css';
import { App } from './app.js';
import { Viewport } from './ui/viewport.js';
import { LayersPanel } from './ui/layers.js';
import { PropsPanel } from './ui/props.js';
import { h, iconBtn, toast } from './ui/dom.js';
import { icon } from './ui/icons.js';
import { MoveTool, HandTool } from './tools/move.js';
import { bindDropAndPaste, saveAsDialog } from './ui/io.js';
import { installTextWindow } from './ui/textwin.js';
import { createDoc } from './core/doc.js';
import { getSetting, setSetting, loadProject, requestPersist } from './core/store.js';
import { features } from './features.js';
import { CropTool } from './tools/crop.js';
import { buildShell, applyTheme, settingsDialog } from './ui/shell.js';
import { installTablet } from './ui/tablet.js';
import { installLaptop } from './ui/laptop.js';
import { openGuide } from './ui/guide.js';

export const toolDefs = [
  { name: 'move', icon: 'move', label: 'نقل', key: 'v' },
  { name: 'hand', icon: 'hand', label: 'تحريك العرض', key: 'h' },
  { name: 'crop', icon: 'crop', label: 'قص اللوحة', key: 'k' }
];
export const sideTabs = [];
export const menuItems = [];

async function boot() {
  const app = new App();
  window.__app = app; // للاختبارات الآلية
  app.registerTool('move', new MoveTool());
  app.registerTool('hand', new HandTool());
  app.registerTool('crop', new CropTool());
  applyTheme((await getSetting('theme', 'dark')) || 'dark');

  // ---------- الهيكل ----------
  // الشريط العلوي (§3): البيت وحده يسارًا، وتحديد ويد وعدسة وتراجع وتقدّم ومعاينة يمينًا (يبنيها الهيكل)
  const tbActions = h('div', { class: 'tb-actions' });
  const top = h('header', { class: 'topbar' }, tbActions);

  const rail = h('nav', { class: 'toolrail', 'aria-label': 'الأدوات', 'data-testid': 'toolrail' });
  const stage = h('main', { class: 'stage' });
  const optBar = h('div', { class: 'toolopts', 'data-testid': 'toolopts' });
  const viewHost = h('div', { class: 'viewhost' });
  const zoomLbl = h('button', { class: 'zoom-lbl', type: 'button', title: 'ملاءمة الشاشة', onclick: () => app.viewport.fit() }, '100٪');
  const zoomBar = h('div', { class: 'zoombar' },
    iconBtn('zoomOut', 'تصغير', () => app.viewport.setZoom(app.viewport.zoom / 1.25), { showLabel: false }),
    zoomLbl,
    iconBtn('zoomIn', 'تكبير', () => app.viewport.setZoom(app.viewport.zoom * 1.25), { showLabel: false }),
    iconBtn('fit', 'ملاءمة', () => app.viewport.fit(), { showLabel: false })
  );
  // شريط المعاينة: يظهر بعد أي تعديل تأثيري، ✓ يعتمد و✗ يلغي (مثل VivaVideo)
  const reviewLbl = h('span', { class: 'rv-lbl' });
  const reviewBar = h('div', { class: 'reviewbar', 'data-testid': 'reviewbar', hidden: true },
    h('button', { type: 'button', class: 'rv-btn rv-cancel', 'aria-label': 'إلغاء', title: 'إلغاء التعديل', 'data-testid': 'review-cancel' }, icon('x', 22)),
    reviewLbl,
    h('button', { type: 'button', class: 'rv-btn rv-ok', 'aria-label': 'اعتماد', title: 'اعتماد التعديل', 'data-testid': 'review-ok' }, icon('check', 22)));
  // يستجيب عند رفع الإصبع مباشرة (أسرع من click، ولا يضيع بعد سحب منزلق)
  for (const b of reviewBar.querySelectorAll('.rv-btn')) {
    const act = b.classList.contains('rv-ok') ? () => app.acceptReview() : () => app.cancelReview();
    let downOn = false;
    b.addEventListener('pointerdown', () => (downOn = true));
    b.addEventListener('pointerup', () => { if (downOn) { downOn = false; act(); } });
    b.addEventListener('pointerleave', () => (downOn = false));
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
  }
  app.on('review', () => {
    reviewBar.hidden = !app.review;
  });
  stage.append(optBar, viewHost, reviewBar, zoomBar);

  const side = h('aside', { class: 'side', 'data-testid': 'side' });
  const tabsBar = h('div', { class: 'tabs', role: 'tablist' });
  const panes = h('div', { class: 'panes' });
  side.append(tabsBar, panes);

  const shell = h('div', { class: 'shell' }, top, h('div', { class: 'main' }, rail, stage, side));
  document.getElementById('app').replaceChildren(shell);


  app.viewport = new Viewport(app, viewHost);
  bindDropAndPaste(app, stage);

  // ---------- التبويبات ----------
  const layersPane = h('div', { class: 'pane', 'data-pane': 'layers' });
  const propsPane = h('div', { class: 'pane', 'data-pane': 'props' });
  app.layersPanel = new LayersPanel(app, layersPane);
  new PropsPanel(app, propsPane, { active: () => !app.iso });
  sideTabs.unshift({ id: 'layers', label: 'الطبقات', icon: 'layers', el: layersPane }, { id: 'props', label: 'الخصائص', icon: 'sliders', el: propsPane });

  // ---------- المراحل الإضافية ----------
  for (const f of features) await f.install?.({ app, toolDefs, sideTabs, menuItems, stage });

  let activeTab = 'layers';
  const showTab = (id) => {
    // اللابتوب: كل اللوحات مفتوحة معًا، فنكتفي بفتح قسمها إن كان مطويًا
    if (document.body.dataset.ui === 'laptop' && app.showDock) return app.showDock(id);
    activeTab = id;
    for (const b of tabsBar.children) b.classList.toggle('on', b.dataset.tab === id);
    for (const t of sideTabs) t.el.style.display = t.id === id ? '' : 'none';
  };
  for (const t of sideTabs) {
    tabsBar.append(h('button', { class: 'tab', type: 'button', role: 'tab', 'data-tab': t.id, 'data-testid': 'tab-' + t.id, onclick: () => showTab(t.id) }, icon(t.icon, 22), h('span', {}, t.label)));
    panes.append(t.el);
  }
  showTab('layers');
  app.showSideTab = showTab;

  // ---------- الواجهة (الجوال/التابلت/اللابتوب) ----------
  const shellApi = buildShell(app, { top, tbActions, rail, stage, side, optBar, showSideTab: showTab });
  const tabletApi = installTablet(app, { stage, side, top });
  const laptopApi = installLaptop(app, { top, side, stage, panes, sideTabs, showSideTab: showTab });
  app.showTab = (id) => app.showPanel(id);
  app.openSettings = () => settingsDialog(app);
  app.saveAs = () => saveAsDialog(app);
  installTextWindow(app);
  app.gestures = (await getSetting('gestures', true)) !== false;
  app.setGestures = async (v) => { app.gestures = !!v; await setSetting('gestures', !!v); };
  app.openGuide = () => openGuide(app);

  // ---------- الأدوات ----------
  const syncTool = () => {
    optBar.replaceChildren();
    const t = app.tool;
    const opts = t?.options?.();
    if (opts) optBar.append(opts);
  };
  app.on('tool', syncTool);
  app.on('select', () => app.tool?.onSelect?.() );
  app.on('tool-options', syncTool);

  // ---------- الحالة ----------
  app.on('saving', (s) => document.body.classList.toggle('saving', !!s));
  app.on('zoom', (z) => (zoomLbl.textContent = Math.round(z * 100) + '٪'));
  app.on('error', (e) => toast(e.message || String(e), { kind: 'error' }));

  // ---------- فتح آخر مشروع ----------
  try {
    const last = await getSetting('lastProject');
    const doc = last ? await loadProject(last) : null;
    if (doc) app.setDoc(doc);
    else {
      const d = createDoc();
      d.untouched = true;
      app.setDoc(d);
    }
  } catch (e) {
    console.error(e);
    const d = createDoc();
    d.untouched = true;
    app.setDoc(d);
  }
  app.setTool('move');
  await tabletApi.init();
  await laptopApi.init();
  await shellApi.init({ withHome: !/[?&]nohome/.test(location.search) });
  requestPersist();
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && app.dirty) app.saveNow();
  });

  // ملفات مفتوحة عبر «فتح بواسطة» (File Handling API) في ويندوز
  if ('launchQueue' in window) {
    window.launchQueue.setConsumer(async (params) => {
      const files = await Promise.all((params.files || []).map((fh) => fh.getFile()));
      const { importFiles } = await import('./ui/io.js');
      importFiles(app, files);
    });
  }
  document.body.classList.add('ready');
}

boot();
