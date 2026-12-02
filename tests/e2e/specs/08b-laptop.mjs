// واجهة اللابتوب 1366×768
import { importVia } from './01-layers.mjs';
export const viewport = { width: 1366, height: 768 };

export const tests = {
  async 'اللابتوب: كل التبويبات ظاهرة بأيقوناتها والأدوات بجانب العمل'({ page, assert, fixture, shot }) {
    assert.equal(await page.evaluate(() => document.body.dataset.ui), 'laptop');
    await importVia(page, [await fixture('sky', 900, 600)]);
    for (const id of ['images', 'select', 'adjust', 'transform', 'fx', 'harmony', 'repair', 'text']) {
      const t = page.getByTestId('mtab-' + id);
      assert.ok(await t.isVisible(), 'تبويب ' + id);
      const r = await t.boundingBox();
      assert.ok(r.x >= 0 && r.x + r.width <= 1366, 'داخل الشاشة ' + id);
    }
    const view = await page.getByTestId('viewport').boundingBox();
    assert.ok(view.width > 800 && view.height > 550, 'مساحة عمل واسعة');
    // اختيار الواجهة يدويًا من الإعدادات
    await page.evaluate(() => void __app.openSettings());
    await page.getByTestId('set-ui').selectOption('mobile');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.body.dataset.ui), 'mobile');
    await page.getByTestId('set-ui').selectOption('auto');
    await page.getByTestId('set-done').click();
    assert.equal(await page.evaluate(() => document.body.dataset.ui), 'laptop');
    await shot('laptop');
  }
};

const layersCount = (page) => page.evaluate(() => __app.doc.layers.length);

