// «لوحة» بنموذج «كلمة» (التصحيحات الموحّدة §2 و§8 و§10، والرسالة 4 البند 1):
// ثمانية تبويبات حسب نوع العمل. كل أداة أيقونة فقط، وأوامرها الفرعية (cmds) في قائمتها السياقية
// وفي صف صفحة العزل، لا على الشاشة الرئيسية.
//
// الأداة: { id, icon, label (كلمة واحدة), name و hint (للدليل فقط), key, need, iso, start, direct, menu, cmds }
//   iso: { tool, mode, layer: 'image' | 'none' | 'text' | 'style' }  تفتح صفحة العزل على الجوال
//   direct(app): أمر بلمسة واحدة.  menu: أوامر فقط، تظهر قائمة صغيرة بجانب الزر.
//   start(app): يعمل عند فتح الأداة (مثل إضافة طبقة الضبط).
// الأمر: { icon, label, run } أو slider { min, max, step, unit, get(app), set(app, v), hist } أو color { get, set }
//   أو choice { options, get, set } أو panel(app) => عنصر يُفتح في ورقة سفلية، و on(app) لحالة التفعيل.
import { toast, h, pickFiles, modal, promptDialog } from './dom.js';
import { importFiles, newDocDialog, projectsDialog } from './io.js';
import { duplicateLayer, deleteLayer, moveLayer, flattenImage, rasterizeLayer, mergeDown, groupLayer, ungroup, fitLayerToDoc } from '../core/ops.js';
import { layerBounds, BLEND_MODES, findLayer } from '../core/doc.js';
import { deepCloneKeepRasters, uid } from '../core/util.js';
import { canvasSizeDialog } from './tabs.js';
import { emojiGrid, myStickersGrid } from '../features/stickers.js';
import { VIEW_MODES } from '../tools/cut.js';
import { ENVELOPES } from '../tools/warp.js';

export const CATS = [
  // تبويب «صور» أُزيل من الشريط (8 ديسمبر): الإضافة من «+» في صف الطبقات. يبقى مخفيًا لصفحة الملصقات وقائمة اللابتوب
  { id: 'images', icon: 'images', label: 'صور', name: 'صور', hidden: true },
  { id: 'select', icon: 'cut', label: 'تحديد', name: 'تحديد وقص' },
  { id: 'adjust', icon: 'sunMoon', label: 'ضبط', name: 'ضبط' },
  { id: 'transform', icon: 'move3d', label: 'تحويل', name: 'تحويل' },
  { id: 'fx', icon: 'wandSparkles', label: 'مؤثرات', name: 'مؤثرات (fx)' },
  { id: 'harmony', icon: 'blend', label: 'انسجام', name: 'انسجام' },
  { id: 'repair', icon: 'bandage', label: 'إصلاح', name: 'إصلاح' },
  { id: 'text', icon: 'type', label: 'نص', name: 'نص' }
];

// ---------------------------------------------------------------- مساعدات
const sel = (app) => app.selected;
const img = (app) => (app.selected?.type === 'image' ? app.selected : null);
const txt = (app) => (app.selected?.type === 'image' && app.selected.text ? app.selected : null);
const adjL = (app) => (app.selected?.type === 'adjust' ? app.selected : null);
const redraw = (app) => app.viewport?.draw();

/** لماذا لا تعمل الأداة الآن (أو null) */
export function needOf(app, it) {
  const l = app.selected;
  switch (it.need) {
    case 'image': return l?.type === 'image' ? null : 'اختر صورة';
    case 'layer': return l ? null : 'اختر طبقة';
    case 'text': return l?.text ? null : 'اختر نصًّا';
    case 'style': return l && (l.type === 'image' || l.type === 'group') ? null : 'اختر صورة';
    default: return null;
  }
}

/** مقبض منزلق لخاصية في كائن (مع نقطة تراجع واحدة لكل سحبة) */
const prop = (icon, label, obj, key, min, max, { step = 1, unit = '', scale = 1, after } = {}) => ({
  icon, label, slider: {
    min, max, step, unit,
    get: (app) => { const o = obj(app); return o ? Math.round((o[key] ?? 0) * scale * 100) / 100 : 0; },
    set: (app, v) => { const o = obj(app); if (!o) return; o[key] = v / scale; after?.(app, o); }
  }
});
/** منزلق لإعداد أداة (بلا تاريخ) */
const tprop = (icon, label, tool, key, min, max, step = 1) => ({
  icon, label, slider: {
    min, max, step, hist: false,
    get: (app) => app.tools[tool]?.[key] ?? 0,
    set: (app, v) => { app.tools[tool][key] = v; redraw(app); }
  }
});
const setTool = (tool, key, v) => (app) => { app.tools[tool][key] = v; app.emit('tool-options'); redraw(app); };
const onIs = (tool, key, v) => (app) => app.tools[tool]?.[key] === v;

// ---------------------------------------------------------------- الأوامر العامة (البيت، والتحرير، والطبقة)
let clipboard = null;
function copyLayer(app) {
  const l = sel(app);
  if (!l) return toast('اختر طبقة');
  clipboard = deepCloneKeepRasters(l);
  toast('نُسخ');
}
function pasteLayer(app) {
  if (!clipboard) return toast('لا شيء منسوخ');
  const c = deepCloneKeepRasters(clipboard);
  const reid = (l) => { l.id = uid('ly'); l.children?.forEach(reid); };
  reid(c);
  if (c.x != null) { c.x += 20; c.y += 20; }
  app.addLayer(c, { label: 'لصق' });
}
export const hasClip = () => !!clipboard;

