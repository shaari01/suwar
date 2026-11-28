// واجهة اللابتوب 1366×768
import { importVia } from './01-layers.mjs';
export const viewport = { width: 1366, height: 768 };

export const tests = {
  async 'اللابتوب: كل التبويبات ظاهرة بأسمائها والأدوات بجانب العمل'({ page, assert, fixture, shot }) {
    assert.equal(await page.evaluate(() => document.body.dataset.ui), 'laptop');
    await importVia(page, [await fixture('sky', 900, 600)]);
    for (const id of ['home', 'edit', 'select', 'adjust', 'fx', 'harmony', 'repair', 'text']) {
      const t = page.getByTestId('mtab-' + id);
      assert.ok(await t.isVisible(), 'تبويب ' + id);
      const r = await t.boundingBox();
      assert.ok(r.x >= 0 && r.x + r.width <= 1366, 'داخل الشاشة ' + id);
    }
    const view = await page.getByTestId('viewport').boundingBox();
    assert.ok(view.width > 800 && view.height > 550, 'مساحة عمل واسعة');
    // اختيار الواجهة يدويًا من الإعدادات
    await page.getByTestId('menu').click();
    await page.getByTestId('m-settings').click();
    await page.getByTestId('set-ui').selectOption('mobile');
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => document.body.dataset.ui), 'mobile');
    await page.getByTestId('set-ui').selectOption('auto');
    await page.getByTestId('set-done').click();
    assert.equal(await page.evaluate(() => document.body.dataset.ui), 'laptop');
    await shot('laptop');
  }
};
