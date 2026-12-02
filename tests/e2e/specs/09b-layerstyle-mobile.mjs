// خيارات المزج على الجوال: قائمة مؤثرات، وكل مؤثر في ورقة سفلية
import { importVia } from './01-layers.mjs';
export const viewport = { width: 360, height: 800 };
export const touch = true;
export const mobile = true;

export const tests = {
  async 'الجوال: كل مؤثر صفحة عزل بأوامره وشارة fx في شريط الطبقات'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('sky', 600, 900), await fixture('subject', 300, 300)]);
    // نموذج «كلمة»: تبويب «مؤثرات» ← «حدود» يفتح صفحة العزل بأوامر المؤثر
    await page.getByTestId('mtab-fx').tap();
    await page.getByTestId('ti-stroke').tap();
    await page.waitForSelector('body.iso .isodock .cmdrow');
    await shot('fx-iso');
    assert.ok(await page.evaluate(() => __app.selected.style.effects.stroke.on), 'الحدود مفعّلة');
    await page.getByTestId('iso-ok').tap();
    await page.waitForTimeout(300);
    assert.ok(await page.getByTestId('ls-fx').first().isVisible(), 'شارة fx في الشريط');
  }
};