/** «+» (تعديلات 4 ديسمبر العامة): ملف = مدير الملفات بكل الصيغ، استوديو = معرض الصور (أحدث صور الجهاز) */
export async function addFromFile(app) {
  const files = await pickFiles({ accept: '*/*', multiple: true });
  if (!files.length) return;
  const zips = files.filter((f) => /\.zip$/i.test(f.name));
  const rest = files.filter((f) => !zips.includes(f));
  if (rest.length) await importFiles(app, rest);
  if (zips.length) await importFromPrograms(app, zips);
}
export async function addFromStudio(app) {
  const files = await pickFiles({ accept: 'image/*', multiple: true });
  if (files.length) await importFiles(app, files);
}
async function addFromDevice(app) {
  const files = await pickFiles({ accept: 'image/*,.psd,.lawha', multiple: true });
  if (files.length) await importFiles(app, files);
}
async function importFromPrograms(app, picked) {
  const files = picked || (await pickFiles({ accept: '.zip,.png,.webp,.lawha,application/zip', multiple: true }));
  if (!files.length) return;
  const { importLayersPackage } = await import('../features/exchange.js');
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) await importLayersPackage(app, f);
    else await importFiles(app, [f]);
  }
}
/** يبدّل صورة الطبقة ويُبقي مكانها وعرضها الظاهر */
async function replaceImage(app) {
  const l = img(app);
  if (!l) return toast('اختر صورة');
  const [f] = await pickFiles({ accept: 'image/*', multiple: false });
  if (!f) return;
  const { blobToCanvas } = await import('../core/canvas.js');
  const c = await blobToCanvas(f);
  const w0 = l.src.width * Math.abs(l.sx);
  app.edit('استبدال الصورة', () => {
    const k = w0 / c.width;
    l.src = c;
    l.sx = Math.sign(l.sx || 1) * k;
    l.sy = Math.sign(l.sy || 1) * k;
    l.mask = null;
    l.retouch = null;
    l.warp = null;
  });
}
function alignLayer(app, v) {
  const l = img(app);
  if (!l) return toast('اختر صورة');
  const d = app.doc;
  const b = layerBounds(l);
  app.edit('محاذاة', () => {
    if (v === 'ch') l.x += d.width / 2 - (b.x + b.w / 2);
    if (v === 'cv') l.y += d.height / 2 - (b.y + b.h / 2);
    if (v === 'r') l.x += d.width - (b.x + b.w);
    if (v === 'l') l.x -= b.x;
    if (v === 't') l.y -= b.y;
    if (v === 'b') l.y += d.height - (b.y + b.h);
  });
}
function arrange(app, how) {
  const l = sel(app);
  if (!l) return toast('اختر طبقة');
  if (how === 'up') return moveLayer(app, l.id, +1);
  if (how === 'down') return moveLayer(app, l.id, -1);
  const f = findLayer(app.doc, l.id);
  app.edit('ترتيب الطبقة', () => {
    f.list.splice(f.index, 1);
    if (how === 'top') f.list.push(l);
    else f.list.unshift(l);
  });
}

/** الأوامر العامة بمعرّفات ثابتة (القائمة النصية في اللابتوب، والاختصارات، والبيت) */
export function buildActions(app) {
  const A = (id, icon, label, run, key = '', group = 'عام') => ({ id, icon, label, run, key, group });
  return [
    A('home.new', 'newFile', 'جديد', () => newDocDialog(app), 'Ctrl+N', 'ملف'),
    A('home.open', 'open', 'فتح', () => projectsDialog(app), 'Ctrl+O', 'ملف'),
    A('home.save', 'save', 'حفظ', async () => { await app.saveNow(); toast('حُفظ'); }, 'Ctrl+S', 'ملف'),
    A('home.saveas', 'saveAll', 'حفظ باسم', () => app.saveAs?.(), 'Ctrl+Shift+S', 'ملف'),
    A('home.settings', 'settings', 'إعدادات', () => app.openSettings?.(), '', 'ملف'),
    A('home.exit', 'logOut', 'إنهاء', async () => { await app.saveNow(); app.emit('home'); }, '', 'ملف'),
    A('home.add', 'imagePlus', 'إضافة صورة', () => addFromDevice(app), 'Ctrl+I', 'ملف'),
    A('home.fromapps', 'fileInput', 'من برامجي', () => importFromPrograms(app), '', 'ملف'),
    A('home.assets', 'package', 'موادي', async () => (await import('../features/assets.js')).assetsDialog(app), '', 'ملف'),
    A('edit.undo', 'undo', 'تراجع', () => app.undo(), 'Ctrl+Z', 'تحرير'),
    A('edit.redo', 'redo', 'تقدّم', () => app.redo(), 'Ctrl+Y', 'تحرير'),
    A('edit.copy', 'copy', 'نسخ', () => copyLayer(app), 'Ctrl+C', 'تحرير'),
    A('edit.paste', 'paste', 'لصق', () => pasteLayer(app), 'Ctrl+V', 'تحرير'),
    A('edit.dup', 'copyPlus', 'تكرار', () => sel(app) ? duplicateLayer(app) : toast('اختر طبقة'), 'Ctrl+J', 'تحرير'),
    A('edit.del', 'trash', 'حذف', () => sel(app) ? deleteLayer(app) : toast('اختر طبقة'), 'Delete', 'تحرير'),
    A('edit.move', 'pointer', 'تحديد', () => app.setTool('move'), 'V', 'تحرير'),
    A('edit.hand', 'hand', 'يد', () => app.setTool('hand'), 'H', 'تحرير'),
    A('edit.fit', 'fit', 'ملاءمة', () => app.viewport.fit(), 'Ctrl+0', 'عرض'),
    A('edit.merge', 'merge', 'دمج للأسفل', () => sel(app) && mergeDown(app), 'Ctrl+E', 'طبقة'),
    A('edit.group', 'group', 'تجميع', () => { const l = sel(app); if (l) (l.type === 'group' ? ungroup(app) : groupLayer(app)); }, 'Ctrl+G', 'طبقة'),
    A('edit.flatten', 'squareStack', 'تسطيح الكل', () => flattenImage(app), '', 'طبقة'),
    A('edit.rasterize', 'layers2', 'تسطيح الطبقة', () => sel(app) && rasterizeLayer(app), '', 'طبقة'),
    A('edit.front', 'bringFront', 'للأمام', () => arrange(app, 'up'), 'Ctrl+]', 'طبقة'),
    A('edit.back', 'sendBack', 'للخلف', () => arrange(app, 'down'), 'Ctrl+[', 'طبقة'),
    A('edit.top', 'toTop', 'أعلى الكل', () => arrange(app, 'top'), 'Ctrl+Shift+]', 'طبقة'),
    A('edit.bottom', 'toBottom', 'أسفل الكل', () => arrange(app, 'bottom'), 'Ctrl+Shift+[', 'طبقة'),
    A('edit.canvas', 'scaling', 'حجم اللوحة', () => canvasSizeDialog(app), 'Ctrl+Alt+C', 'صورة'),
    A('edit.preview', 'play', 'معاينة', () => app.openPreview?.(), '', 'عرض')
  ];
}

