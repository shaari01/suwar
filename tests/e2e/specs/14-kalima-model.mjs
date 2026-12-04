// نموذج «كلمة» في «لوحة» (التصحيحات الموحّدة v3 والرسالة 4) على شاشة الجوال 360×800:
// أيقونات فقط ≤20px في مساحة ≤36px، ومنطقة الأدوات ≤20% من الشاشة، ولا شروح، ولا أيقونة مكررة،
// والقائمة السياقية بكلمة واحدة، والإيماءات، وصفحات العزل، والتحديد المتعدد، ونافذة النص، ومنزلقات HSL.
import { importVia } from './01-layers.mjs';
export const viewport = { width: 360, height: 800 };
export const touch = true;
export const mobile = true;
export const withHome = true;
export const legacyUi = false;

const TABS = ['images', 'select', 'adjust', 'transform', 'fx', 'harmony', 'repair', 'text'];

async function touchAt(page, pts, hold = 60) {
  const cdp = await page.context().newCDPSession(page);
  const tp = pts.map(([x, y], id) => ({ x, y, id }));
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: tp });
  await page.waitForTimeout(hold);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
async function pinch(page, [cx, cy], d0, d1, steps = 10, dt = 50) {
  const cdp = await page.context().newCDPSession(page);
  const at = (d) => [{ x: cx - d / 2, y: cy, id: 0 }, { x: cx + d / 2, y: cy, id: 1 }];
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(d0) });
  for (let i = 1; i <= steps; i++) {
    await page.waitForTimeout(dt);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(d0 + (d1 - d0) * i / steps) });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

/** القواعد العامة: لا كلمات، أيقونة ≤20، زر ≤36، منطقة الأدوات ≤20%، لا شروح ظاهرة */
async function uiRules(page, assert, where) {
  const r = await page.evaluate(() => {
    const vis = (e) => !!e.offsetParent && getComputedStyle(e).visibility !== 'hidden';
    const bars = '.topbar, .toolrail, .catbar, .isotop, .isodock .cmdrow, .multibar, .layerstrip';
    const words = [...document.querySelectorAll(`:is(${bars}) .btn`)].filter(vis).filter((e) => e.textContent.trim()).map((e) => e.textContent.trim());
    const ics = [...document.querySelectorAll(`:is(${bars}) .btn svg`)].filter(vis).map((e) => Math.round(e.getBoundingClientRect().width));
    const btns = [...document.querySelectorAll(`:is(${bars}) .btn`)].filter(vis).map((e) => { const b = e.getBoundingClientRect(); return Math.round(Math.max(b.width, b.height)); });
    const area = document.body.classList.contains('iso') ? document.querySelector('.isodock') : document.querySelector('.bottombar');
    const h = area?.getBoundingClientRect().height || 0;
    const hints = [...document.querySelectorAll('.hint')].filter(vis).length;
    return { words, maxIc: Math.max(0, ...ics), maxBtn: Math.max(0, ...btns), h: Math.round(h), H: innerHeight, hints };
  });
  assert.ok(!r.words.length, `${where}: كلمات تحت الأيقونات: ${r.words.slice(0, 5).join('، ')}`);
  assert.ok(r.maxIc <= 20, `${where}: أيقونة ${r.maxIc}px > 20`);
  assert.ok(r.maxBtn <= 36, `${where}: زر ${r.maxBtn}px > 36`);
  assert.ok(r.h <= r.H * 0.2 + 1, `${where}: منطقة الأدوات ${r.h}px > 20% من ${r.H}`);
  assert.ok(!r.hints, `${where}: شرح ظاهر`);
}
const layers = (page) => page.evaluate(() => window.__app.imageLayers().length);
const viewBox = (page) => page.getByTestId('viewport').boundingBox();

