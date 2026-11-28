// واجهة اللابتوب (الإصدار 2، المرحلة 3، مرجعها Photoshop):
// قائمة نصية كاملة، ولوحات مفتوحة دائمًا (الخصائص، الطبقات، التاريخ، خريطة التنقل، العناصر) قابلة للطي وتغيير العرض،
// وشريط حالة، وعدة مشاريع في تبويبات، وقائمة الزر الأيمن، وقيم رقمية دقيقة، واختصارات قابلة للتغيير.
import { h, toast, modal } from './dom.js';
import { icon } from './icons.js';
import { getSetting, setSetting, loadProject, listProjects } from '../core/store.js';
import { registerSection } from './props.js';
import { duplicateLayer, deleteLayer, mergeDown, rasterizeLayer, newBlankLayer, flattenImage, moveLayer } from '../core/ops.js';
import { importDialog, exportDialog, projectsDialog, saveProjectFile, newDocDialog } from './io.js';

// ---------------------------------------------------------------- الأوامر والاختصارات
/** يبني سجل الأوامر: كل أداة في التبويبات + أوامر عامة. المفتاح الافتراضي مثل Photoshop قدر الإمكان */
export function buildCommands(app) {
  const cmds = new Map();
  const add = (id, label, run, key = '', group = 'عام') => cmds.set(id, { id, label, run, key, group });
  for (const t of app.tabs || []) {
    for (const it of t.items) add(t.id + '.' + it.id, it.label, () => app.runItem(t.id, it.id), it.key || '', t.label);
  }
  // مفاتيح أدوات Photoshop المعتادة
  const setKey = (id, key) => cmds.has(id) && (cmds.get(id).key = key);
  setKey('edit.move', 'V');
  setKey('edit.hand', 'H');
  setKey('select.rect', 'M');
  setKey('select.lasso', 'L');
  setKey('select.click', 'W');
  setKey('select.brush', 'B');
  setKey('repair.spot', 'J');
  setKey('repair.clone', 'S');
  setKey('text.addtext', 'T');
  setKey('edit.persp', 'Ctrl+T');
  setKey('edit.dup', 'Ctrl+J');
  setKey('adjust.levels', 'Ctrl+L');
  setKey('adjust.curves', 'Ctrl+M');
  setKey('adjust.hsl', 'Ctrl+U');
  setKey('edit.crop', 'C');
  setKey('edit.merge', 'Ctrl+E');
  setKey('edit.group', 'Ctrl+G');
  setKey('edit.copy', 'Ctrl+C');
  setKey('edit.paste', 'Ctrl+V');
  setKey('edit.del', 'Delete');
  setKey('edit.front', 'Ctrl+]');
  setKey('edit.back', 'Ctrl+[');
  setKey('edit.fit', 'Ctrl+0');
  setKey('edit.undo', 'Ctrl+Z');
  setKey('edit.redo', 'Ctrl+Y');
  setKey('home.save', 'Ctrl+S');
  setKey('home.saveas', 'Ctrl+Shift+S');
  setKey('home.import', 'Ctrl+O');
  setKey('home.export', 'Ctrl+Shift+E');
  setKey('home.new', 'Ctrl+N');
  add('view.zoom100', 'التكبير 100٪', () => app.viewport.setZoom(1), 'Ctrl+1', 'عرض');
  add('view.zoomin', 'تكبير', () => app.viewport.setZoom(app.viewport.zoom * 1.25), 'Ctrl+=', 'عرض');
  add('view.zoomout', 'تصغير', () => app.viewport.setZoom(app.viewport.zoom / 1.25), 'Ctrl+-', 'عرض');
  add('view.redo2', 'إعادة (بديل)', () => app.redo(), 'Ctrl+Shift+Z', 'تحرير');
  add('layer.new', 'طبقة جديدة فارغة', () => app.addLayer(newBlankLayer(app), { label: 'طبقة فارغة' }), 'Ctrl+Shift+N', 'طبقة');
  add('layer.blend', 'خيارات المزج', () => openBlending(app), '', 'طبقة');
  add('view.panels', 'إظهار أو طي اللوحات', () => document.querySelector('[data-testid=side-toggle]')?.click(), 'Tab', 'عرض');
  add('app.keys', 'اختصارات لوحة المفاتيح', () => shortcutsDialog(app), 'Ctrl+K', 'عام');
  add('app.settings', 'الإعدادات', () => app.openSettings?.(), '', 'عام');
  add('app.guide', 'دليل الأدوات', () => app.openGuide?.(), 'F1', 'عام');
  return cmds;
}

