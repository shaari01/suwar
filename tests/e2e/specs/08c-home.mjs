// الشاشة الأم: مشروع جديد، فتح ملف، الإعدادات، ومشاريعي
export const viewport = { width: 360, height: 800 };
export const touch = true;
export const mobile = true;
export const withHome = true;

export const tests = {
  async 'الشاشة الأم تظهر عند الفتح، ومشروع جديد يدخل التحرير'({ page, assert, shot }) {
    await page.getByTestId('home').waitFor();
    for (const id of ['home-new', 'home-open', 'home-settings', 'home-projects']) assert.ok(await page.getByTestId(id).isVisible(), id);
    await shot('home');
    await page.getByTestId('home-new').tap();
    await page.locator('.modal .btn.primary').tap();
    await page.waitForTimeout(300);
    assert.equal(await page.getByTestId('home').isVisible(), false);
    assert.ok(await page.getByTestId('maintabs').isVisible());
    // تبويب «الرئيسية» يعيد إليها
    await page.getByTestId('mtab-home').tap();
    const it = page.locator('[data-testid^=ti-]').first();
    assert.ok(await it.isVisible(), 'أدوات تبويب الرئيسية');
  }
};