async function enterTool(page, tab, item) {
  await page.getByTestId('mtab-' + tab).click();
  await page.getByTestId('ti-' + item).click();
  await page.waitForSelector('body.iso .isodock .cmdrow', { timeout: 5000 });
  await page.waitForTimeout(250);
}
async function leaveIso(page, ok = false) {
  await page.getByTestId(ok ? 'iso-ok' : 'iso-cancel').click();
  await page.waitForTimeout(150);
  if (await page.locator('.mback').count()) await page.locator('.mback .btn.danger, .mback .btn.primary').first().click();
  await page.waitForFunction(() => !document.body.classList.contains('iso'));
}

export const tests = {
  async 'الشاشة الأولى هي قائمة البيت، ثم كل تبويب بأيقوناته فقط'({ page, assert, fixture, shot }) {
    await page.waitForSelector('.home .strows');
    const rows = (await page.locator('.strow').allTextContents()).map((t) => t.trim());
    for (const n of ['جديد', 'فتح', 'حفظ', 'حفظ باسم', 'إعدادات', 'إنهاء']) assert.ok(rows.includes(n), 'صف البيت ' + n);
    await shot('00-home');
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 900, 600), await fixture('subject', 300, 300)]);
    await page.waitForTimeout(300);
    // الترتيب من الأسفل: التبويبات، ثم الطبقات، ثم الأدوات، ثم العمل
    const tabs = await page.getByTestId('maintabs').boundingBox();
    const strip = await page.getByTestId('layerstrip').boundingBox();
    const rail = await page.getByTestId('toolrail').boundingBox();
    const view = await viewBox(page);
    assert.ok(strip.y + strip.height <= tabs.y + 1 && rail.y + rail.height <= strip.y + 1 && view.y + view.height <= rail.y + 1, 'ترتيب الجوال');
    // الشريط العلوي: البيت وحده يسارًا
    const home = await page.getByTestId('home-btn').boundingBox();
    const sel = await page.getByTestId('tb-select').boundingBox();
    assert.ok(home.x < 60 && sel.x > 250, 'البيت يسارًا والتحديد يمينًا');
    for (const [i, t] of TABS.entries()) {
      await page.getByTestId('mtab-' + t).click();
      await page.waitForTimeout(200);
      await uiRules(page, assert, 'تبويب ' + t);
      await shot(`0${i + 1}-tab-${t}`);
    }
    // §2: لا أيقونة لأداتين (التبويبات وأدوات كل التبويبات والشريط العلوي)
    const seen = {};
    for (const t of TABS) {
      await page.getByTestId('mtab-' + t).click();
      const list = await page.evaluate(() => [...document.querySelectorAll('.toolrail .btn, .catbar .btn, .topbar .btn')].filter((b) => b.offsetParent).map((b) => [b.dataset.item || b.dataset.cat || b.title, b.querySelector('svg')?.innerHTML || '']));
      for (const [id, svg] of list) {
        assert.ok(!seen[svg] || seen[svg] === id, `أيقونة واحدة لـ«${seen[svg]}» و«${id}»`);
        seen[svg] = id;
      }
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'لا تمرير أفقي');
  },

  async 'القائمة السياقية بالضغط المطوّل، والإيماءات بإصبعين وثلاثة'({ page, assert, fixture, shot }) {
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 900, 600), await fixture('subject', 300, 300)]);
    const v = await viewBox(page);
    const c = [v.x + v.width / 2, v.y + v.height / 2];
    await touchAt(page, [c], 800);
    await page.waitForSelector('.ctxmenu', { timeout: 3000 });
    const menu = (await page.locator('.ctxmenu .cmi').allTextContents()).map((t) => t.trim());
    for (const n of ['الكل', 'نسخ', 'لصق', 'حذف']) assert.ok(menu.includes(n), 'القائمة السياقية: ' + n + ' ← ' + menu.join('، '));
    assert.ok(menu.every((t) => t.split(/\s+/).length === 1), 'كلمة واحدة لكل أمر: ' + menu.join('، '));
    await shot('10-context');
    await touchAt(page, [[20, 120]]);
    await page.waitForTimeout(200);
    assert.equal(await page.locator('.ctxmenu').count(), 0, 'لمسة خارجها تغلقها');
    // نقرة بإصبعين = تراجع، وبثلاثة = تقدّم
    await page.evaluate(() => window.__app.actions.get('edit.dup').run());
    await page.waitForTimeout(200);
    const n0 = await layers(page);
    await touchAt(page, [[v.x + 60, v.y + 100], [v.x + 220, v.y + 100]], 80);
    await page.waitForTimeout(250);
    assert.equal(await layers(page), n0 - 1, 'نقرة بإصبعين لم تتراجع');
    await touchAt(page, [[v.x + 60, v.y + 100], [v.x + 140, v.y + 100], [v.x + 220, v.y + 100]], 80);
    await page.waitForTimeout(250);
    assert.equal(await layers(page), n0, 'نقرة بثلاثة أصابع لم تتقدّم');
    // إصبعان على الصورة المحددة: تحجيم وتدوير
    const sx0 = await page.evaluate(() => window.__app.selected.sx);
    const [px, py] = await page.evaluate(() => { const a = window.__app; const l = a.selected; const r = a.viewport.canvas.getBoundingClientRect(); const [x, y] = a.viewport.toScreen(l.x, l.y); return [r.left + x, r.top + y]; });
    await pinch(page, [px, py], 40, 120, 12, 60);
    await page.waitForTimeout(200);
    const sx1 = await page.evaluate(() => window.__app.selected.sx);
    assert.ok(sx1 > sx0 * 1.5, `إصبعان على الصورة كبّراها: ${sx0} ← ${sx1}`);
    // قرصة سريعة = ملاءمة
    await page.getByTestId('tb-hand').click();
    await page.evaluate(() => window.__app.viewport.setZoom(3));
    await pinch(page, [v.x + 40 + 30, v.y + 40], 60, 200, 3, 20);
    await page.waitForTimeout(200);
    const fitted = await page.evaluate(() => Math.abs(window.__app.viewport.zoom - window.__app.viewport.fitZoom()) < 1e-6);
    assert.ok(fitted, 'القرصة السريعة تلائم الشاشة');
  },

  async 'صفحات العزل: صف أوامر واحد ومنزلق رفيع و✕/✓ أعلى'({ page, assert, fixture, shot }) {
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 900, 600), await fixture('subject', 300, 300)]);
    for (const [tab, item] of [['select', 'brush'], ['adjust', 'brightness'], ['transform', 'free'], ['fx', 'dropShadow'], ['harmony', 'light'], ['repair', 'clone']]) {
      await page.evaluate(() => { const a = window.__app; a.select(a.imageLayers().at(-1).id); });
      await enterTool(page, tab, item);
      await uiRules(page, assert, `عزل ${tab}/${item}`);
      // التبويبات والطبقات مخفية
      assert.ok(!(await page.getByTestId('maintabs').isVisible()) && !(await page.getByTestId('layerstrip').isVisible()), 'العزل يخفي التبويبات والطبقات');
      const ok = await page.getByTestId('iso-ok').boundingBox();
      const no = await page.getByTestId('iso-cancel').boundingBox();
      assert.ok(ok.y < 60 && no.y < 60, '✕ و✓ أعلى');
      await shot(`20-iso-${item}`);
      // الضغط المطوّل في العزل: أوامر الأداة بالكلمات
      const v = await viewBox(page);
      await touchAt(page, [[v.x + 20, v.y + 20]], 800);
      await page.waitForSelector('.ctxmenu', { timeout: 3000 });
      const words = await page.locator('.ctxmenu .cmi span').allTextContents();
      assert.ok(words.length >= 1, 'أوامر الأداة في القائمة');
      await touchAt(page, [[180, 30]]);
      await page.waitForTimeout(150);
      if (await page.locator('.ctxmenu').count()) await page.mouse.click(5, 400);
      await leaveIso(page, item === 'free');
    }
  },

  async 'التحديد المتعدد من صف الطبقات والدمج على الجوال'({ page, assert, fixture, shot }) {
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 900, 600), await fixture('subject', 300, 300)]);
    const cards = page.getByTestId('ls-card');
    assert.equal(await cards.count(), 2);
    const b0 = await cards.nth(0).boundingBox();
    await touchAt(page, [[b0.x + b0.width / 2, b0.y + b0.height / 2]], 700);
    await page.waitForSelector('body.multisel [data-testid=multibar]');
    const b1 = await cards.nth(1).boundingBox();
    await touchAt(page, [[b1.x + b1.width / 2, b1.y + b1.height / 2]], 40);
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.__app.multi.size), 2, 'طبقتان محددتان');
    await uiRules(page, assert, 'التحديد المتعدد');
    await shot('30-multi');
    await page.getByTestId('multi-merge').click();
    await page.waitForTimeout(300);
    assert.equal(await layers(page), 1, 'دُمجت الطبقتان');
  },

  async 'نافذة النص فوق لوحة المفاتيح، ومنزلقات اللون الثلاثة'({ page, assert, fixture, shot }) {
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 900, 600)]);
    await page.getByTestId('ls-add').click();
    await page.getByTestId('add-text').click();
    await page.waitForSelector('[data-testid=textwin]');
    const ta = page.getByTestId('textwin-input');
    assert.equal(await ta.inputValue(), 'اكتب هنا');
    await ta.fill('سلام عليكم');
    await shot('40-textwin');
    await page.getByTestId('textwin-ok').click();
    // بعد ✓ تُفتح صفحة النص، و✓ فيها تعيد إلى الشاشة الرئيسية
    await page.waitForSelector('body.iso');
    await page.getByTestId('iso-ok').click();
    await page.waitForFunction(() => !document.body.classList.contains('iso'));
    assert.equal(await page.evaluate(() => window.__app.selected.text.value), 'سلام عليكم');
    // ✕ في نافذة جديدة تحذف النص الجديد
    const n = await layers(page);
    await page.evaluate(() => window.__app.newText());
    await page.waitForSelector('[data-testid=textwin]');
    await page.getByTestId('textwin-cancel').click();
    await page.waitForTimeout(200);
    assert.equal(await layers(page), n, '✕ ألغت النص الجديد');
    // اللون: ثلاثة منزلقات رفيعة تلوّن مباشرة
    await page.evaluate(() => { const a = window.__app; a.select(a.imageLayers().find((l) => l.text).id); });
    await enterTool(page, 'text', 'tcolor');
    assert.equal(await page.locator('.isodock .hsltrack').count(), 3, 'ثلاثة منزلقات');
    const c0 = await page.evaluate(() => window.__app.selected.text.color);
    const tr = await page.locator('.isodock .hsltrack[data-k=h]').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const y = tr.y + tr.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: tr.x + 10, y }] });
    for (let k = 1; k <= 8; k++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: tr.x + 10 + k * 20, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    const c1 = await page.evaluate(() => window.__app.selected.text.color);
    assert.notEqual(c1, c0, 'تغيّر اللون');
    await uiRules(page, assert, 'لون النص');
    await shot('41-hsl');
    await leaveIso(page, true);
    assert.equal(await page.evaluate(() => window.__app.selected.text.color), c1, '✓ اعتمد اللون');
  }
};