function openBlending(app) {
  if (!app.selected) return toast('اختر طبقة أولًا', { kind: 'warn' });
  if (app.openBlending) return app.openBlending(app.selected);
  toast('خيارات المزج قادمة في المرحلة الرابعة');
}

/** نص المفتاح من حدث لوحة المفاتيح: Ctrl+Shift+Z، V، Delete … */
export function keyOf(e) {
  let k = e.key;
  if (k === ' ' || k === 'Control' || k === 'Shift' || k === 'Alt' || k === 'Meta') return null;
  if (k === 'Backspace') k = 'Delete';
  if (k === '+') k = '=';
  // نعتمد الحرف اللاتيني حتى مع لوحة المفاتيح العربية
  if (e.code?.startsWith('Key')) k = e.code.slice(3);
  else if (e.code?.startsWith('Digit')) k = e.code.slice(5);
  else if (e.code === 'BracketRight') k = ']';
  else if (e.code === 'BracketLeft') k = '[';
  else if (e.code === 'Minus') k = '-';
  else if (e.code === 'Equal') k = '=';
  if (k.length === 1) k = k.toUpperCase();
  return (e.ctrlKey || e.metaKey ? 'Ctrl+' : '') + (e.shiftKey && k.length > 1 || (e.shiftKey && (e.ctrlKey || e.metaKey)) ? 'Shift+' : '') + (e.altKey ? 'Alt+' : '') + k;
}

export function installKeys(app) {
  let cmds = buildCommands(app);
  let custom = {};
  const keymap = new Map();
  const rebuild = () => {
    keymap.clear();
    for (const c of cmds.values()) {
      const k = custom[c.id] ?? c.key;
      c.cur = k;
      if (k) keymap.set(k, c);
    }
  };
  app.commands = () => cmds;
  app.setShortcut = async (id, key) => {
    for (const [cid, k] of Object.entries(custom)) if (k === key && cid !== id) custom[cid] = '';
    for (const c of cmds.values()) if (c.id !== id && (custom[c.id] ?? c.key) === key) custom[c.id] = '';
    custom[id] = key;
    rebuild();
    await setSetting('keymap', custom);
  };
  app.resetShortcuts = async () => {
    custom = {};
    rebuild();
    await setSetting('keymap', custom);
  };
  window.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input,textarea,select,[contenteditable]')) return;
    if (document.querySelector('.mback')) return;
    if (e.key === ' ') {
      return;
    }
    const k = keyOf(e);
    if (!k) return;
    const c = keymap.get(k);
    if (c) {
      e.preventDefault();
      c.run();
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey) app.tool?.key?.(e);
  });
  return {
    async init() {
      cmds = buildCommands(app);
      custom = (await getSetting('keymap', {})) || {};
      rebuild();
    }
  };
}

export async function shortcutsDialog(app) {
  const list = h('div', { class: 'keys-list', 'data-testid': 'keys-list' });
  const render = () => {
    list.replaceChildren();
    const groups = new Map();
    for (const c of app.commands().values()) {
      if (!groups.has(c.group)) groups.set(c.group, []);
      groups.get(c.group).push(c);
    }
    for (const [g, cs] of groups) {
      list.append(h('h3', { class: 'keys-g' }, g));
      for (const c of cs) {
        const kb = h('button', { type: 'button', class: 'kbd' + (c.cur ? '' : ' empty'), 'data-testid': 'key-' + c.id, title: 'اضغط ثم اكتب الاختصار الجديد' }, c.cur || '—');
        kb.onclick = () => {
          kb.textContent = 'اضغط المفاتيح…';
          kb.classList.add('wait');
          const on = async (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') {
              window.removeEventListener('keydown', on, true);
              render();
              return;
            }
            const k = keyOf(e);
            if (!k) return;
            window.removeEventListener('keydown', on, true);
            await app.setShortcut(c.id, k);
            render();
          };
          window.addEventListener('keydown', on, true);
        };
        list.append(h('div', { class: 'keys-row' }, h('span', {}, c.label), kb));
      }
    }
  };
  render();
  const body = h('div', {}, h('p', { class: 'hint' }, 'اضغط على اختصار لتغييره، ثم اكتب المفاتيح الجديدة (Esc للإلغاء). الحروف تعمل مع لوحة المفاتيح العربية أيضًا.'), list);
  await modal('اختصارات لوحة المفاتيح', body, [
    { label: 'استعادة الافتراضي', value: 'reset', testid: 'keys-reset' },
    { label: 'تم', value: null, primary: true, testid: 'keys-done' }
  ], { wide: true, testid: 'keys' }).then(async (v) => {
    if (v === 'reset') {
      await app.resetShortcuts();
      toast('أُعيدت الاختصارات الافتراضية');
    }
  });
}

