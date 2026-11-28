// خيارات المزج على الجوال: قائمة مؤثرات، وكل مؤثر في ورقة سفلية
import { importVia } from './01-layers.mjs';
export const viewport = { width: 360, height: 800 };
export const touch = true;
export const mobile = true;

export const tests = {
  async 'الجوال: قائمة المؤثرات وورقة سفلية لكل مؤثر وشارة fx في شريط الطبقات'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('sky', 600, 900), await fixture('subject', 300, 300)]);
    await page.getByTestId('ls-more').first().tap();
    await page.getByTestId('lm-fx').tap();
    await page.getByTestId('ls-list').waitFor();
    await shot('fx-list');
    await page.getByTestId('ls-item-stroke').tap();
    await page.getByTestId('ls-sheet').waitFor();
    assert.ok(await page.getByTestId('ls-stroke-size').isVisible(), 'منزلق الحجم');
    await shot('fx-sheet');
    await page.getByTestId('ls-sheet-done').tap();
    assert.ok(await page.getByTestId('ls-on-stroke').isChecked(), 'الحدود مفعّلة');
    await page.getByTestId('ls-ok').tap();
    await page.waitForTimeout(300);
    assert.ok(await page.getByTestId('ls-fx').first().isVisible(), 'شارة fx في الشريط');
  }
};