// أسلوب VivaVideo (رسالة 2026-12-03): مساحة عمل ثابتة، وصفحة لكل أداة، وملصقات، وأزرار على إطار الطبقة
Object.assign(tests, {
  async 'مساحة العمل لا يتغير حجمها بين الشاشة الرئيسية وصفحات الأدوات'({ page, assert, fixture, shot }) {
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 900, 600), await fixture('subject', 300, 300)]);
    const box = async () => { const b = await viewBox(page); return [b.x, b.y, b.width, b.height].map(Math.round).join(','); };
    const z = () => page.evaluate(() => [window.__app.viewport.zoom, window.__app.viewport.tx, window.__app.viewport.ty].map((v) => v.toFixed(3)).join());
    const b0 = await box();
    const z0 = await z();
    for (const [tab, item] of [['adjust', 'brightness'], ['text', 'write'], ['fx', 'dropShadow'], ['images', 'sticker'], ['select', 'brush']]) {
      await page.evaluate(() => { const a = window.__app; a.select(a.imageLayers().find((l) => !l.text && a.imageLayers().indexOf(l) > 0)?.id || a.imageLayers().at(-1).id); });
      await enterTool(page, tab, item);
      if (await page.locator('[data-testid=textwin]').count()) await page.getByTestId('textwin-ok').click();
      // كل أوامر الأداة: المنزلق أو الألوان أو الشبكة لا تغيّر المساحة
      const n = await page.locator('.isodock .cmdrow .btn').count();
      for (let i = 0; i < n; i++) {
        const b = page.locator('.isodock .cmdrow .btn').nth(i);
        if (await b.evaluate((e) => e.classList.contains('ghostcmd'))) continue;
        const lbl = await b.getAttribute('title');
        if (['جديد', 'تعديل', 'خط', 'عنصر', 'خلفية', 'إيقاف', 'عريض', 'ظل', 'قناع', 'محو'].includes(lbl)) continue;
        await b.click();
        await page.waitForTimeout(120);
        if (await page.locator('.mback').count()) { await page.keyboard.press('Escape'); await page.locator('.mback .btn').first().click().catch(() => {}); }
        assert.equal(await box(), b0, `${tab}/${item} «${lbl}» غيّر مساحة العمل`);
      }
      assert.equal(await z(), z0, `${tab}/${item}: تغيّر التكبير`);
      await uiRules(page, assert, `صفحة ${item}`);
      await leaveIso(page);
      assert.equal(await box(), b0, 'بعد الخروج');
    }
  },

  async 'صفحة الملصقات: لمسة تضيف، و✕ على الإطار يحذف، و↻ يكبّر ويدير'({ page, assert, fixture, shot }) {
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 900, 600)]);
    const n0 = await layers(page);
    await enterTool(page, 'images', 'sticker');
    await page.locator('[data-testid=stk]').first().click();
    await page.locator('[data-testid=stk]').nth(5).click();
    assert.equal(await layers(page), n0 + 2, 'أُضيف ملصقان');
    await uiRules(page, assert, 'صفحة الملصقات');
    await shot('50-stickers');
    // ↻: سحبة واحدة تكبّر وتدير
    const btn = (k) => page.evaluate((k) => { const a = window.__app; const r = a.viewport.canvas.getBoundingClientRect(); const p = a.tools.move.handles(a.selected, a.viewport).btn[k]; return [r.left + p[0], r.top + p[1]]; }, k);
    const s0 = await page.evaluate(() => [window.__app.selected.sx, window.__app.selected.rot]);
    const [rx, ry] = await btn('rs');
    const [cx, cy] = await page.evaluate(() => { const a = window.__app; const r = a.viewport.canvas.getBoundingClientRect(); const [x, y] = a.viewport.toScreen(a.selected.x, a.selected.y); return [r.left + x, r.top + y]; });
    await page.mouse.move(rx, ry);
    await page.mouse.down();
    await page.mouse.move(cx + (rx - cx) * 1.8 + (ry - cy) * 0.4, cy + (ry - cy) * 1.8 - (rx - cx) * 0.4, { steps: 6 });
    await page.mouse.up();
    const s1 = await page.evaluate(() => [window.__app.selected.sx, window.__app.selected.rot]);
    assert.ok(s1[0] > s0[0] * 1.3 && Math.abs(s1[1] - s0[1]) > 0.05, `↻ كبّر وأدار: ${s0} ← ${s1}`);
    // ✕ يحذف
    const [dx, dy] = await btn('del');
    await page.mouse.click(dx, dy);
    await page.waitForTimeout(150);
    assert.equal(await layers(page), n0 + 1, '✕ حذف الملصق');
    await page.getByTestId('iso-ok').click();
    await page.waitForFunction(() => !document.body.classList.contains('iso'));
    assert.equal(await layers(page), n0 + 1, '✓ أبقى الملصق');
  },

  async 'صفحة النص: نص جديد ثم كل إعداداته في صفحة واحدة'({ page, assert, fixture, shot }) {
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 900, 600)]);
    await page.getByTestId('ls-add').click();
    await page.getByTestId('add-text').click();
    await page.getByTestId('textwin-input').fill('مرحبا');
    await page.getByTestId('textwin-ok').click();
    // بعد ✓ تُفتح صفحة النص بإعداداته وحدها
    await page.waitForSelector('body.iso .isodock .cmdrow');
    const titles = await page.locator('.isodock .cmdrow .btn').evaluateAll((bs) => bs.map((b) => b.title));
    for (const t of ['جديد', 'تعديل', 'خط', 'حجم', 'لون', 'حدود', 'محاذاة', 'عريض', 'ظل']) assert.ok(titles.includes(t), 'أمر ' + t);
    await page.locator('.isodock .cmdrow .btn[title=حجم]').click();
    await page.getByTestId('cmd-slider').fill('200');
    await page.getByTestId('cmd-slider').dispatchEvent('change');
    assert.equal(await page.evaluate(() => window.__app.selected.text.size), 200);
    await shot('51-text-page');
    await page.getByTestId('iso-ok').click();
    await page.waitForFunction(() => !document.body.classList.contains('iso'));
    assert.equal(await page.evaluate(() => window.__app.selected.text.value), 'مرحبا');
  }
});