// ---------------------------------------------------------------- القائمة النصية
function buildMenus(app) {
  const c = (id) => {
    const cmd = app.commands().get(id);
    return cmd ? { label: cmd.label, run: cmd.run, key: cmd.cur, id } : null;
  };
  const tab = (tid) => (app.tabs.find((t) => t.id === tid)?.items || []).map((it) => c(tid + '.' + it.id));
  const L = (label, run, key = '', id) => ({ label, run, key, id });
  return [
    { id: 'file', label: 'ملف', items: [c('home.new'), c('home.import'), L('مشاريعي…', () => projectsDialog(app), '', 'projects'), null, c('home.save'), c('home.saveas'), null, c('home.export'), c('home.export-prog'), c('home.import-prog'), null, L('الشاشة الأم', () => app.showHome(), '', 'home'), L('إغلاق المشروع', () => app.closeProjectTab?.(app.doc.id), '', 'close')] },
    { id: 'edit', label: 'تحرير', items: [c('edit.undo'), c('edit.redo'), null, c('edit.copy'), c('edit.paste'), c('edit.dup'), c('edit.del'), null, c('edit.persp'), c('edit.puppet'), null, c('home.assets'), c('app.keys'), c('app.settings'), c('app.guide')] },
    { id: 'image', label: 'صورة', items: [c('edit.canvas'), c('edit.crop'), c('edit.fliph'), c('edit.flipv'), c('edit.flatten'), null, c('edit.fit'), c('view.zoom100'), c('view.zoomin'), c('view.zoomout'), null, ...tab('harmony'), null, ...tab('repair')] },
    { id: 'layer', label: 'طبقة', items: [c('layer.new'), c('edit.dup'), c('edit.del'), null, c('layer.blend'), null, c('edit.merge'), c('edit.group'), c('edit.front'), c('edit.back'), c('edit.align'), null, L('تسطيح الطبقة', () => rasterizeLayer(app), '', 'rasterize'), L('عزل الطبقة', () => app.setIsolate?.(!app.isolate), '', 'isolate'), null, ...tab('text')] },
    { id: 'select', label: 'تحديد', items: tab('select') },
    { id: 'adjust', label: 'ضبط', items: tab('adjust') }
  ];
}

function installMenubar(app, shellEl, top) {
  const bar = h('nav', { class: 'menubar', 'data-testid': 'menubar', role: 'menubar' });
  shellEl.insertBefore(bar, top);
  let open = null;
  const close = () => {
    open?.drop.remove();
    open?.btn.classList.remove('on');
    open = null;
  };
  const show = (m, btn) => {
    close();
    const drop = h('div', { class: 'menu-drop', role: 'menu', 'data-testid': 'menu-' + m.id });
    for (const it of m.items) {
      if (!it) {
        if (drop.lastChild && !drop.lastChild.classList.contains('menu-sep')) drop.append(h('div', { class: 'menu-sep' }));
        continue;
      }
      drop.append(h('button', { type: 'button', class: 'menu-row', role: 'menuitem', 'data-testid': 'mi-' + (it.id || it.label), onclick: () => { close(); it.run(); } }, h('span', {}, it.label), h('span', { class: 'mk' }, it.key || '')));
    }
    if (drop.lastChild?.classList.contains('menu-sep')) drop.lastChild.remove();
    const r = btn.getBoundingClientRect();
    drop.style.top = r.bottom + 'px';
    drop.style.right = Math.max(4, innerWidth - r.right) + 'px';
    document.body.append(drop);
    btn.classList.add('on');
    open = { drop, btn };
  };
  const render = () => {
    bar.replaceChildren();
    for (const m of buildMenus(app)) {
      const b = h('button', { type: 'button', class: 'mbar-btn', 'data-testid': 'mbar-' + m.id }, m.label);
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        open?.btn === b ? close() : show(m, b);
      });
      b.addEventListener('mouseenter', () => open && open.btn !== b && show(m, b));
      bar.append(b);
    }
  };
  document.addEventListener('pointerdown', (e) => {
    if (open && !e.target.closest('.menu-drop,.mbar-btn')) close();
  });
  document.addEventListener('keydown', (e) => e.key === 'Escape' && close());
  app.refreshMenus = render;
  return { render };
}

