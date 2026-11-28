// يصنع «دليل-لوحة» بصيغتي PDF وDOCX من نفس بيانات الدليل داخل البرنامج.
// الاستعمال: npm run build && node scripts/make-guide.mjs
// الناتج: public/guide/دليل-لوحة.pdf و public/guide/دليل-لوحة.docx (يُنشران مع البرنامج ويُنزَّلان من الدليل)
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Document, Packer, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ImageRun, AlignmentType, BorderStyle, ShadingType, PageBreak, Footer, PageNumber } from 'docx';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'guide');
mkdirSync(outDir, { recursive: true });
const PORT = 4191;
const GREEN = '6F9000';
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

function server() {
  const p = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
  return new Promise((res, rej) => {
    const t = setTimeout(() => rej(new Error('server timeout')), 30000);
    p.stdout.on('data', (d) => String(d).includes('Local') && (clearTimeout(t), res(p)));
  });
}

const srv = await server();
const browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8' } });
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
  await page.goto(`http://localhost:${PORT}/?nohome`);
  await page.waitForFunction(() => document.body.classList.contains('ready'));
  // نقرأ الدليل من البرنامج نفسه: النصوص والاختصارات وصورة كل أيقونة (PNG أخضر)
  const data = await page.evaluate(async () => {
    __app.openGuide();
    await new Promise((r) => setTimeout(r, 300));
    const toPng = async (svg) => {
      const s = svg.cloneNode(true);
      s.setAttribute('width', 96);
      s.setAttribute('height', 96);
      s.setAttribute('stroke', '#6f9000');
      s.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.outerHTML);
      const img = new Image();
      await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      c.getContext('2d').drawImage(img, 0, 0, 96, 96);
      return c.toDataURL('image/png').split(',')[1];
    };
    const intro = [...document.querySelectorAll('.guide-p')].map((p) => [p.querySelector('b').textContent.replace(/:\s*$/, ''), p.textContent.replace(p.querySelector('b').textContent, '')]);
    const tabs = [];
    for (const sec of document.querySelectorAll('[data-testid=guide-tab]')) {
      const hd = sec.querySelector('h3');
      const t = { label: hd.textContent.trim(), icon: await toPng(hd.querySelector('svg')), items: [] };
      for (const r of sec.querySelectorAll('.guide-row')) {
        t.items.push({ label: r.querySelector('b').textContent, tip: r.querySelector('.guide-t span').textContent, key: r.querySelector('kbd')?.textContent || '', icon: await toPng(r.querySelector('svg')) });
      }
      tabs.push(t);
    }
    return { intro, tabs };
  });
  const count = data.tabs.reduce((n, t) => n + t.items.length, 0);
  console.log(`الدليل: ${data.tabs.length} تبويبات، ${count} أداة`);

  // ---------------- PDF ----------------
  const font = (w) => readFileSync(join(root, `node_modules/@fontsource/tajawal/files/tajawal-arabic-${w}-normal.woff2`)).toString('base64');
  const fontL = (w) => readFileSync(join(root, `node_modules/@fontsource/tajawal/files/tajawal-latin-${w}-normal.woff2`)).toString('base64');
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>
@font-face{font-family:T;src:url(data:font/woff2;base64,${font(400)}) format('woff2');font-weight:400;unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}
@font-face{font-family:T;src:url(data:font/woff2;base64,${font(700)}) format('woff2');font-weight:700;unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF}
@font-face{font-family:T;src:url(data:font/woff2;base64,${fontL(400)}) format('woff2');font-weight:400}
@font-face{font-family:T;src:url(data:font/woff2;base64,${fontL(700)}) format('woff2');font-weight:700}
@page{size:A4;margin:16mm 14mm}
body{font-family:T,sans-serif;color:#1b1b1b;font-size:11pt;line-height:1.6}
.cover{height:250mm;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center}
.cover .logo{width:90px;height:90px;border-radius:20px;background:#121212;color:#8db600;font-size:60px;font-weight:700;display:grid;place-items:center}
.cover h1{font-size:40pt;color:#6f9000;margin:18px 0 0}.cover p{color:#666;font-size:14pt;margin:6px}
h2{color:#6f9000;font-size:17pt;border-bottom:2px solid #8db600;padding-bottom:4px;margin:18px 0 8px;display:flex;align-items:center;gap:8px;break-after:avoid}
h2 img{width:26px;height:26px}
.intro p{margin:4px 0 8px}.intro b{color:#6f9000}
table{width:100%;border-collapse:collapse;break-inside:auto}tr{break-inside:avoid}
td{border-bottom:1px solid #ddd;padding:5px 6px;vertical-align:middle}
td.ic{width:34px}td.ic img{width:24px;height:24px;display:block}
td.nm{width:120px;font-weight:700}td.k{width:90px;text-align:left;direction:ltr;font-family:monospace;font-size:9.5pt;color:#444}
.sec{break-before:auto}
</style></head><body>
<div class="cover"><div class="logo">ل</div><h1>دليل «لوحة»</h1><p>برنامج تركيب الصور: كل تبويب وأدواته ووظيفة كل أداة واختصارها</p><p style="font-size:11pt">الإصدار <bdi>${esc(pkg.version)}</bdi>، وفيه ${count} أداة في ${data.tabs.length} تبويبات</p></div>
<h2>كيف تعمل «لوحة»</h2><div class="intro">${data.intro.map(([t, d]) => `<p><b>${esc(t)}:</b> ${esc(d)}</p>`).join('')}</div>
<p style="color:#666;font-size:9.5pt">الاختصارات للابتوب (ويندوز)، وتعمل ولوحة المفاتيح على العربية أيضًا، ويمكن تغييرها من «تحرير ← اختصارات لوحة المفاتيح».</p>
${data.tabs.map((t) => `<div class="sec"><h2><img src="data:image/png;base64,${t.icon}">تبويب «${esc(t.label)}»</h2><table>${t.items.map((it) => `<tr><td class="ic"><img src="data:image/png;base64,${it.icon}"></td><td class="nm">${esc(it.label)}</td><td>${esc(it.tip)}</td><td class="k">${esc(it.key)}</td></tr>`).join('')}</table></div>`).join('')}
</body></html>`;
  const pp = await browser.newPage();
  await pp.setContent(html, { waitUntil: 'load' });
  await pp.evaluate(() => document.fonts.ready);
  const pdf = await pp.pdf({ format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#888"><span class="pageNumber"></span> / <span class="totalPages"></span></div>', margin: { top: '16mm', bottom: '16mm', left: '14mm', right: '14mm' } });
  writeFileSync(join(outDir, 'دليل-لوحة.pdf'), pdf);

  // ---------------- DOCX ----------------
  const R = (text, o = {}) => new TextRun({ text, rightToLeft: true, font: 'Tajawal', ...o });
  const P = (children, o = {}) => new Paragraph({ bidirectional: true, alignment: AlignmentType.RIGHT, spacing: { after: 100 }, children, ...o });
  const noB = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
  const line = { style: BorderStyle.SINGLE, size: 4, color: 'DDDDDD' };
  const cell = (children, w, o = {}) => new TableCell({ children, width: { size: w, type: WidthType.DXA }, borders: { top: noB, left: noB, right: noB, bottom: line }, margins: { top: 60, bottom: 60, left: 80, right: 80 }, ...o });
  const img = (b64, s = 18) => new ImageRun({ type: 'png', data: Buffer.from(b64, 'base64'), transformation: { width: s, height: s } });
  const children = [
    P([R('ل', { size: 96, bold: true, color: '8DB600' })], { alignment: AlignmentType.CENTER, spacing: { before: 2400 } }),
    P([R('دليل «لوحة»', { size: 72, bold: true, color: GREEN })], { alignment: AlignmentType.CENTER }),
    P([R('برنامج تركيب الصور: كل تبويب وأدواته ووظيفة كل أداة واختصارها', { size: 28, color: '666666' })], { alignment: AlignmentType.CENTER }),
    P([R(`الإصدار \u2066${pkg.version}\u2069، وفيه ${count} أداة في ${data.tabs.length} تبويبات`, { size: 22, color: '666666' })], { alignment: AlignmentType.CENTER }),
    new Paragraph({ children: [new PageBreak()] }),
    P([R('كيف تعمل «لوحة»', { bold: true, size: 34, color: GREEN })], { heading: HeadingLevel.HEADING_1 }),
    ...data.intro.map(([t, d]) => P([R(t + ': ', { bold: true, color: GREEN, size: 22 }), R(d, { size: 22 })])),
    P([R('الاختصارات للابتوب (ويندوز)، وتعمل ولوحة المفاتيح على العربية أيضًا، ويمكن تغييرها من «تحرير ← اختصارات لوحة المفاتيح».', { size: 19, color: '666666' })])
  ];
  for (const t of data.tabs) {
    children.push(P([img(t.icon, 22), R('  تبويب «' + t.label + '»', { bold: true, size: 32, color: GREEN })], { heading: HeadingLevel.HEADING_1, spacing: { before: 320, after: 120 } }));
    children.push(new Table({
      visuallyRightToLeft: true,
      width: { size: 9600, type: WidthType.DXA },
      columnWidths: [600, 2000, 5600, 1400],
      rows: t.items.map((it) => new TableRow({ cantSplit: true, children: [
        cell([P([img(it.icon)], { alignment: AlignmentType.CENTER, spacing: { after: 0 } })], 600),
        cell([P([R(it.label, { bold: true, size: 21 })], { spacing: { after: 0 } })], 2000),
        cell([P([R(it.tip, { size: 20 })], { spacing: { after: 0 } })], 5600),
        cell([new Paragraph({ alignment: AlignmentType.LEFT, children: [new TextRun({ text: it.key, font: 'Consolas', size: 18, color: '444444' })] })], 1400, { shading: it.key ? { type: ShadingType.CLEAR, fill: 'F3F3F3', color: 'auto' } : undefined })
      ] }))
    }));
  }
  const doc = new Document({
    creator: 'لوحة',
    title: 'دليل لوحة',
    styles: { default: { document: { run: { font: 'Tajawal', size: 22, rightToLeft: true } } } },
    sections: [{ properties: { page: { margin: { top: 1000, bottom: 1000, left: 900, right: 900 } } }, footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: 16, color: '888888' })] })] }) }, children }]
  });
  writeFileSync(join(outDir, 'دليل-لوحة.docx'), await Packer.toBuffer(doc));
  console.log('كُتب: public/guide/دليل-لوحة.pdf و .docx');
} finally {
  await browser.close();
  srv.kill();
}
process.exit(0);