// خطأ أبلغ عنه علي (2026-12-04): منزلقات المؤثرات كانت تكتب البرنامج كله مكان القيمة،
// فيتعطل الرسم والحفظ برسائل «Converting circular structure» و«reading 'width'» المتكررة
Object.assign(tests, {
  async 'منزلقات وألوان المؤثرات تكتب أرقامًا وألوانًا، والحفظ يعمل'({ page, assert, fixture }) {
    await page.evaluate(() => window.__app.hideHome());
    await importVia(page, [await fixture('sky', 600, 400)]);
    for (const id of ['blending', 'dropShadow', 'colorOverlay', 'stroke', 'outerGlow', 'bevel']) {
      await enterTool(page, 'fx', id);
      const n = await page.locator('.isodock .cmdrow > .btn').count();
      for (let k = 0; k < n; k++) {
        const b = page.locator('.isodock .cmdrow > .btn').nth(k);
        if (['البقية', 'إيقاف'].includes(await b.getAttribute('aria-label'))) continue;
        await b.click();
        await page.waitForTimeout(80);
        await page.evaluate(() => {
          for (const inp of document.querySelectorAll('.isodock input[type=range]')) {
            inp.value = String(Math.round((+inp.min + +inp.max) / 2) + 1);
            inp.dispatchEvent(new Event('input', { bubbles: true }));
            inp.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });
        if (await page.getByTestId('panel-done').count()) await page.getByTestId('panel-done').click();
      }
      await page.getByTestId('iso-ok').click();
      await page.waitForTimeout(150);
    }
    const bad = await page.evaluate(() => {
      const l = window.__app.imageLayers()[0];
      const out = [];
      if (!Number.isFinite(l.opacity)) out.push('opacity');
      for (const [id, e] of Object.entries(l.style.effects)) for (const [k, v] of Object.entries(e)) if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof HTMLCanvasElement)) out.push(id + '.' + k);
      return out;
    });
    assert.deepEqual(bad, [], 'قيم ليست أرقامًا: ' + bad.join('، '));
    await page.evaluate(() => window.__app.saveNow());
    assert.equal(await page.locator('.toast').filter({ hasText: /تعذّر|circular|width/ }).count(), 0, 'رسالة خطأ ظاهرة');
  }
});