// ---------------------------------------------------------------- قائمة الزر الأيمن
export function contextMenu(app, x, y, items) {
  document.querySelector('.ctx-menu')?.remove();
  const m = h('div', { class: 'ctx-menu menu-drop', role: 'menu', 'data-testid': 'ctx-menu' });
  for (const it of items) {
    if (!it) {
      m.append(h('div', { class: 'menu-sep' }));
      continue;
    }
    m.append(h('button', { type: 'button', class: 'menu-row', role: 'menuitem', 'data-testid': 'ctx-' + it.id, onclick: () => { m.remove(); it.run(); } }, h('span', {}, it.label), h('span', { class: 'mk' }, it.key || '')));
  }
  document.body.append(m);
  const r = m.getBoundingClientRect();
  m.style.left = Math.min(x, innerWidth - r.width - 4) + 'px';
  m.style.top = Math.min(y, innerHeight - r.height - 4) + 'px';
  const off = (e) => {
    if (!e.target.closest('.ctx-menu')) {
      m.remove();
      document.removeEventListener('pointerdown', off, true);
    }
  };
  setTimeout(() => document.addEventListener('pointerdown', off, true), 0);
  return m;
}

function layerItems(app) {
  const k = (id) => app.commands().get(id)?.cur || '';
  return [
    { id: 'blend', label: 'خيارات المزج…', run: () => openBlending(app) },
    { id: 'dup', label: 'تكرار الطبقة', key: k('edit.dup'), run: () => duplicateLayer(app) },
    { id: 'merge', label: 'دمج مع السفلى', key: k('edit.merge'), run: () => mergeDown(app) },
    { id: 'flat', label: 'تسطيح الطبقة', run: () => rasterizeLayer(app) },
    { id: 'smart', label: 'تحويل إلى طبقة ذكية', run: () => toast('طبقات الصور في «لوحة» ذكية أصلًا: التحجيم والتدوير والقناع والتشويه لا تُتلف الصورة الأصلية.', { ms: 5000 }) },
    null,
    { id: 'front', label: 'للأمام', key: k('edit.front'), run: () => moveLayer(app, app.doc.selectedId, +1) },
    { id: 'back', label: 'للخلف', key: k('edit.back'), run: () => moveLayer(app, app.doc.selectedId, -1) },
    { id: 'del', label: 'حذف الطبقة', key: k('edit.del'), run: () => deleteLayer(app) }
  ];
}

function installContextMenus(app, side) {
  side.addEventListener('contextmenu', (e) => {
    const row = e.target.closest('.layer-row[data-id]');
    if (!row) return;
    e.preventDefault();
    app.select(row.dataset.id);
    contextMenu(app, e.clientX, e.clientY, layerItems(app));
  });
  app.viewport.canvas.addEventListener('contextmenu', (e) => {
    if (app.ui !== 'laptop') return;
    const r = app.viewport.canvas.getBoundingClientRect();
    const p = app.viewport.toDoc(e.clientX - r.left, e.clientY - r.top);
    const hit = app.tools.move?.hitTest?.(p.x, p.y);
    if (hit) app.select(hit.id);
    const k = (id) => app.commands().get(id)?.cur || '';
    const base = [
      { id: 'paste', label: 'لصق', key: k('edit.paste'), run: () => app.runItem('edit', 'paste') },
      { id: 'fit', label: 'ملاءمة الشاشة', key: k('edit.fit'), run: () => app.viewport.fit() },
      { id: 'zoom100', label: 'التكبير 100٪', key: k('view.zoom100'), run: () => app.viewport.setZoom(1) }
    ];
    contextMenu(app, e.clientX, e.clientY, hit ? [...layerItems(app), null, ...base] : base);
  });
}