// ---------------------------------------------------------------- أدوات التبويبات
export function buildCatalog(app) {
  // ---------- تحديد وقص ----------
  const cutT = () => app.tools.cut;
  // تبويب «تحديد» (8 ديسمبر): طبقة كاملة، أشكال، نقر، لون، مغناطيسي — ولكل منها تحديد جديد وإضافة وطرح
  const op = [
    { icon: 'selNew__SquareDashed', label: 'جديد', run: setTool('cut', 'op', 'new'), on: onIs('cut', 'op', 'new') },
    { icon: 'plus', label: 'إضافة', run: setTool('cut', 'op', 'add'), on: onIs('cut', 'op', 'add') },
    { icon: 'minus', label: 'طرح', run: setTool('cut', 'op', 'sub'), on: onIs('cut', 'op', 'sub') }
  ];
  const view = { icon: 'eye', label: 'عرض', run: (a) => { const t = cutT(); const i = VIEW_MODES.findIndex(([v]) => v === t.view); t.view = VIEW_MODES[(i + 1) % VIEW_MODES.length][0]; toast(VIEW_MODES.find(([v]) => v === t.view)[1]); redraw(a); } };
  // الدرجات: زيادتها أو تنقيصها تعيد حساب آخر تحديد بالنقر أو باللون مباشرة
  const tol = { icon: 'gauge', label: 'درجات', slider: { min: 1, max: 120, get: () => cutT().tolerance, set: (a, v) => { cutT().tolerance = v; cutT().recompute(); } } };
  const cut = (mode) => ({ need: 'image', iso: { tool: 'cut', mode }, start: () => { cutT().op = cutT().op || 'new'; cutT().last = null; } });
  const shapeMode = (icon, label, m) => ({ icon, label, run: setTool('cut', 'mode', m), on: onIs('cut', 'mode', m) });
  const select = [
    { id: 'layer', icon: 'selLayer', label: 'طبقة', name: 'تحديد طبقة كاملة', hint: 'المس طبقة فتُحدَّد كلها حسب شفافيتها، وأضف طبقة أخرى أو اطرحها', ...cut('layer'), cmds: [...op] },
    { id: 'shape', icon: 'marquee', label: 'شكل', name: 'تحديد بشكل هندسي', hint: 'مستطيل، بيضاوي، مثلث', key: 'M', ...cut('rect'),
      cmds: [shapeMode('square', 'مستطيل', 'rect'), shapeMode('circle', 'بيضاوي', 'ellipse'), shapeMode('triangle', 'مثلث', 'triangle'), ...op] },
    { id: 'click', icon: 'click', label: 'نقر', name: 'التحديد بالنقر', hint: 'المس مساحة ملونة فتُحدَّد المساحة المتصلة بلونها، وزد درجاتها أو أنقصها', key: 'W', ...cut('click'), cmds: [...op, tol] },
    { id: 'color', icon: 'selColor', label: 'لون', name: 'تحديد لون', hint: 'كل المساحات باللون نفسه داخل الصورة: المس اللون أو اختره، وزد درجاته أو أنقصها', ...cut('color'),
      cmds: [...op, tol, { icon: 'palette__Palette', label: 'اللون', color: { get: () => cutT().color, set: (a, c) => { const t = cutT(); if (t.last?.kind === 'color' && t.last.l === t.layer) { t.color = c; t.recompute(); } else t.selectColor(c); } } }] },
    { id: 'magnetic', icon: 'magnet', label: 'مغناطيس', name: 'التحديد المغناطيسي', hint: 'ارسم حلقة تقريبية حول العنصر فيلتصق التحديد بحدوده', key: 'L', ...cut('magnetic'), cmds: [...op, tol] },
    { id: 'mask', icon: 'mask', label: 'قناع', name: 'التحديد الحالي', hint: 'عكس، مسح، تعطيل، نسخ المحدد إلى طبقة، حفظ في مكتبتي، طريقة العرض', need: 'image', menu: true,
      cmds: [
        { icon: 'contrast__Rewind', label: 'عكس', run: (a) => a.tools.cut.invert() },
        { icon: 'reset', label: 'مسح', run: (a) => a.tools.cut.clearMask() },
        { icon: 'eyeOff', label: 'تعطيل', run: (a) => { const l = img(a); if (l?.mask) a.edit(l.maskOn ? 'تعطيل القناع' : 'تفعيل القناع', () => (l.maskOn = !l.maskOn)); } },
        { icon: 'copy', label: 'نسخ', run: (a) => a.tools.cut.extract() },
        { icon: 'library__Save', label: 'حفظ', run: async (a) => { const l = img(a); if (l) (await import('../features/library.js')).saveDialog(a, l); } },
        view
      ] }
  ];

  // ---------- ضبط ----------
  const P = (a) => adjL(a)?.params;
  // معايير الضبط: صفرها هو الأصل، فلمسة ثانية على المعيار تعيده إلى الصفر وأخرى تعيد قيمته (سامسونج)
  const ps = (icon, label, key, min = -100, max = 100, unit = '') => { const c = prop(icon, label, P, key, min, max, { unit }); c.slider.zero = 0; return c; };
  const panel = (label = 'إعدادات', icon = 'sliders') => ({ icon, label, panel: async (a) => { const l = adjL(a); if (!l) return null; const { EDITORS } = await import('../features/adjustments.js'); return EDITORS[l.kind]?.(a, l); } });
  const maskCmds = [
    { icon: 'paint', label: 'قناع', run: (a) => { a.tools.adjmask.op = 'add'; a.setTool('adjmask'); }, on: (a) => a.toolName === 'adjmask' && a.tools.adjmask.op === 'add' },
    { icon: 'erase', label: 'محو', run: (a) => { a.tools.adjmask.op = 'sub'; a.setTool('adjmask'); }, on: (a) => a.toolName === 'adjmask' && a.tools.adjmask.op === 'sub' },
    tprop('brush', 'حجم', 'adjmask', 'size', 10, 400)
  ];
  const adj = (id, kind, icon, label, name, hint, cmds, key) => ({
    id, icon, label, name, hint, key, iso: { tool: 'hand', layer: 'none' },
    start: async (a) => {
      const l = adjL(a);
      if (l?.kind === kind) return;
      const { addAdjustLayer } = await import('../features/adjustments.js');
      addAdjustLayer(a, kind);
    },
    cmds: [...cmds, ...maskCmds]
  });
  const adjust = [
    adj('brightness', 'brightness', 'sun', 'سطوع', 'السطوع والتباين', 'طبقة ضبط: السطوع والتباين', [ps('sun', 'سطوع', 'brightness'), ps('contrast__Contrast', 'تباين', 'contrast')]),
    adj('exposure', 'exposure', 'aperture', 'تعريض', 'التعريض', 'تفتيح الصورة أو تعتيمها كلها', [ps('aperture', 'تعريض', 'exposure')]),
    adj('shadows', 'shadowsHighlights', 'sunDim', 'ظلال', 'الظلال والإضاءات', 'رفع المناطق الداكنة أو خفض الفاتحة', [ps('moon__shadowsAdj', 'ظلال', 'shadows'), ps('sun__highlights', 'إضاءات', 'highlights')]),
    adj('clarity', 'clarity', 'focus', 'وضوح', 'الوضوح والحدة', 'تباين محلي وحدة للتفاصيل', [ps('focus', 'وضوح', 'clarity'), ps('crosshair__sharp', 'حدة', 'sharpness', 0, 100), ps('circle', 'قطر', 'radius', 4, 40)]),
    adj('vibrance', 'vibrance', 'droplet', 'تشبع', 'الحيوية والتشبع', 'تقوية الألوان الباهتة والتشبع', [ps('droplet__Droplets', 'حيوية', 'vibrance'), ps('palette__saturation', 'تشبع', 'saturation')]),
    adj('temp', 'temperature', 'thermometer', 'حرارة', 'حرارة اللون', 'بارد أو دافئ، والصبغة', [ps('thermometer', 'حرارة', 'temperature'), ps('pipette__Rainbow', 'صبغة', 'tint')]),
    adj('curves', 'curves', 'spline', 'منحنيات', 'المنحنيات', 'منحنى السطوع ولكل قناة لون', [panel('منحنى', 'sliders__ChartSpline')], 'Ctrl+M'),
    adj('levels', 'levels', 'levels', 'مستويات', 'المستويات', 'الأسود والأبيض والوسط', [panel('مستويات', 'sliders__ChartColumn')], 'Ctrl+L'),
    adj('bw', 'bw', 'contrast', 'رمادي', 'أبيض وأسود', 'تحويل رمادي بالتحكم في كل لون، مع صبغة', [
      ps('flame', 'أحمر', 'reds', -200, 300), ps('sun', 'أصفر', 'yellows', -200, 300), ps('feather', 'أخضر', 'greens', -200, 300),
      ps('droplet', 'سماوي', 'cyans', -200, 300), ps('waves', 'أزرق', 'blues', -200, 300), ps('palette', 'أرجواني', 'magentas', -200, 300),
      { icon: 'bucket__Rainbow', label: 'صبغة', run: (a) => { const p = P(a); if (p) a.edit('صبغة', () => (p.tintOn = !p.tintOn)); }, on: (a) => !!P(a)?.tintOn },
      { icon: 'pipette', label: 'لونها', color: { get: (a) => P(a)?.tintColor || '#b08850', set: (a, c) => { const p = P(a); if (p) { p.tintOn = true; p.tintColor = c; } } } },
      ps('gauge', 'قوتها', 'tintAmount', 0, 100)]),
    adj('hsl', 'hsl', 'palette', 'تدرج', 'التدرج والتشبع', 'تدوير الألوان والتشبع والإضاءة', [ps('palette', 'تدرج', 'hue', -180, 180), ps('droplet', 'تشبع', 'saturation'), ps('sun__Lightbulb', 'إضاءة', 'lightness')], 'Ctrl+U'),
    adj('balance', 'colorBalance', 'scale', 'توازن', 'توازن اللون', 'توازن الألوان في الظلال والوسط والإضاءات', [panel('توازن', 'sliders__Scale')]),
    adj('denoise', 'denoise', 'cloudFog', 'ضوضاء', 'تقليل الضوضاء', 'تنعيم الحبيبات مع حفظ الحواف', [ps('cloudFog', 'قوة', 'strength', 0, 100), ps('scan', 'تفاصيل', 'detail', 0, 100), ps('circle', 'قطر', 'radius', 1, 6)]),
    adj('gradmap', 'gradientMap', 'swatchBook', 'خريطة', 'خريطة التدرج', 'تلوين الصورة حسب سطوعها', [panel('ألوان', 'sliders__Palette')]),
    adj('lut', 'lut', 'film', 'LUT', 'مرشح LUT', 'ملف تدرج لوني ‎.cube من «موادي»', [panel('مرشح', 'sliders__filter3'), ps('gauge__SignalHigh', 'شدة', 'intensity', 0, 100)])
  ];

  // ---------- تحويل ----------
  const transform = [
    // 8 ديسمبر: التحجيم والتدوير والقلب في زوايا إطار الطبقة، والترتيب من صف الطبقات، والمحاذاة بالتحريك؛
    // يبقى هنا التشويه: بالزوايا والحدود، وبالدبابيس، والأشكال الجاهزة، ثم القص وحجم اللوحة
    { id: 'persp', icon: 'persp', label: 'منظور', name: 'منظور وتشويه بالزوايا والحدود', hint: 'اسحب زاوية، أو منتصف حد فتتحرك زاويتاه معًا', need: 'image', iso: { tool: 'warp', mode: 'perspective' },
      cmds: [{ icon: 'reset__RotateCcw', label: 'إلغاء', run: (a) => { const l = img(a); if (l) a.edit('إلغاء التشويه', () => (l.warp = null)); } }] },
    { id: 'puppet', icon: 'pin', label: 'دبابيس', name: 'تشويه بالدبابيس (Puppet)', hint: 'المس لوضع دبوس، واسحبه لثني العنصر', need: 'image', iso: { tool: 'warp', mode: 'puppet' },
      cmds: [{ icon: 'trash', label: 'حذف', run: (a) => a.tools.warp.deletePin() }, { icon: 'reset__X', label: 'إلغاء', run: (a) => { const l = img(a); if (l) a.edit('إلغاء التشويه', () => (l.warp = null)); } }] },
    { id: 'envelope', icon: 'wArch', label: 'أشكال', name: 'أشكال التشويه', hint: 'قوس، قنطرة، انتفاخ، ضغط، موجة، علم، ارتفاع، عدسة؛ والانحناء بالمنزلق أو بالسحب على الطبقة', need: 'image', iso: { tool: 'warp', mode: 'envelope' },
      start: (a) => { const l = img(a); if (l && l.warp?.kind !== 'envelope') { a.tools.warp.ensure(l); a.changed({ save: false, structure: false }); } },
      cmds: envelopeCmds() },
    { id: 'crop', icon: 'crop', label: 'قص', name: 'قص اللوحة', hint: 'اسحب مستطيلًا ثم ✓', key: 'C', iso: { tool: 'crop', layer: 'none' }, cmds: [] },
    { id: 'canvas', icon: 'scaling', label: 'لوحة', name: 'حجم اللوحة', hint: 'تغيير مقاس اللوحة دون تحجيم الطبقات', direct: (a) => canvasSizeDialog(a) }
  ];

  // ---------- مؤثرات ----------
  const fxTool = (id, icon, label, name) => ({
    id, icon, label, name, hint: name, need: 'style', iso: { tool: 'move', layer: 'style' },
    start: async (a) => { const m = await import('../features/layerstyle.js'); m.enableEffect(a, a.selected, id); },
    cmds: { lazy: async () => (await import('../features/layerstyle.js')).fxCmds(app, id) }
  });
  const fx = [
    { id: 'blending', icon: 'layers3', label: 'مزج', name: 'خيارات المزج', hint: 'نمط الدمج، الشفافية، شفافية التعبئة، المزج حسب السطوع', need: 'style', iso: { tool: 'move', layer: 'style' },
      start: async (a) => { const m = await import('../features/layerstyle.js'); m.enableEffect(a, a.selected, 'general'); },
      cmds: { lazy: async () => (await import('../features/layerstyle.js')).fxCmds(app, 'general') } },
    fxTool('dropShadow', 'copySlash', 'ظل', 'ظل خارجي (Drop Shadow)'),
    fxTool('innerShadow', 'circleDot', 'داخلي', 'ظل داخلي (Inner Shadow)'),
    fxTool('outerGlow', 'spotlight', 'توهج', 'توهج خارجي (Outer Glow)'),
    fxTool('innerGlow', 'lightbulb', 'إشعاع', 'توهج داخلي (Inner Glow)'),
    fxTool('bevel', 'gem', 'بروز', 'بروز ونقش (Bevel & Emboss)'),
    fxTool('satin', 'ribbon', 'لمعان', 'لمعان (Satin)'),
    fxTool('colorOverlay', 'bucket', 'تعبئة', 'تعبئة لونية (Color Overlay)'),
    fxTool('gradientOverlay', 'rainbow', 'تدرج', 'تدرج (Gradient Overlay)'),
    fxTool('patternOverlay', 'grid', 'ملمس', 'ملمس ونقش (Pattern Overlay)'),
    fxTool('stroke', 'square', 'حدود', 'حدود (Stroke)'),
    { id: 'fxstyle', icon: 'clipboard', label: 'نمط', name: 'نسخ المؤثرات ولصقها', hint: 'نسخ مؤثرات الطبقة، ولصقها على أخرى، أو مسحها', need: 'style', menu: true,
      cmds: [
        { icon: 'copy', label: 'نسخ', run: (a) => a.layerStyle?.copy() },
        { icon: 'paste', label: 'لصق', run: (a) => a.layerStyle?.paste() },
        { icon: 'reset', label: 'مسح', run: (a) => a.layerStyle?.clear() }
      ] }
  ];

  // ---------- انسجام ----------
  const H = (fn) => async (a) => { const l = img(a); if (!l) return; const m = await import('../features/harmony.js'); return fn(m, a, l); };
  const FX = (a) => img(a)?.fx;
  const light = (a) => { const d = a.doc; if (!d.light) d.light = { angle: -135, elevation: 40 }; return d.light; };
  const lightCmds = [
    prop('sunrise', 'زاوية', (a) => light(a), 'angle', -180, 180, { unit: '°', after: (a) => a.renderer.invalidate?.() }),
    prop('sunset', 'ارتفاع', (a) => light(a), 'elevation', 5, 90, { unit: '°', after: (a) => a.renderer.invalidate?.() })
  ];
  const harmIso = { tool: 'harmony' };
  const shadowPanel = { icon: 'sliders', label: 'إعدادات', panel: async (a) => { const l = a.selected; if (l?.type !== 'shadow') return null; const m = await import('../features/harmony.js'); return m.shadowBody(a, l); } };
  const harmony = [
    { id: 'match', icon: 'pipette', label: 'ألوان', name: 'مطابقة الألوان', hint: 'تقريب ألوان العنصر من الخلفية', need: 'image', iso: harmIso,
      start: H((m, a, l) => { if (!l.fx.colorMatch) return m.matchColor(a, l, 0.8); }),
      cmds: [
        prop('gauge', 'قوة', (a) => FX(a)?.colorMatch, 'strength', 0, 100, { scale: 100, unit: '٪' }),
        { icon: 'sun__Lightbulb', label: 'إضاءة', run: (a) => { const cm = FX(a)?.colorMatch; if (cm) a.edit('مطابقة الإضاءة فقط', () => (cm.lumOnly = !cm.lumOnly)); }, on: (a) => !!FX(a)?.colorMatch?.lumOnly },
        { icon: 'x', label: 'إلغاء', run: (a) => { const f = FX(a); if (f?.colorMatch) a.edit('إلغاء المطابقة', () => (f.colorMatch = null)); } }
      ] },
    { id: 'light', icon: 'sunDir', label: 'اتجاه', name: 'اتجاه الضوء', hint: 'اتجاه واحد للضوء في اللوحة كلها، تتبعه الإضاءة والظلال', iso: { tool: 'harmony', layer: 'none' }, cmds: lightCmds },
    { id: 'shade', icon: 'haze', label: 'إضاءة', name: 'إضاءة وتظليل', hint: 'إضاءة العنصر حسب اتجاه الضوء', need: 'image', iso: harmIso,
      start: (a) => { const f = FX(a); if (f && !f.light) a.edit('إضاءة العنصر', () => (f.light = { strength: 45, wrap: 50 })); },
      cmds: [prop('gauge', 'قوة', (a) => FX(a)?.light, 'strength', 0, 100, { unit: '٪' }), prop('waves', 'انتشار', (a) => FX(a)?.light, 'wrap', 0, 100, { unit: '٪' }), ...lightCmds,
        { icon: 'x__Eraser', label: 'إزالة', run: (a) => { const f = FX(a); if (f?.light) a.edit('إزالة الإضاءة', () => (f.light = null)); } }] },
    { id: 'contact', icon: 'footprints', label: 'تلامس', name: 'ظل التلامس', hint: 'ظل ناعم تحت العنصر حيث يلامس الأرض', need: 'image', iso: harmIso,
      start: H((m, a, l) => m.addShadow(a, l, 'contact')), cmds: [shadowPanel] },
    { id: 'cast', icon: 'moon', label: 'مُلقى', name: 'الظل المُلقى', hint: 'ظل يتبع اتجاه الضوء', need: 'image', iso: harmIso,
      start: H((m, a, l) => m.addShadow(a, l, 'cast')), cmds: [shadowPanel, ...lightCmds] },
    { id: 'wrap', icon: 'sunMedium', label: 'التفاف', name: 'التفاف الضوء', hint: 'ضوء الخلفية يلتف على حواف العنصر', need: 'image', iso: harmIso,
      start: (a) => { const f = FX(a); if (f && !f.lightWrap) a.edit('التفاف الضوء', () => (f.lightWrap = { width: 12, strength: 60 })); },
      cmds: [prop('circle__MoveHorizontal', 'عرض', (a) => FX(a)?.lightWrap, 'width', 1, 60), prop('gauge', 'قوة', (a) => FX(a)?.lightWrap, 'strength', 0, 100, { unit: '٪' }),
        { icon: 'x__Eraser', label: 'إزالة', run: (a) => { const f = FX(a); if (f?.lightWrap) a.edit('إزالة التفاف الضوء', () => (f.lightWrap = null)); } }] },
    { id: 'sharp', icon: 'glasses', label: 'بُعد', name: 'الحدة والبعد', hint: 'ضبابية البعد، ومطابقة حدة الخلفية', need: 'image', iso: harmIso,
      cmds: [prop('glasses__Droplet', 'ضبابية', FX, 'blur', 0, 30, { step: 0.1 }), { icon: 'focus', label: 'طابق', run: H((m, a, l) => { const v = m.matchSharpness(a, l); if (v) toast(v + ' px'); }) }] },
    { id: 'grain', icon: 'scan', label: 'حبيبات', name: 'حبيبات موحدة', hint: 'حبيبات واحدة للوحة كلها', iso: { tool: 'hand', layer: 'none' },
      start: async (a) => { if (a.selected?.type === 'adjust' && a.selected.kind === 'grain') return; (await import('../features/harmony.js')).addGrain(a); },
      cmds: [ps('scan', 'كمية', 'amount', 0, 100), ps('circle__Scaling', 'حجم', 'size', 0.5, 4), { icon: 'contrast', label: 'رمادي', run: (a) => { const p = P(a); if (p) a.edit('حبيبات', () => (p.mono = !p.mono)); }, on: (a) => !!P(a)?.mono }] }
  ];

  // ---------- إصلاح ----------
  const rep = (mode) => ({ need: 'image', iso: { tool: 'retouch', mode } });
  const size = tprop('brush', 'حجم', 'retouch', 'size', 4, 300);
  const src = { icon: 'crosshair', label: 'مصدر', run: (a) => { const t = a.tools.retouch; t.picking = !t.picking; a.emit('tool-options'); if (t.picking) toast('المس المصدر'); }, on: (a) => !!a.tools.retouch.picking };
  const clear = { icon: 'reset', label: 'مسح', run: (a) => a.tools.retouch.clearRetouch() };
  const repair = [
    { id: 'spot', icon: 'ai', label: 'لمسة', name: 'إصلاح بلمسة', hint: 'مرّر على العيب فيُملأ من محيطه', key: 'J', ...rep('spot'), cmds: [size, clear] },
    { id: 'heal', icon: 'pill', label: 'ترميم', name: 'فرشاة الترميم (Healing)', hint: 'حدد المصدر ثم ارسم', ...rep('heal'), cmds: [src, size, clear] },
    { id: 'clone', icon: 'stamp', label: 'ختم', name: 'الختم (Clone)', hint: 'نسخ مباشر من المصدر', key: 'S', ...rep('clone'), cmds: [src, size, clear] },
    { id: 'remove', icon: 'ban', label: 'إزالة', name: 'إزالة عنصر', hint: 'ارسم حول العنصر فيختفي ويُملأ مكانه', ...rep('remove'), cmds: [clear] },
    { id: 'extend', icon: 'puzzle', label: 'إكمال', name: 'إكمال جزء مقطوع', hint: 'وسّع حدود الطبقة ثم ارسم مكان الجزء الناقص', ...rep('extend'),
      cmds: [{ icon: 'expand', label: 'توسيع', run: (a) => a.tools.retouch.extendLayer() }, size, clear] },
    { id: 'gen', icon: 'magic', label: 'توليد', name: 'توليد بالذكاء الاصطناعي', hint: 'خدمة خارجية بمفتاحك', iso: { tool: 'generate', layer: 'none' }, cmds: [{ icon: 'lock', label: 'مفتاح', run: async () => (await import('../features/exchange.js')).genSettingsDialog() }] }
  ];

  // ---------- نص ----------
  const T = (a) => txt(a)?.text;
  const reText = async (a) => { const l = txt(a); if (!l) return; const m = await import('../features/assets.js'); m.rerender(l); };
  const tset = (label, k, v) => async (a) => { const l = txt(a); if (!l) return; const m = await import('../features/assets.js'); a.edit(label, () => { l.text[k] = typeof v === 'function' ? v(l.text[k]) : v; m.rerender(l); }); };
  const tslider = (icon, label, k, min, max) => ({ icon, label, slider: { min, max, get: (a) => T(a)?.[k] ?? 0, set: (a, v) => { const t = T(a); if (t) { t[k] = v; reText(a); } }, sync: true } });
  const tcolor = (icon, label, k) => ({ icon, label, color: { get: (a) => T(a)?.[k] || '#ffffff', set: (a, c) => { const t = T(a); if (t) { t[k] = c; reText(a); } }, sync: true } });
  const text = [
    // صفحة النص (على طريقة VivaVideo): كل إعدادات النص في صفحة واحدة لا يظهر فيها غيرها
    { id: 'write', icon: 'pen', label: 'كتابة', name: 'صفحة النص', hint: 'نص جديد أو تعديل المحدد، مع خطه وحجمه ولونه وحدوده في صفحة واحدة', key: 'T',
      iso: { tool: 'move', layer: 'none' },
      start: async (a) => { if (!txt(a)) await a.newText?.(); },
      cmds: [
        { icon: 'plus__FilePlus', label: 'جديد', run: (a) => a.newText?.() },
        { icon: 'textCursor', label: 'تعديل', run: (a) => (txt(a) ? a.editText?.(txt(a)) : toast('اختر نصًّا')) },
        { icon: 'caseSensitive', label: 'خط', run: (a) => (txt(a) ? fontPicker(a) : toast('اختر نصًّا')) },
        tslider('textSize__ALargeSmall', 'حجم', 'size', 8, 600),
        tcolor('typeFill', 'لون', 'color'),
        tslider('typeOutline__Square', 'حدود', 'stroke', 0, 30),
        tcolor('pipette', 'لونها', 'strokeColor'),
        { icon: 'textAlign', label: 'محاذاة', choice: { options: [['right', 'يمين'], ['center', 'وسط'], ['left', 'يسار']], get: (a) => T(a)?.align || 'center', set: (a, v) => { const t = T(a); if (t) { t.align = v; reText(a); } } } },
        { icon: 'bold', label: 'عريض', run: tset('عريض', 'bold', (v) => !v), on: (a) => !!T(a)?.bold }
      ] },
    { id: 'font', icon: 'caseSensitive', label: 'خط', name: 'الخط', hint: 'الخطوط المدمجة وخطوطك', need: 'text', direct: (a) => fontPicker(a) },
    { id: 'tsize', icon: 'textSize__ALargeSmall', label: 'حجم', name: 'حجم النص', hint: 'حجم النص', need: 'text', iso: { tool: 'move', layer: 'text' }, cmds: [tslider('textSize__ALargeSmall', 'حجم', 'size', 8, 600)] },
    { id: 'tcolor', icon: 'typeFill', label: 'لون', name: 'لون النص', hint: 'لون النص بالمنزلقات الثلاثة', need: 'text', iso: { tool: 'move', layer: 'text' }, cmds: [tcolor('typeFill', 'لون', 'color')] },
    { id: 'tstroke', icon: 'typeOutline__Square', label: 'حدود', name: 'حدود النص', hint: 'لون حد النص وسماكته', need: 'text', iso: { tool: 'move', layer: 'text' },
      cmds: [tslider('typeOutline', 'سماكة', 'stroke', 0, 30), tcolor('pipette', 'لون', 'strokeColor')] },
    { id: 'talign', icon: 'textAlign', label: 'محاذاة', name: 'محاذاة النص', hint: 'يمين، وسط، يسار', need: 'text', menu: true,
      cmds: [['alR', 'يمين', 'right'], ['alCV', 'وسط', 'center'], ['alL', 'يسار', 'left']].map(([icon, label, v]) => ({ icon, label, run: tset('محاذاة النص', 'align', v) })) },
    { id: 'tbold', icon: 'bold', label: 'عريض', name: 'خط عريض', hint: 'عريض أو عادي', need: 'text', direct: tset('عريض', 'bold', (v) => !v), on: (a) => !!T(a)?.bold }
  ];

  // ---------- صور ----------
  const images = [
    { id: 'add', icon: 'imagePlus', label: 'إضافة', name: 'إضافة صورة', hint: 'من الجهاز (صورة أو PSD أو مشروع)، أو من برامجي، أو من العناصر', key: 'Ctrl+I', menu: true,
      cmds: [
        { icon: 'phone', label: 'جهاز', run: (a) => addFromDevice(a) },
        { icon: 'fileInput', label: 'برامجي', run: (a) => importFromPrograms(a) },
        { icon: 'library', label: 'عناصر', run: (a) => a.showPanel('library') }
      ] },
    // صفحة الملصقات: رموز تعبيرية وملصقاتي، لمسة تضيف
    { id: 'sticker', icon: 'sticker', label: 'ملصق', name: 'الملصقات', hint: 'رموز تعبيرية وملصقاتك: لمسة تضيف، والإصبعان يكبّران ويديران', iso: { tool: 'move', layer: 'none' },
      cmds: [
        { icon: 'smile', label: 'وجوه', el: (a) => emojiGrid(a, 'faces') },
        { icon: 'heart', label: 'قلوب', el: (a) => emojiGrid(a, 'hearts') },
        { icon: 'leaf', label: 'طبيعة', el: (a) => emojiGrid(a, 'nature') },
        { icon: 'party', label: 'مناسبات', el: (a) => emojiGrid(a, 'party') },
        { icon: 'library', label: 'ملصقاتي', el: (a) => myStickersGrid(a) }
      ] },
    { id: 'replace', icon: 'replace', label: 'استبدال', name: 'استبدال الصورة', hint: 'صورة أخرى في المكان والعرض نفسيهما', need: 'image', direct: (a) => replaceImage(a) },
    { id: 'dup', icon: 'copyPlus', label: 'تكرار', name: 'تكرار الطبقة', hint: 'نسخة من الطبقة فوقها', key: 'Ctrl+J', need: 'layer', direct: (a) => duplicateLayer(a) },
    { id: 'assets', icon: 'package', label: 'مواد', name: 'موادي', hint: 'خطوطي ومرشحاتي وملصقاتي: إضافة وحذف', direct: async (a) => (await import('../features/assets.js')).assetsDialog(a) },
    { id: 'flatten', icon: 'squareStack', label: 'تسطيح', name: 'تسطيح اللوحة', hint: 'كل الطبقات في طبقة واحدة', direct: (a) => flattenImage(a) }
  ];

  return { images, select, adjust, transform, fx, harmony, repair, text };
}

