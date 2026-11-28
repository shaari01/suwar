// الإصدار 2، المرحلة 6: دليل الأدوات داخل البرنامج وملفا PDF وWord
export const viewport = { width: 360, height: 800 };
export const touch = true;
export const mobile = true;

export const tests = {
  async 'الدليل يفتح من تبويب الرئيسية ويعرض كل التبويبات والبحث يعمل'({ page, assert, shot }) {
    await page.getByTestId('mtab-home').tap();
    await page.getByTestId('ti-guide').tap();
    await page.getByTestId('guide-dlg').waitFor();
    assert.equal(await page.getByTestId('guide-tab').count(), 8, 'ثمانية تبويبات');
    const all = await page.getByTestId('guide-row').count();
    assert.ok(all > 60, 'أدوات كثيرة: ' + all);
    assert.ok(await page.locator('[data-testid=guide-row] svg').count() >= all, 'أيقونة لكل أداة');
    await shot('guide');
    await page.getByTestId('guide-search').fill('ظل');
    await page.waitForTimeout(100);
    const n = await page.getByTestId('guide-row').count();
    assert.ok(n > 0 && n < all, 'البحث يصفي: ' + n);
    // ملفا التنزيل موجودان
    for (const id of ['guide-pdf', 'guide-docx']) {
      const href = await page.getByTestId(id).evaluate((a) => a.href);
      const r = await page.evaluate((u) => fetch(u).then((x) => [x.status, x.headers.get('content-length') || '1']), href);
      assert.equal(r[0], 200, id);
    }
    await page.getByTestId('guide-done').tap();
    assert.equal(await page.getByTestId('guide-dlg').count(), 0);
  },
  async 'F1 يفتح الدليل على اللابتوب'({ page, assert }) {
    await page.setViewportSize({ width: 1366, height: 768 });
    await page.evaluate(() => window.__app.setUiPref('laptop'));
    await page.waitForTimeout(200);
    await page.keyboard.press('F1');
    await page.getByTestId('guide-dlg').waitFor({ timeout: 3000 });
    assert.ok(await page.locator('kbd.guide-k').count() > 10, 'الاختصارات ظاهرة');
  }
};