// ---------------------------------------------------------------- لوحة التاريخ
function historyPanel(app) {
  const el = h('div', { class: 'hist-list', 'data-testid': 'history-list' });
  const render = () => {
    const H = app.history;
    el.replaceChildren();
    const rows = [{ label: 'الحالة الأولى', i: 0 }, ...H.undoStack.map((e, i) => ({ label: e.label, i: i + 1 })), ...[...H.redoStack].reverse().map((e, i) => ({ label: e.label, i: H.undoStack.length + i + 1, redo: true }))];
    const cur = H.undoStack.length;
    for (const r of rows) {
      el.append(h('button', { type: 'button', class: 'hist-row' + (r.i === cur ? ' cur' : '') + (r.redo ? ' redo' : ''), 'data-testid': 'hist-row', onclick: () => jump(r.i) }, icon(r.i === 0 ? 'image' : 'history', 14), h('span', {}, r.label)));
    }
    el.querySelector('.cur')?.scrollIntoView({ block: 'nearest' });
  };
  const jump = (i) => {
    app.acceptReview?.();
    while (app.history.undoStack.length > i) app.undo();
    while (app.history.undoStack.length < i && app.history.canRedo()) app.redo();
  };
  app.on('history', () => requestAnimationFrame(render));
  render();
  return el;
}

// ---------------------------------------------------------------- خريطة التنقل
function navigatorPanel(app) {
  const c = h('canvas', { class: 'nav-canvas', 'data-testid': 'navigator' });
  const W = 280;
  const H = 150;
  c.width = W * 2;
  c.height = H * 2;
  let geo = null;
  let q = false;
  const draw = () => {
    if (q) return;
    q = true;
    requestAnimationFrame(() => {
      q = false;
      if (app.ui !== 'laptop' || !c.isConnected) return;
      const g = c.getContext('2d');
      const d = app.doc;
      const k = Math.min((W * 2 - 8) / d.width, (H * 2 - 8) / d.height);
      const ox = (W * 2 - d.width * k) / 2;
      const oy = (H * 2 - d.height * k) / 2;
      geo = { k, ox, oy };
      g.clearRect(0, 0, W * 2, H * 2);
      g.fillStyle = '#2c2c2c';
      g.fillRect(ox, oy, d.width * k, d.height * k);
      if (app.comp) g.drawImage(app.comp, ox, oy, d.width * k, d.height * k);
      const v = app.viewport;
      const a = v.toDoc(0, 0);
      const b = v.toDoc(v.cw, v.ch);
      g.strokeStyle = '#8db600';
      g.lineWidth = 3;
      g.strokeRect(ox + a.x * k, oy + a.y * k, (b.x - a.x) * k, (b.y - a.y) * k);
    });
  };
  const go = (e) => {
    if (!geo) return;
    const r = c.getBoundingClientRect();
    const sx = ((e.clientX - r.left) / r.width) * W * 2;
    const sy = ((e.clientY - r.top) / r.height) * H * 2;
    const x = (sx - geo.ox) / geo.k;
    const y = (sy - geo.oy) / geo.k;
    const v = app.viewport;
    v.tx = v.cw / 2 - x * v.zoom;
    v.ty = v.ch / 2 - y * v.zoom;
    v.draw();
  };
  let down = false;
  c.addEventListener('pointerdown', (e) => {
    down = true;
    c.setPointerCapture(e.pointerId);
    go(e);
  });
  c.addEventListener('pointermove', (e) => down && go(e));
  c.addEventListener('pointerup', () => (down = false));
  app.on('view', draw);
  app.on('rendered', draw);
  app.on('ui', draw);
  const zoom = h('input', { type: 'range', min: -400, max: 500, value: 0, class: 'nav-zoom', 'aria-label': 'التكبير', 'data-testid': 'nav-zoom' });
  zoom.addEventListener('input', () => app.viewport.setZoom(Math.pow(2, zoom.value / 100)));
  app.on('zoom', (z) => (zoom.value = Math.round(Math.log2(z) * 100)));
  return h('div', { class: 'nav-wrap' }, c, zoom);
}

