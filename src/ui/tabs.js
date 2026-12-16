// التبويبات الرئيسية الثمانية وأدوات كل تبويب (الإصدار 2، القسم 3 و4 من مواصفات «لوحة»).
// نفس السجل تستعمله الواجهات الثلاث: الجوال (شريط سفلي)، والتابلت (أعلى + عمود جانبي)، واللابتوب.
import { toast, modal, h, selectBox, promptDialog } from './dom.js';
import { importDialog, exportDialog, projectsDialog, saveProjectFile, newDocDialog, importFiles } from './io.js';
import { duplicateLayer, deleteLayer, moveLayer, flattenImage, rasterizeLayer, mergeDown, groupLayer, ungroup } from '../core/ops.js';
import { layerBounds } from '../core/doc.js';
import { deepCloneKeepRasters, uid } from '../core/util.js';
import { pickFiles } from './dom.js';

let clipboard = null;

const needLayer = (app, types = ['image']) => {
  const l = app.selected;
  if (!l || (types && !types.includes(l.type))) {
    toast(types?.includes('image') ? 'اختر طبقة صورة أولًا من شريط الطبقات' : 'اختر طبقة أولًا', { kind: 'warn' });
    return null;
  }
  return l;
};

function copyLayer(app) {
  const l = needLayer(app, null);
  if (!l) return;
  clipboard = deepCloneKeepRasters(l);
  toast('نُسخت الطبقة');
}
function pasteLayer(app) {
  if (!clipboard) return toast('لا شيء منسوخ بعد', { kind: 'warn' });
  const c = deepCloneKeepRasters(clipboard);
  const reid = (l) => {
    l.id = uid('ly');
    l.children?.forEach(reid);
  };
  reid(c);
  if (c.x != null) {
    c.x += 20;
    c.y += 20;
  }
  app.addLayer(c, { label: 'لصق' });
}
function alignDialog(app) {
  const l = needLayer(app, ['image']);
  if (!l) return;
  const d = app.doc;
  const b = layerBounds(l);
  const set = (label, fn) => app.edit(label, fn);
  const opts = [
    ['center', 'توسيط في اللوحة'],
    ['hcenter', 'توسيط أفقي'],
    ['vcenter', 'توسيط رأسي'],
    ['right', 'محاذاة لليمين'],
    ['left', 'محاذاة لليسار'],
    ['top', 'محاذاة للأعلى'],
    ['bottom', 'محاذاة للأسفل']
  ];
  const list = h('div', { class: 'menu-list' });
  const body = h('div', {}, list);
  for (const [v, t] of opts) {
    list.append(h('button', { class: 'menu-item', type: 'button', 'data-testid': 'align-' + v, onclick: () => {
      body.closeModal(null);
      set('محاذاة', () => {
        if (v === 'center' || v === 'hcenter') l.x += d.width / 2 - (b.x + b.w / 2);
        if (v === 'center' || v === 'vcenter') l.y += d.height / 2 - (b.y + b.h / 2);
        if (v === 'right') l.x += d.width - (b.x + b.w);
        if (v === 'left') l.x -= b.x;
        if (v === 'top') l.y -= b.y;
        if (v === 'bottom') l.y += d.height - (b.y + b.h);
      });
    } }, t));
  }
  modal('محاذاة مع اللوحة', body, []);
}
export async function canvasSizeDialog(app) {
  const d = app.doc;
  const w = h('input', { type: 'number', class: 'text num', value: d.width, min: 16, max: app.maxSide, 'data-testid': 'cs-w' });
  const hh = h('input', { type: 'number', class: 'text num', value: d.height, min: 16, max: app.maxSide, 'data-testid': 'cs-h' });
  let anchor = 'c';
  const body = h('div', { class: 'form' },
    h('div', { class: 'row' }, h('span', {}, 'العرض'), w, h('span', {}, 'الارتفاع'), hh),
    selectBox([['c', 'من الوسط'], ['tl', 'من الأعلى يمينًا'], ['br', 'من الأسفل يسارًا']], anchor, (v) => (anchor = v), { label: 'اتجاه التوسيع' }),
    h('p', { class: 'hint' }, 'يغيّر مقاس اللوحة دون تكبير الطبقات أو تصغيرها.'));
  const ok = await modal('حجم اللوحة', body, [{ label: 'إلغاء', value: false }, { label: 'تطبيق', value: true, primary: true, testid: 'cs-ok' }]);
  if (!ok) return;
  const W = Math.min(app.maxSide, Math.max(16, +w.value | 0));
  const H = Math.min(app.maxSide, Math.max(16, +hh.value | 0));
  // في الواجهة العربية «الأعلى يمينًا» يعني أن الزيادة تذهب لليسار والأسفل
  const dx = anchor === 'c' ? (W - d.width) / 2 : anchor === 'tl' ? W - d.width : 0;
  const dy = anchor === 'c' ? (H - d.height) / 2 : anchor === 'tl' ? 0 : H - d.height;
  resizeCanvas(app, W, H, dx, dy, 'حجم اللوحة');
}
export function resizeCanvas(app, W, H, dx, dy, label) {
  app.edit(label, (doc) => {
    const shift = (list) => {
      for (const l of list) {
        if (l.x != null) {
          l.x += dx;
          l.y += dy;
        }
        if (l.children) shift(l.children);
        if (l.type === 'adjust' && l.mask) l.mask = null; // قناع التعديل بمقاس اللوحة القديم
      }
    };
    shift(doc.layers);
    doc.width = W;
    doc.height = H;
    doc.untouched = false;
  });
  app.renderer.invalidate?.();
  app.updatePreviewScale();
  app.emit('doc');
  app.emit('fit');
}
async function importFromPrograms(app) {
  const files = await pickFiles({ accept: '.zip,.png,.webp,.lawha,application/zip', multiple: true });
  if (!files.length) return;
  const { importLayersPackage } = await import('../features/exchange.js');
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) await importLayersPackage(app, f);
    else await importFiles(app, [f]);
  }
}
async function exitApp(app) {
  await app.saveNow();
  app.emit('home');
}

