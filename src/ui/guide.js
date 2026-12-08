// الإصدار 2، المرحلة 6: «دليل الأدوات» داخل البرنامج (من الإعدادات).
// كل تبويب وتحته أدواته، وصورة الأيقونة بجانب كل أداة، ووظيفتها في سطر واحد، واختصارها على اللابتوب.
// نفس البيانات تُستعمل لصنع ملفي PDF وDOCX (scripts/make-guide.mjs).
import { h, modal } from './dom.js';
import { icon } from './icons.js';

export const GUIDE_INTRO = [
  ['الواجهات الثلاث', 'الجوال: من الأسفل التبويبات، ثم صف الطبقات (صور مصغرة)، ثم أدوات التبويب، ثم شاشة العمل. التابلت واللابتوب: التبويبات أعلى، والأدوات في عمود جانبي، وأوامر الأداة في لوحة عائمة بجانبها. تُغيَّر من الإعدادات.'],
  ['الشريط العلوي', 'البيت وحده يسارًا (جديد، فتح، حفظ، حفظ باسم مع الصيغة، إعدادات، إنهاء). ويمينًا: تحديد، يد، عدسة، تراجع، تقدّم، ومعاينة ▶.'],
  ['صفحة العزل (الجوال)', 'كل أداة تفتح صفحة تخفي التبويبات والطبقات، وتُظهر بقية الطبقات خلفها بشفافية يضبطها أول أمر. في الأعلى ✕ تجاهل و✓ اعتماد، وفي الأسفل صف أوامر الأداة ومنزلق رفيع واحد. الضغط المطوّل يُظهر الأوامر بالكلمات.'],
  ['الإيماءات', 'نقرة بإصبعين: تراجع. بثلاثة: تقدّم. قرصة سريعة: ملاءمة. قرصة بطيئة: تكبير. إصبعان على الصورة المحددة: تحجيم وتدوير. ضغط مطوّل: القائمة السياقية. تُطفأ من الإعدادات.'],
  ['صف الطبقات (الجوال)', 'لمسة تختار، ولمسة على المختارة تفتح قائمتها. ضغط مطوّل يبدأ التحديد المتعدد (ثم المس غيرها) فيظهر الدمج والتجميع والمحاذاة. ضغط مطوّل ثم سحب يغيّر الترتيب.'],
  ['النص واللون', 'في الجوال والتابلت يُكتب النص في نافذة فوق لوحة المفاتيح بالخط المختار. اللون ثلاثة منزلقات رفيعة: الصبغة والتشبع والإضاءة؛ ومربع اللون في اللابتوب يفتح خانة HEX.'],
  ['التلميح', 'اضغط مطولًا على أي أيقونة لترى اسمها بكلمة واحدة.']
];

/** بيانات الدليل: [{ id, label, icon, items: [{ label, tip, key, icon }] }] */
export function guideData(app) {
  const cmds = app.commands?.();
  return app.tabs.filter((t) => !t.hidden).map((t) => ({
    id: t.id,
    label: t.label,
    icon: t.icon,
    items: t.items.map((it) => ({
      id: it.id,
      label: it.name || it.label,
      tip: it.hint || it.tip || it.label,
      key: cmds?.get(t.id + '.' + it.id)?.cur || it.key || '',
      icon: it.icon
    }))
  }));
}

export function openGuide(app) {
  const data = guideData(app);
  const search = h('input', { type: 'search', class: 'text', placeholder: 'ابحث عن أداة…', 'data-testid': 'guide-search', 'aria-label': 'بحث' });
  const list = h('div', { class: 'guide', 'data-testid': 'guide' });
  const render = () => {
    const q = search.value.trim();
    list.replaceChildren();
    if (!q) {
      const intro = h('section', { class: 'guide-sec' }, h('h3', {}, 'كيف تعمل «لوحة»'));
      for (const [t, d] of GUIDE_INTRO) intro.append(h('p', { class: 'guide-p' }, h('b', {}, t + ': '), d));
      list.append(intro);
    }
    for (const t of data) {
      const rows = t.items.filter((it) => !q || (it.label + ' ' + it.tip).includes(q));
      if (!rows.length) continue;
      const sec = h('section', { class: 'guide-sec', 'data-testid': 'guide-tab' }, h('h3', {}, icon(t.icon, 18), t.label));
      for (const it of rows) {
        sec.append(h('div', { class: 'guide-row', 'data-testid': 'guide-row' },
          h('span', { class: 'guide-ic' }, icon(it.icon, 20)),
          h('span', { class: 'guide-t' }, h('b', {}, it.label), h('span', {}, it.tip)),
          it.key ? h('kbd', { class: 'guide-k' }, it.key) : null));
      }
      list.append(sec);
    }
  };
  search.addEventListener('input', render);
  render();
  const base = import.meta.env.BASE_URL || './';
  const links = h('div', { class: 'row guide-dl' },
    h('a', { class: 'btn small', href: base + 'guide/دليل-لوحة.pdf', download: 'دليل-لوحة.pdf', 'data-testid': 'guide-pdf' }, 'تنزيل PDF'),
    h('a', { class: 'btn small', href: base + 'guide/دليل-لوحة.docx', download: 'دليل-لوحة.docx', 'data-testid': 'guide-docx' }, 'تنزيل Word'));
  return modal('دليل الأدوات', h('div', {}, search, links, list), [{ label: 'إغلاق', value: null, primary: true, testid: 'guide-done' }], { wide: true, testid: 'guide-dlg' });
}