// ---------------------------------------------------------------- القيم الرقمية
function numInput(label, get, onSet, { step = 1, testid, unit = '' } = {}) {
  const inp = h('input', { type: 'number', class: 'text num-in', value: Math.round(get() * 100) / 100, step, 'data-testid': testid, 'aria-label': label });
  inp._get = get;
  inp.addEventListener('change', () => {
    const v = parseFloat(inp.value);
    if (Number.isFinite(v)) onSet(v);
  });
  inp.addEventListener('keydown', (e) => e.key === 'Enter' && inp.blur());
  return h('label', { class: 'num-f' }, h('span', {}, label), inp, unit ? h('span', { class: 'u' }, unit) : null);
}

function registerNumeric(app) {
  // القيم تتبع السحب على اللوحة مباشرة
  app.on('rendered', () => {
    for (const i of document.querySelectorAll('.num-in')) if (i !== document.activeElement && i._get) i.value = Math.round(i._get() * 100) / 100;
  });
  app.on('ui', () => app.emit('props-refresh'));
  registerSection({
    id: 'numeric',
    title: 'الموضع والحجم (أرقام)',
    order: 0.5,
    when: (l, app) => l.type === 'image' && app.ui === 'laptop',
    build: (l, app) => {
      const set = (label, fn) => app.edit(label, fn);
      const W = l.src.width;
      const H = l.src.height;
      return h('div', { class: 'num-grid' },
        numInput('س', () => l.x - (W * Math.abs(l.sx)) / 2, (v) => set('نقل', () => (l.x = v + (W * Math.abs(l.sx)) / 2)), { testid: 'num-x' }),
        numInput('ص', () => l.y - (H * Math.abs(l.sy)) / 2, (v) => set('نقل', () => (l.y = v + (H * Math.abs(l.sy)) / 2)), { testid: 'num-y' }),
        numInput('العرض', () => W * Math.abs(l.sx), (v) => set('تحجيم', () => (l.sx = Math.sign(l.sx || 1) * Math.max(1, v) / W)), { testid: 'num-w', unit: 'px' }),
        numInput('الارتفاع', () => H * Math.abs(l.sy), (v) => set('تحجيم', () => (l.sy = Math.sign(l.sy || 1) * Math.max(1, v) / H)), { testid: 'num-h', unit: 'px' }),
        numInput('الزاوية', () => (l.rot * 180) / Math.PI, (v) => set('تدوير', () => (l.rot = (v * Math.PI) / 180)), { testid: 'num-rot', unit: '°' }),
        numInput('الشفافية', () => l.opacity * 100, (v) => set('الشفافية', () => (l.opacity = Math.max(0, Math.min(100, v)) / 100)), { testid: 'num-op', unit: '٪' }));
    }
  });
}

// ---------------------------------------------------------------- تبويبات المشاريع
function projectTabs(app, stage) {
  const bar = h('div', { class: 'ptabs', 'data-testid': 'ptabs', role: 'tablist' });
  stage.insertBefore(bar, stage.querySelector('.viewhost'));
  let open = [];
  const save = () => setSetting('openTabs', open).catch(() => {});
  const render = () => {
    bar.replaceChildren();
    for (const t of open) {
      const cur = t.id === app.doc.id;
      bar.append(h('div', { class: 'ptab' + (cur ? ' on' : ''), 'data-testid': 'ptab', role: 'tab', title: t.name },
        h('button', { type: 'button', class: 'ptab-name', onclick: () => switchTo(t.id) }, t.name + (cur && app.dirty ? ' •' : '')),
        h('button', { type: 'button', class: 'ptab-x', 'aria-label': 'إغلاق', 'data-testid': 'ptab-close', onclick: () => closeTab(t.id) }, icon('x', 12))));
    }
    bar.append(h('button', { type: 'button', class: 'ptab-add', title: 'مشروع جديد', 'aria-label': 'مشروع جديد', 'data-testid': 'ptab-new', onclick: () => newDocDialog(app) }, icon('plus', 14)));
  };
  const track = () => {
    const d = app.doc;
    if (!d || d.untouched) return render();
    const t = open.find((x) => x.id === d.id);
    if (t && t.name === d.name) return render();
    if (t) t.name = d.name;
    else open.push({ id: d.id, name: d.name });
    save();
    render();
  };
  async function switchTo(id) {
    if (id === app.doc.id) return;
    app.acceptReview?.();
    if (app.dirty) await app.saveNow();
    const doc = await loadProject(id);
    if (!doc) {
      open = open.filter((t) => t.id !== id);
      save();
      render();
      return toast('لم يُعثر على المشروع', { kind: 'warn' });
    }
    app.setDoc(doc);
  }
  async function closeTab(id) {
    const i = open.findIndex((t) => t.id === id);
    if (i < 0) return;
    if (id === app.doc.id && app.dirty) await app.saveNow();
    open.splice(i, 1);
    save();
    if (id === app.doc.id) {
      const next = open[Math.min(i, open.length - 1)];
      if (next) await switchTo(next.id);
      else app.showHome?.();
    }
    render();
  }
  app.closeProjectTab = closeTab;
  app.on('doc', track);
  app.on('saving', track);
  app.on('layers', track);
  return {
    async init() {
      const ids = new Set((await listProjects()).map((p) => p.id));
      open = ((await getSetting('openTabs', [])) || []).filter((t) => ids.has(t.id));
      track();
    }
  };
}