/** يبني سجل التبويبات. كل أداة: { id, icon, label, tip, key, run(app) } أو { iso: {tool, mode, sections} } */
export function buildTabs(app) {
  const fx = (id) => {
    const l = needLayer(app, ['image', 'group']);
    if (l) app.openBlending?.(l, id);
  };
  const T = (tool, mode) => () => {
    if (mode && app.tools[tool]) {
      if (app.tools[tool].setMode) app.tools[tool].setMode(mode);
      else app.tools[tool].mode = mode;
    }
    app.setTool(tool);
    app.emit('tool-options');
  };
  const cut = (mode, after) => ({ tool: 'cut', mode, sections: ['refine', 'library'], after });
  const adj = (kind) => ({ run: async () => {
    const { addAdjustLayer } = await import('../features/adjustments.js');
    addAdjustLayer(app, kind);
  }, iso: { tool: 'move', sections: ['adjust', 'adjmask', 'grain'], layer: 'selected' } });
  const harm = (fn, label) => ({ iso: { tool: 'harmony', sections: ['harmony', 'shadow', 'grain'] }, run: fn, label });
  const rep = (mode) => ({ iso: { tool: 'retouch', mode, sections: ['repair'] } });

  return [
    { id: 'home', icon: 'home', label: 'الرئيسية', items: [
      { id: 'new', icon: 'newFile', label: 'جديد', tip: 'حفظ الحالي وفتح لوحة جديدة', key: 'Ctrl+N', run: () => newDocDialog(app) },
      { id: 'open', icon: 'open', label: 'فتح', tip: 'فتح مشروع محفوظ', key: 'Ctrl+O', run: () => projectsDialog(app) },
      { id: 'save', icon: 'save', label: 'حفظ', tip: 'حفظ المشروع الآن (الحفظ تلقائي أيضًا)', key: 'Ctrl+S', run: async () => { await app.saveNow(); toast('حُفظ المشروع'); } },
      { id: 'saveas', icon: 'package', label: 'حفظ باسم', tip: 'حفظ نسخة بملف مشروع ‎.lawha على الجهاز', key: 'Ctrl+Shift+S', run: () => saveProjectFile(app) },
      { id: 'import', icon: 'import', label: 'استيراد', tip: 'استيراد صورة أو PSD أو مشروع من الجهاز', key: 'Ctrl+I', run: () => importDialog(app) },
      { id: 'import-prog', icon: 'download', label: 'من برامجي', tip: 'استيراد حزمة طبقات من برامجي الأخرى', run: () => importFromPrograms(app) },
      { id: 'export', icon: 'export', label: 'تصدير', tip: 'تصدير JPG أو PNG شفاف أو WebP أو PSD بطبقات', key: 'Ctrl+E', run: () => exportDialog(app) },
      { id: 'export-prog', icon: 'film', label: 'إلى برامجي', tip: 'إرسال الطبقات منفصلة إلى «حركة» أو «مشهد»', run: async () => {
        const { exportLayersPackage } = await import('../features/exchange.js');
        const { downloadBlob } = await import('./dom.js');
        downloadBlob(await exportLayersPackage(app), `${app.doc.name || 'لوحة'}-طبقات.zip`);
        toast('حُفظت حزمة الطبقات. افتحها من «حركة» أو «مشهد» ← استيراد من برامجي.');
      } },
      { id: 'library', icon: 'library', label: 'العناصر', tip: 'مكتبة العناصر المقصوصة', run: () => app.showPanel('library') },
      { id: 'assets', icon: 'sticker', label: 'موادي', tip: 'خطوطي ومرشحاتي وملصقاتي', run: async () => (await import('../features/assets.js')).assetsDialog(app) },
      { id: 'guide', icon: 'guide', label: 'دليل الأدوات', tip: 'كل تبويب وأدواته ووظيفة كل أداة واختصارها', key: 'F1', run: () => app.openGuide?.() },
      { id: 'settings', icon: 'settings', label: 'الإعدادات', tip: 'الواجهة والسمة والقلم والاختصارات', run: () => app.openSettings?.() },
      { id: 'exit', icon: 'x', label: 'إنهاء', tip: 'حفظ المشروع والعودة إلى الشاشة الأم', run: () => exitApp(app) }
    ] },
    { id: 'edit', icon: 'wrench', label: 'تعديل', items: [
      { id: 'move', icon: 'move', label: 'تحديد ونقل', tip: 'تحريك الطبقة وتكبيرها وتدويرها', key: 'V', run: T('move') },
      { id: 'hand', icon: 'hand', label: 'تحريك اللوحة', tip: 'تحريك العرض دون تعديل', key: 'H', run: T('hand') },
      { id: 'undo', icon: 'undo', label: 'تراجع', key: 'Ctrl+Z', run: () => app.undo() },
      { id: 'redo', icon: 'redo', label: 'تقدّم', key: 'Ctrl+Y', run: () => app.redo() },
      { id: 'copy', icon: 'copy', label: 'نسخ', key: 'Ctrl+C', run: () => copyLayer(app) },
      { id: 'paste', icon: 'clipboard', label: 'لصق', key: 'Ctrl+V', run: () => pasteLayer(app) },
      { id: 'dup', icon: 'layers2', label: 'تكرار', key: 'Ctrl+J', run: () => duplicateLayer(app) },
      { id: 'del', icon: 'trash', label: 'حذف', key: 'Delete', run: () => needLayer(app, null) && deleteLayer(app) },
      { id: 'fliph', icon: 'flip', label: 'قلب أفقي', run: () => { const l = needLayer(app); if (l) app.edit('قلب أفقي', () => (l.sx = -l.sx)); } },
      { id: 'flipv', icon: 'flipV', label: 'قلب رأسي', run: () => { const l = needLayer(app); if (l) app.edit('قلب رأسي', () => (l.sy = -l.sy)); } },
      { id: 'front', icon: 'bringFront', label: 'للأمام', tip: 'تقديم الطبقة خطوة', key: 'Ctrl+]', run: () => needLayer(app, null) && moveLayer(app, app.doc.selectedId, +1) },
      { id: 'back', icon: 'sendBack', label: 'للخلف', tip: 'إرجاع الطبقة خطوة', key: 'Ctrl+[', run: () => needLayer(app, null) && moveLayer(app, app.doc.selectedId, -1) },
      { id: 'align', icon: 'align', label: 'محاذاة', tip: 'محاذاة الطبقة مع اللوحة', run: () => alignDialog(app) },
      { id: 'persp', icon: 'grid', label: 'تحويل حر', tip: 'تحويل حر ومنظور: اسحب الزوايا الأربع', key: 'Ctrl+T', iso: { tool: 'warp', mode: 'perspective', sections: ['repair'] } },
      { id: 'puppet', icon: 'pin', label: 'دبابيس', tip: 'تشويه بالدبابيس (Puppet): ثني العنصر بنعومة', iso: { tool: 'warp', mode: 'puppet', sections: ['repair'] } },
      { id: 'crop', icon: 'crop', label: 'قص اللوحة', tip: 'اسحب مستطيلًا ثم اعتمد', key: 'C', iso: { tool: 'crop', layer: 'none', sections: [] } },
      { id: 'canvas', icon: 'scaling', label: 'حجم اللوحة', run: () => canvasSizeDialog(app) },
      { id: 'fit', icon: 'fit', label: 'ملاءمة', tip: 'ملاءمة اللوحة للشاشة', key: 'Ctrl+0', run: () => app.viewport.fit() },
      { id: 'merge', icon: 'merge', label: 'دمج للأسفل', key: 'Ctrl+E', run: () => needLayer(app, null) && mergeDown(app) },
      { id: 'group', icon: 'group', label: 'تجميع', key: 'Ctrl+G', run: () => { const l = needLayer(app, null); if (l) (l.type === 'group' ? ungroup(app) : groupLayer(app)); } },
      { id: 'flatten', icon: 'image', label: 'تسطيح', tip: 'تسطيح اللوحة كلها في طبقة واحدة', run: () => flattenImage(app) }
    ] },
    { id: 'select', icon: 'cut', label: 'تحديد وقص', items: [
      { id: 'subject', icon: 'ai', label: 'العنصر الرئيسي', tip: 'قص تلقائي بالذكاء الاصطناعي', iso: cut('brush', () => app.tools.cut.runSubject()) },
      { id: 'removebg', icon: 'eraser', label: 'حذف الخلفية', tip: 'بضغطة واحدة: يُبقي العنصر الرئيسي ويحذف الباقي', run: async () => { if (needLayer(app)) await app.tools.cut.runSubject(); } },
      { id: 'click', icon: 'click', label: 'بالنقر', tip: 'المس منطقة فتُحدَّد حسب تقارب الألوان', key: 'W', iso: cut('click') },
      { id: 'brush', icon: 'brush', label: 'بالفرشاة', tip: 'إضافة أو طرح بالفرشاة', key: 'B', iso: cut('brush') },
      { id: 'lasso', icon: 'lasso', label: 'لاسو', tip: 'ارسم حدود العنصر بإصبعك', key: 'L', iso: cut('lasso') },
      { id: 'rect', icon: 'square', label: 'مستطيل', tip: 'تحديد مستطيل', key: 'M', iso: cut('rect') },
      { id: 'ellipse', icon: 'circle', label: 'بيضاوي', tip: 'تحديد بيضاوي', iso: cut('ellipse') },
      { id: 'hair', icon: 'waves', label: 'الشعر', tip: 'التقاط الشعر والحواف الدقيقة', iso: cut('hair') },
      { id: 'refine', icon: 'sliders', label: 'تنقيح الحواف', tip: 'نعومة وتباين وإزاحة الحافة وتنظيف لونها', iso: cut('brush', () => app.isoFocus?.('refine')) },
      { id: 'invert', icon: 'contrast__Rewind', label: 'عكس', tip: 'عكس التحديد', run: () => needLayer(app) && app.tools.cut.invert() },
      { id: 'clear', icon: 'reset', label: 'مسح التحديد', run: () => needLayer(app) && app.tools.cut.clearMask() },
      { id: 'extract', icon: 'copy', label: 'نسخ المحدد', tip: 'نسخ المحدد إلى طبقة جديدة', run: () => needLayer(app) && app.tools.cut.extract() },
      { id: 'save-el', icon: 'library', label: 'حفظ عنصر', tip: 'حفظ العنصر في مكتبة العناصر', run: async () => { const l = needLayer(app); if (l) (await import('../features/library.js')).saveDialog(app, l); } }
    ] },
    { id: 'adjust', icon: 'sunHalf', label: 'ضبط', items: [
      { id: 'brightness', icon: 'sun', label: 'سطوع وتباين', tip: 'طبقة ضبط: السطوع والتباين', ...adj('brightness') },
      { id: 'exposure', icon: 'aperture', label: 'التعريض', tip: 'Exposure: تفتيح الصورة أو تعتيمها كلها', ...adj('exposure') },
      { id: 'shadows', icon: 'contrast', label: 'ظلال وإضاءات', tip: 'رفع المناطق الداكنة أو خفض الفاتحة', ...adj('shadowsHighlights') },
      { id: 'curves', icon: 'spline', label: 'المنحنيات', key: 'Ctrl+M', ...adj('curves') },
      { id: 'levels', icon: 'levels', label: 'المستويات', key: 'Ctrl+L', ...adj('levels') },
      { id: 'hsl', icon: 'palette', label: 'تدرج وتشبع', key: 'Ctrl+U', ...adj('hsl') },
      { id: 'balance', icon: 'droplet', label: 'توازن اللون', tip: 'توازن الألوان في الظلال والوسط والإضاءات', ...adj('colorBalance') },
      { id: 'temp', icon: 'sunMedium', label: 'حرارة اللون', tip: 'بارد أو دافئ، والصبغة', ...adj('temperature') },
      { id: 'vibrance', icon: 'droplet', label: 'الحيوية', tip: 'Vibrance: يقوّي الألوان الباهتة أكثر من المشبعة', ...adj('vibrance') },
      { id: 'clarity', icon: 'focus', label: 'وضوح وحدة', tip: 'Clarity / Sharpen: تباين محلي وحدة للتفاصيل', ...adj('clarity') },
      { id: 'denoise', icon: 'waves', label: 'تقليل الضوضاء', tip: 'تنعيم الحبيبات مع حفظ الحواف', ...adj('denoise') },
      { id: 'bw', icon: 'contrast', label: 'أبيض وأسود', tip: 'تحويل رمادي بالتحكم في كل لون، مع صبغة اختيارية', ...adj('bw') },
      { id: 'gradmap', icon: 'palette', label: 'خريطة تدرج', tip: 'Gradient Map: تلوين الصورة حسب سطوعها', ...adj('gradientMap') },
      { id: 'lut', icon: 'film', label: 'LUT', tip: 'ملف تدرج لوني جاهز من «مرشحاتي»', ...adj('lut') },
      { id: 'removebg', icon: 'eraser', label: 'حذف الخلفية', tip: 'بضغطة واحدة: يُبقي العنصر الرئيسي ويحذف الباقي', run: async () => { if (needLayer(app)) await app.tools.cut.runSubject(); } },
      { id: 'adjmask', icon: 'paint', label: 'قناع الضبط', tip: 'ارسم قناعًا ليقتصر الضبط على منطقة', iso: { tool: 'adjmask', sections: ['adjust', 'adjmask'], layer: 'adjust' } }
    ] },
    { id: 'fx', icon: 'fx', label: 'مؤثرات', items: [
      { id: 'blending', icon: 'sliders', label: 'خيارات المزج', tip: 'كل مؤثرات الطبقة: الدمج والتعبئة والمزج حسب السطوع وكل المؤثرات', run: () => fx(null) },
      { id: 'dropShadow', icon: 'moon', label: 'ظل خارجي', tip: 'Drop Shadow: لون وشفافية وزاوية ومسافة وانتشار وحجم', run: () => fx('dropShadow') },
      { id: 'innerShadow', icon: 'contrast', label: 'ظل داخلي', tip: 'Inner Shadow', run: () => fx('innerShadow') },
      { id: 'outerGlow', icon: 'sunMedium', label: 'توهج خارجي', tip: 'Outer Glow', run: () => fx('outerGlow') },
      { id: 'innerGlow', icon: 'sun', label: 'توهج داخلي', tip: 'Inner Glow', run: () => fx('innerGlow') },
      { id: 'bevel', icon: 'square', label: 'بروز ونقش', tip: 'Bevel & Emboss: النوع والعمق والاتجاه والحجم والنعومة وزاوية الضوء', run: () => fx('bevel') },
      { id: 'satin', icon: 'waves', label: 'لمعان', tip: 'Satin', run: () => fx('satin') },
      { id: 'colorOverlay', icon: 'droplet', label: 'تعبئة لونية', tip: 'Color Overlay', run: () => fx('colorOverlay') },
      { id: 'gradientOverlay', icon: 'palette', label: 'تدرج', tip: 'Gradient Overlay: خطي أو مركزي أو زاوي بألوان متعددة', run: () => fx('gradientOverlay') },
      { id: 'patternOverlay', icon: 'grid', label: 'ملمس / نقش', tip: 'Pattern Overlay', run: () => fx('patternOverlay') },
      { id: 'stroke', icon: 'circle', label: 'حدود', tip: 'Stroke: داخل أو منتصف أو خارج، بلون أو تدرج', run: () => fx('stroke') },
      { id: 'fxcopy', icon: 'copy', label: 'نسخ المؤثرات', run: () => app.layerStyle?.copy() },
      { id: 'fxpaste', icon: 'clipboard', label: 'لصق المؤثرات', run: () => app.layerStyle?.paste() },
      { id: 'fxclear', icon: 'reset', label: 'مسح المؤثرات', run: () => app.layerStyle?.clear() },
      { id: 'fxstyles', icon: 'package', label: 'أنماطي', tip: 'تطبيق نمط محفوظ', run: () => app.layerStyle?.styles() }
    ] },
    { id: 'harmony', icon: 'sunDir', label: 'انسجام', items: [
      { id: 'match', icon: 'palette', label: 'طابق الألوان', tip: 'تقريب ألوان العنصر من الخلفية', ...harm(async () => { const l = needLayer(app); if (l) (await import('../features/harmony.js')).matchColor(app, l, 0.8); }) },
      { id: 'light', icon: 'sun', label: 'اتجاه الضوء', tip: 'اسحب الشمس لتحديد مصدر الضوء', ...harm(() => {}) },
      { id: 'shade', icon: 'sunMedium', label: 'إضاءة وتظليل', tip: 'إضاءة العنصر حسب اتجاه الضوء', ...harm(() => { const l = needLayer(app); if (l) app.edit('إضاءة العنصر', () => (l.fx.light = l.fx.light ? null : { strength: 45, wrap: 50 })); }) },
      { id: 'contact', icon: 'footprints', label: 'ظل تلامس', ...harm(async () => { const l = needLayer(app); if (l) (await import('../features/harmony.js')).addShadow(app, l, 'contact'); }) },
      { id: 'cast', icon: 'moon', label: 'ظل مُلقى', ...harm(async () => { const l = needLayer(app); if (l) (await import('../features/harmony.js')).addShadow(app, l, 'cast'); }) },
      { id: 'wrap', icon: 'sunMedium', label: 'التفاف الضوء', ...harm(() => { const l = needLayer(app); if (l) app.edit('التفاف الضوء', () => (l.fx.lightWrap = l.fx.lightWrap ? null : { width: 12, strength: 60 })); }) },
      { id: 'sharp', icon: 'focus', label: 'الحدة والبعد', tip: 'طابق الحدة والبعد مع الخلفية', ...harm(async () => { const l = needLayer(app); if (l) (await import('../features/harmony.js')).matchSharpness(app, l); }) },
      { id: 'grain', icon: 'scan', label: 'حبيبات', tip: 'حبيبات موحدة للوحة', run: async () => (await import('../features/harmony.js')).addGrain(app) }
    ] },
    { id: 'repair', icon: 'heal', label: 'إصلاح', items: [
      { id: 'spot', icon: 'bandage', label: 'بلمسة', tip: 'إصلاح بلمسة: مرّر على العيب', key: 'J', ...rep('spot') },
      { id: 'heal', icon: 'heal', label: 'ترميم', tip: 'ترميم (Healing) من مصدر تختاره', ...rep('heal') },
      { id: 'clone', icon: 'stamp', label: 'ختم', tip: 'ختم (Clone) من مصدر', key: 'S', ...rep('clone') },
      { id: 'remove', icon: 'lasso', label: 'إزالة عنصر', tip: 'ارسم حول العنصر فيختفي', ...rep('remove') },
      { id: 'extend', icon: 'plus', label: 'إكمال جزء', tip: 'إكمال جزء مقطوع', ...rep('extend') },
      { id: 'expand', icon: 'scaling', label: 'توسيع الحدود', tip: 'توسيع حدود الطبقة لإكمال ما خارجها', run: () => { if (needLayer(app)) app.tools.retouch.extendLayer(); } },
      { id: 'gen', icon: 'ai', label: 'توليد', tip: 'توليد بالذكاء الاصطناعي (خدمة خارجية ومفتاحك)', iso: { tool: 'generate', layer: 'none', sections: [] } }
    ] },
    { id: 'text', icon: 'type', label: 'نص', items: [
      { id: 'addtext', icon: 'type', label: 'إضافة نص', tip: 'المس مكان النص على الصورة', key: 'T', run: T('text') },
      { id: 'textedit', icon: 'sliders', label: 'تنسيق النص', tip: 'الخط واللون والحجم والمحاذاة', iso: { tool: 'move', sections: ['basic', 'text'], layer: 'text' } },
      { id: 'textfx', icon: 'fx', label: 'مؤثرات النص', tip: 'نفس مؤثرات الطبقة: ظل وحدود وتوهج وتدرج…', run: () => { const l = needLayer(app); if (l) app.openBlending?.(l); } },
      { id: 'fonts', icon: 'font', label: 'خطوطي', tip: 'إضافة خطوط أو حذفها', run: async () => (await import('../features/assets.js')).assetsDialog(app) }
    ] }
  ];
}