Object.assign(tests, {
  async 'اللابتوب: القائمة النصية والتاريخ وخريطة التنقل وشريط الحالة'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('sky', 900, 600)]);
    for (const m of ['file', 'edit', 'image', 'layer', 'select', 'adjust', 'transform', 'fx', 'harmony', 'repair', 'text']) assert.ok(await page.getByTestId('mbar-' + m).isVisible(), 'قائمة ' + m);
    const n0 = await layersCount(page);
    await page.getByTestId('mbar-layer').click();
    await page.getByTestId('menu-layer').waitFor();
    await shot('menu');
    await page.getByTestId('mi-layer.new').click();
    assert.equal(await layersCount(page), n0 + 1, 'طبقة جديدة من القائمة');
    // التاريخ: الرجوع إلى الحالة الأولى ثم التقدم
    const rows = page.getByTestId('hist-row');
    assert.ok((await rows.count()) >= 2);
    await rows.first().click();
    assert.equal(await page.evaluate(() => __app.history.undoStack.length), 0, 'الحالة الأولى');
    await rows.last().click();
    assert.equal(await layersCount(page), n0 + 1, 'عاد للأخير');
    // خريطة التنقل وشريط الحالة
    await page.getByTestId('dock-navigator').click();
    assert.ok(await page.getByTestId('navigator').isVisible());
    await page.getByTestId('sb-zoom').fill('200');
    await page.getByTestId('sb-zoom').press('Enter');
    assert.equal(await page.evaluate(() => Math.round(__app.viewport.zoom * 100)), 200);
    const tx0 = await page.evaluate(() => __app.viewport.tx);
    const nav = await page.getByTestId('navigator').boundingBox();
    await page.mouse.click(nav.x + nav.width * 0.2, nav.y + nav.height / 2);
    assert.notEqual(await page.evaluate(() => __app.viewport.tx), tx0, 'خريطة التنقل حرّكت العرض');
    assert.ok((await page.getByTestId('sb-size').textContent()).includes('900'));
    // العجلة تمرّر وCtrl مع العجلة يكبّر
    const v = await page.getByTestId('viewport').boundingBox();
    await page.mouse.move(v.x + v.width / 2, v.y + v.height / 2);
    const z0 = await page.evaluate(() => __app.viewport.zoom);
    const ty0 = await page.evaluate(() => __app.viewport.ty);
    await page.mouse.wheel(0, 100);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => __app.viewport.zoom), z0, 'العجلة لا تكبّر');
    assert.notEqual(await page.evaluate(() => __app.viewport.ty), ty0, 'العجلة تمرّر');
    await page.keyboard.down('Control');
    await page.mouse.wheel(0, -100);
    await page.keyboard.up('Control');
    await page.waitForTimeout(100);
    assert.ok(await page.evaluate(() => __app.viewport.zoom) > z0, 'Ctrl + العجلة تكبّر');
    await page.getByTestId('sb-fit').click();
    await shot('laptop-full');
  },

  async 'اللابتوب: الزر الأيمن، والقيم الرقمية، وتبويبات المشاريع'({ page, assert, fixture }) {
    await importVia(page, [await fixture('sky', 900, 600), await fixture('subject', 300, 300)]);
    const n0 = await layersCount(page);
    await page.getByTestId('layer-row').first().click({ button: 'right' });
    await page.getByTestId('ctx-menu').waitFor();
    for (const id of ['blend', 'dup', 'merge', 'flat', 'smart']) assert.ok(await page.getByTestId('ctx-' + id).isVisible(), id);
    await page.getByTestId('ctx-dup').click();
    assert.equal(await layersCount(page), n0 + 1, 'تكرار من الزر الأيمن');
    // الزر الأيمن على اللوحة فوق طبقة
    const v = await page.getByTestId('viewport').boundingBox();
    await page.mouse.click(v.x + v.width / 2, v.y + v.height / 2, { button: 'right' });
    // القائمة السياقية نفسها (§8) مع الاختصارات
    await page.getByTestId('ctxmenu').waitFor();
    for (const id of ['ctx-all', 'ctx-copy', 'ctx-paste', 'ctx-del']) assert.ok(await page.getByTestId(id).isVisible(), id);
    assert.equal((await page.getByTestId('ctx-copy').locator('kbd').textContent()).trim(), 'Ctrl+C');
    await page.mouse.click(v.x + 5, v.y + 5);
    // القيم الرقمية
    await page.getByTestId('num-w').fill('150');
    await page.getByTestId('num-w').press('Enter');
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => Math.round(__app.selected.src.width * Math.abs(__app.selected.sx))), 150);
    await page.getByTestId('num-rot').fill('30');
    await page.getByTestId('num-rot').press('Enter');
    assert.equal(await page.evaluate(() => Math.round(__app.selected.rot * 180 / Math.PI)), 30);
    // مشروع ثانٍ في تبويب جديد ثم الرجوع للأول
    await page.evaluate(() => __app.saveNow());
    const id1 = await page.evaluate(() => __app.doc.id);
    await page.getByTestId('ptab-new').click();
    await page.locator('.modal .btn.primary').click();
    await importVia(page, [await fixture('checker', 400, 400)]);
    await page.waitForTimeout(300);
    assert.equal(await page.getByTestId('ptab').count(), 2, 'تبويبان');
    await page.getByTestId('ptab').first().locator('.ptab-name').click();
    await page.waitForFunction((id) => __app.doc.id === id, id1);
    assert.equal(await page.evaluate(() => __app.doc.width), 900, 'رجع المشروع الأول');
    await page.getByTestId('ptab-close').last().click();
    assert.equal(await page.getByTestId('ptab').count(), 1);
  },

  async 'اللابتوب: اختصارات Photoshop وتغييرها'({ page, assert, fixture }) {
    await importVia(page, [await fixture('subject', 400, 400)]);
    const n0 = await layersCount(page);
    await page.getByTestId('viewport').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+j');
    assert.equal(await layersCount(page), n0 + 1, 'Ctrl+J تكرار');
    await page.keyboard.press('m');
    assert.equal(await page.evaluate(() => [__app.toolName, __app.tool.mode].join()), 'cut,rect', 'M تحديد مستطيل');
    await page.keyboard.press('l');
    assert.equal(await page.evaluate(() => __app.tool.mode), 'lasso', 'L لاسو');
    await page.keyboard.press('v');
    assert.equal(await page.evaluate(() => __app.toolName), 'move');
    await page.keyboard.press('Control+l');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => __app.selected.type + ':' + __app.selected.kind), 'adjust:levels', 'Ctrl+L المستويات');
    await page.getByTestId('review-ok').click().catch(() => {});
    // تغيير اختصار «تكرار» إلى Ctrl+D
    await page.getByTestId('mbar-edit').click();
    await page.getByTestId('mi-app.keys').click();
    await page.getByTestId('keys').waitFor();
    await page.getByTestId('key-edit.dup').click();
    await page.keyboard.press('Control+d');
    await page.waitForFunction(() => document.querySelector('[data-testid="key-edit.dup"]')?.textContent === 'Ctrl+D');
    await page.getByTestId('keys-done').click();
    const n1 = await layersCount(page);
    await page.keyboard.press('Control+d');
    assert.equal(await layersCount(page), n1 + 1, 'الاختصار الجديد يعمل');
    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains('ready'));
    assert.equal(await page.evaluate(() => __app.commands().get('edit.dup').cur), 'Ctrl+D', 'حُفظ الاختصار');
  }
});