// ---------------------------------------------------------------- شريط الحالة
function statusBar(app, shellEl) {
  const zoomIn = h('input', { type: 'text', class: 'sb-zoom', 'data-testid': 'sb-zoom', 'aria-label': 'نسبة التكبير', inputmode: 'numeric' });
  zoomIn.addEventListener('change', () => {
    const v = parseFloat(zoomIn.value.replace(/[٪%]/g, '').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    if (v > 0) app.viewport.setZoom(v / 100);
  });
  zoomIn.addEventListener('keydown', (e) => e.key === 'Enter' && zoomIn.blur());
  const size = h('span', { class: 'sb-size', 'data-testid': 'sb-size' });
  const pos = h('span', { class: 'sb-pos' });
  const info = h('span', { class: 'sb-info' });
  const bar = h('footer', { class: 'statusbar', 'data-testid': 'statusbar' },
    zoomIn,
    h('button', { type: 'button', class: 'sb-btn', 'data-testid': 'sb-100', onclick: () => app.viewport.setZoom(1) }, '100٪'),
    h('button', { type: 'button', class: 'sb-btn', 'data-testid': 'sb-fit', onclick: () => app.viewport.fit() }, 'ملاءمة'),
    size, pos, info);
  shellEl.append(bar);
  app.on('zoom', (z) => (zoomIn.value = Math.round(z * 100) + '٪'));
  const sync = () => {
    size.textContent = `${app.doc.width} × ${app.doc.height} بكسل`;
    const l = app.selected;
    info.textContent = l ? 'الطبقة: ' + l.name : '';
  };
  app.on('doc', sync);
  app.on('select', sync);
  app.on('layers', sync);
  app.viewport.canvas.addEventListener('pointermove', (e) => {
    const r = app.viewport.canvas.getBoundingClientRect();
    const p = app.viewport.toDoc(e.clientX - r.left, e.clientY - r.top);
    pos.textContent = `س ${Math.round(p.x)}، ص ${Math.round(p.y)}`;
  });
  sync();
}

// ---------------------------------------------------------------- اللوحات المرصوفة
function dock(app, { side, panes, sideTabs, showSideTab }) {
  // مجموعات بتبويبات كما في Photoshop: كل لوحة مفتوحة في مجموعتها، والمجموعات الثلاث ظاهرة معًا
  const GROUPS = [
    { id: 'g1', grow: 1.25, tabs: [['props', 'الخصائص'], ['library', 'العناصر']] },
    { id: 'g2', grow: 1, tabs: [['layers', 'الطبقات']] },
    { id: 'g3', grow: 0.75, tabs: [['history', 'التاريخ'], ['navigator', 'خريطة التنقل']] }
  ];
  const histPane = h('div', { class: 'pane', 'data-pane': 'history' }, historyPanel(app));
  const navPane = h('div', { class: 'pane', 'data-pane': 'navigator' }, navigatorPanel(app));
  const extra = { history: histPane, navigator: navPane };
  const dockEl = h('div', { class: 'dock', 'data-testid': 'dock' });
  const state = { collapsed: {}, active: {}, width: 300 };
  const groups = {};
  for (const g of GROUPS) {
    const head = h('div', { class: 'dock-h', role: 'tablist' });
    const body = h('div', { class: 'dock-b' });
    const sec = h('section', { class: 'dock-s', 'data-dock': g.id }, head, body);
    const btns = {};
    for (const [id, label] of g.tabs) {
      btns[id] = h('button', { type: 'button', class: 'dock-t', role: 'tab', 'data-testid': 'dock-' + id, onclick: () => {
        if (activeOf(g) === id) state.collapsed[g.id] = !state.collapsed[g.id];
        else {
          state.active[g.id] = id;
          state.collapsed[g.id] = false;
        }
        apply();
        save();
      } }, label);
      head.append(btns[id]);
    }
    head.append(h('span', { class: 'dock-chev' }, icon('down', 13)));
    groups[g.id] = { g, sec, body, btns };
    dockEl.append(sec);
  }
  const activeOf = (g) => state.active[g.id] || g.tabs[0][0];
  const paneOf = (id) => extra[id] || sideTabs.find((t) => t.id === id)?.el;
  let docked = false;
  const apply = () => {
    for (const { g, sec, body, btns } of Object.values(groups)) {
      const col = !!state.collapsed[g.id];
      const act = activeOf(g);
      sec.classList.toggle('col', col);
      sec.style.flex = col ? '0 0 auto' : `${g.grow} 1 0`;
      for (const [id, b] of Object.entries(btns)) b.classList.toggle('on', id === act);
      if (docked) {
        for (const [id] of g.tabs) {
          const p = paneOf(id);
          if (!p) continue;
          if (p.parentElement !== body) body.append(p);
          p.style.display = id === act ? '' : 'none';
        }
      }
    }
    if (app.ui === 'laptop') document.body.style.setProperty('--side-w', state.width + 'px');
    app.emit('view');
  };
  const save = () => setSetting('dockState', state).catch(() => {});
  // مقبض تغيير العرض
  const handle = h('div', { class: 'side-resize', 'data-testid': 'side-resize', title: 'اسحب لتغيير عرض اللوحات' });
  side.append(handle);
  handle.addEventListener('pointerdown', (e) => {
    handle.setPointerCapture(e.pointerId);
    const x0 = e.clientX;
    const w0 = state.width;
    const mv = (ev) => {
      // اللوحات يسار الشاشة في الواجهة العربية: السحب يمينًا يوسّعها
      state.width = Math.max(220, Math.min(560, w0 + (ev.clientX - x0)));
      apply();
    };
    const up = () => {
      handle.removeEventListener('pointermove', mv);
      handle.removeEventListener('pointerup', up);
      save();
      app.viewport.resize();
    };
    handle.addEventListener('pointermove', mv);
    handle.addEventListener('pointerup', up);
  });
  app.on('ui', (mode) => {
    if (mode === 'laptop' && !docked) {
      docked = true;
      panes.parentElement.insertBefore(dockEl, panes);
      apply();
    } else if (mode !== 'laptop' && docked) {
      docked = false;
      for (const t of sideTabs) panes.append(t.el);
      dockEl.remove();
      document.body.style.removeProperty('--side-w');
      showSideTab('layers');
    }
  });
  app.showDock = (id) => {
    const grp = Object.values(groups).find((x) => x.g.tabs.some(([t]) => t === id));
    if (!grp) return;
    state.active[grp.g.id] = id;
    state.collapsed[grp.g.id] = false;
    apply();
  };
  return {
    async init() {
      Object.assign(state, (await getSetting('dockState', null)) || {});
      state.collapsed ||= {};
      state.active ||= {};
      apply();
    }
  };
}

// ---------------------------------------------------------------- التركيب
export function installLaptop(app, { top, side, stage, panes, sideTabs, showSideTab }) {
  registerNumeric(app);
  const shellEl = top.parentElement;
  const keys = installKeys(app);
  const menus = installMenubar(app, shellEl, top);
  installContextMenus(app, side);
  const tabs = projectTabs(app, stage);
  statusBar(app, shellEl);
  const dk = dock(app, { side, panes, sideTabs, showSideTab });
  app.openShortcuts = () => shortcutsDialog(app);
  return {
    async init() {
      await keys.init();
      menus.render();
      await dk.init();
      await tabs.init();
    }
  };
}