/** أوامر أشكال التشويه: أيقونة لكل شكل في صف واحد، ومنزلق الانحناء (لمسة ثانية تعيده إلى الصفر) */
function envelopeCmds() {
  const W = (a) => { const l = a.selected; return l?.warp?.kind === 'envelope' ? l.warp : null; };
  const styles = ENVELOPES.map(([id, label, icon]) => ({ icon, label, run: (a) => { const l = a.selected; if (!l || l.type !== 'image') return; a.edit(label, () => { l.warp = { kind: 'envelope', style: id, bend: W(a)?.bend ?? 50 }; }); a.tools.warp.style = id; }, on: (a) => W(a)?.style === id }));
  const bend = { icon: 'gauge', label: 'انحناء', slider: { min: -100, max: 100, zero: 0, get: (a) => W(a)?.bend ?? 0, set: (a, v) => { const w = W(a); if (w) w.bend = v; } } };
  return [bend, ...styles];
}

/** أوامر الأداة (قد تكون محمّلة لاحقًا) */
export async function cmdsOf(it) {
  if (!it.cmds) return [];
  if (Array.isArray(it.cmds)) return it.cmds;
  if (!it._cmds) it._cmds = await it.cmds.lazy();
  return it._cmds;
}
export const cmdsNow = (it) => (Array.isArray(it.cmds) ? it.cmds : it._cmds || []);

// ---------------------------------------------------------------- اختيار الخط
async function fontPicker(app) {
  const l = txt(app);
  if (!l) return;
  const m = await import('../features/assets.js');
  const fonts = await m.fontOptions();
  const list = h('div', { class: 'fontlist', 'data-testid': 'font-list' });
  const body = h('div', {}, list);
  for (const [f, label] of fonts) {
    list.append(h('button', { type: 'button', class: 'fontrow' + (f === l.text.font ? ' on' : ''), style: { fontFamily: `"${f}", Tajawal` }, 'data-font': f, onclick: async () => {
      body.closeModal(null);
      await m.ensureFont({ ...l.text, font: f });
      app.edit('الخط', () => { l.text.font = f; m.rerender(l); });
    } }, label));
  }
  list.append(h('button', { type: 'button', class: 'fontrow add', onclick: () => { body.closeModal(null); m.assetsDialog(app); } }, '+'));
  modal('خط', body, [], { sheet: true, testid: 'font-picker' });
}

export { promptDialog };
