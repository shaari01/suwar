// الإصدار 2، المرحلة 6: «دليل الأدوات» داخل البرنامج (من الإعدادات).
// كل تبويب وتحته أدواته، وصورة الأيقونة بجانب كل أداة، ووظيفتها في سطر واحد، واختصارها على اللابتوب.
// نفس البيانات تُستعمل لصنع ملفي PDF وDOCX (scripts/make-guide.mjs).
import { h, modal } from './dom.js';
import { icon } from './icons.js';

export const GUIDE_INTRO = [
  ['الواجهات الثلاث', 'البرنامج نفسه يتشكل حسب الجهاز: الجوال (التبويبات أسفل، فوقها شريط الطبقات، فوقه الأدوات)، والتابلت (التبويبات أعلى والأدوات في عمود جانبي)، واللابتوب (قوائم نصية ولوحات مفتوحة واختصارات). يمكن تغييرها من الإعدادات.'],
  ['صفحة العزل (الجوال)', 'أدوات التحديد والضبط والانسجام والإصلاح تفتح الطبقة وحدها وخلفها بقية اللوحة شبه شفافة. في الأعلى: ✕ تجاهل، تراجع، تقدّم، عدسة، يد، تحديد، ✓ اعتماد. زر الرجوع في أندرويد يعمل مثل ✕.'],
  ['المعاينة قبل الاعتماد', 'كل تعديل يظهر فورًا على الصورة مع شريط ✓ اعتماد و✕ إلغاء، والتراجع يبقى ممكنًا بعد الاعتماد.'],
  ['شريط الطبقات (الجوال)', 'اضغط على صورة طبقة لاختيارها، واضغط مطولًا ثم اسحب لتغيير ترتيبها، و⋮ لقائمتها: إضافة، حذف، تكرار، إظهار، قفل، دمج، تجميع، تسطيح، خيارات المزج.'],
  ['شارة fx', 'تظهر على الطبقة التي لها مؤثرات (خيارات المزج). اضغطها لفتح المؤثرات.'],
  ['التلميح', 'اضغط مطولًا على أي أداة (الجوال والتابلت) أو مرّر الفأرة فوقها (اللابتوب) لترى وظيفتها في سطر واحد.']
];

/** بيانات الدليل: [{ id, label, icon, items: [{ label, tip, key, icon }] }] */
export function guideData(app) {
  const cmds = app.commands?.();
  return app.tabs.map((t) => ({
    id: t.id,
    label: t.label,
    icon: t.icon,
    items: t.items.map((it) => ({
      id: it.id,
      label: it.label,
      tip: it.tip || it.label,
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
