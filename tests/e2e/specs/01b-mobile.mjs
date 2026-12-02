// واجهة الجوال (الإصدار 2، مثل VivaVideo): من الأسفل التبويبات، فوقها شريط الطبقات، فوقه أدوات التبويب.
// وصفحة العزل: ✕ / تراجع / تقدّم / عدسة / يد / تحديد / ✓ أعلى، والإعدادات أسفل.
import { importVia } from './01-layers.mjs';
export const viewport = { width: 360, height: 800 };
export const touch = true;
export const mobile = true;
export const legacyUi = false;

function touchKit(page) {
  let cdp;
  const get = async () => (cdp ??= await page.context().newCDPSession(page));
  const swipe = async (x0, y0, x1, y1) => {
    const c = await get();
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= 8; i++) await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + (x1 - x0) * i / 8, y: y0 + (y1 - y0) * i / 8 }] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(150);
  };
  const tapEl = async (id) => {
    const r = await page.getByTestId(id).boundingBox();
    const p = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    const c = await get();
    await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [p] });
    await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
  };
  return { swipe, tapEl };
}

export const tests = {
  async 'ترتيب واجهة الجوال: تبويبات أسفل، فوقها الطبقات، فوقها الأدوات'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('sky', 600, 900), await fixture('subject', 300, 300)]);
    await page.waitForTimeout(300);
    const tabs = await page.getByTestId('maintabs').boundingBox();
    const strip = await page.getByTestId('layerstrip').boundingBox();
    const rail = await page.getByTestId('toolrail').boundingBox();
    const view = await page.getByTestId('viewport').boundingBox();
    assert.ok(tabs.y + tabs.height >= 795, 'التبويبات في أسفل الشاشة');
    assert.ok(strip.y + strip.height <= tabs.y + 1, 'شريط الطبقات فوق التبويبات');
    assert.ok(rail.y + rail.height <= strip.y + 1, 'الأدوات فوق شريط الطبقات');
    assert.ok(view.y + view.height <= rail.y + 1 && view.height > 380, 'مساحة العمل فوقها وكبيرة: ' + view.height);
    for (const id of ['images', 'select', 'adjust', 'transform', 'fx', 'harmony', 'repair', 'text']) {
      const b = await page.getByTestId('mtab-' + id).boundingBox();
      assert.ok(b && b.height <= 36 && b.width <= 36, 'تبويب مدمج ' + id + ' ' + JSON.stringify(b));
    }
    assert.equal(await page.getByTestId('ls-card').count(), 2, 'بطاقتان في شريط الطبقات');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false, 'لا تمرير أفقي');
    // التبديل بين التبويبات يغيّر أدوات الشريط
    await page.getByTestId('mtab-select').tap();
    assert.ok(await page.getByTestId('ti-brush').isVisible(), 'أدوات التحديد ظهرت');
    await shot('mobile-v2');
    // لمسة على الطبقة المحددة تفتح قائمتها: تكرار
    await page.evaluate(() => __app.select(__app.imageLayers()[0].id));
    await page.waitForTimeout(150);
    await page.locator('.ls-card.sel').tap();
    await page.getByTestId('layer-menu').waitFor();
    await shot('layer-menu');
    await page.getByTestId('lm-dup').tap();
    await page.waitForTimeout(200);
    assert.equal(await page.getByTestId('ls-card').count(), 3, 'كُررت الطبقة');
  },

  async 'المنزلق لا يتغير أثناء التمرير بالإصبع، ويتغير بالسحب الأفقي، ثم ✗ يلغي و✓ يعتمد'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('sky', 600, 900)]);
    const { swipe, tapEl } = touchKit(page);
    await page.evaluate(() => __app.showPanel('props'));
    await page.waitForTimeout(400);
    const op = page.getByTestId('opacity');
    await op.scrollIntoViewIfNeeded();
    const b = await op.boundingBox();
    const v0 = await op.inputValue();
    await swipe(b.x + b.width * 0.3, b.y + b.height / 2, b.x + b.width * 0.35, b.y + b.height / 2 - 120);
    assert.equal(await op.inputValue(), v0, 'التمرير لم يغيّر القيمة');
    assert.equal(await page.getByTestId('reviewbar').isVisible(), false);
    await swipe(b.x + 20, b.y + b.height / 2, b.x + 20, b.y + b.height / 2);
    assert.equal(await op.inputValue(), v0, 'اللمس لا يقفز بالقيمة');
    await op.scrollIntoViewIfNeeded();
    const b2 = await op.boundingBox();
    await swipe(b2.x + b2.width * 0.3, b2.y + b2.height / 2, b2.x + b2.width * 0.9, b2.y + b2.height / 2);
    const v1 = await op.inputValue();
    assert.ok(+v1 < +v0, `السحب غيّر القيمة: ${v0} → ${v1}`);
    assert.ok(await page.getByTestId('reviewbar').isVisible(), 'ظهر شريط المعاينة');
    await shot('review');
    await tapEl('review-cancel');
    assert.equal(await page.evaluate(() => __app.selected.opacity * 100), +v0, '✗ ألغى التغيير');
    await swipe(b2.x + b2.width * 0.3, b2.y + b2.height / 2, b2.x + b2.width * 0.9, b2.y + b2.height / 2);
    await tapEl('review-ok');
    assert.ok(await page.evaluate(() => __app.selected.opacity) < 1, '✓ اعتمد التغيير');
    await page.evaluate(() => __app.closeSheet());
    await page.getByTestId('undo').tap();
    assert.equal(await page.evaluate(() => __app.selected.opacity), 1);
  },

  async 'صفحة العزل: ✕ يسأل ويُرجع كل شيء، ✓ يعتمد، وزر الرجوع مثل ✕'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('sky', 600, 900), await fixture('subject', 300, 300)]);
    await page.evaluate(() => __app.select(__app.imageLayers().at(-1).id));
    await page.getByTestId('mtab-select').tap();
    const n0 = await page.evaluate(() => __app.history.undoStack.length);
    const draw = async () => {
      const v = await page.getByTestId('viewport').boundingBox();
      await page.mouse.move(v.x + v.width * 0.4, v.y + v.height * 0.4);
      await page.mouse.down();
      for (let i = 1; i <= 10; i++) await page.mouse.move(v.x + v.width * (0.4 + i * 0.02), v.y + v.height * 0.45);
      await page.mouse.up();
      await page.waitForTimeout(300);
    };
    await page.getByTestId('ti-brush').tap();
    await page.getByTestId('isobar').waitFor();
    assert.equal(await page.getByTestId('maintabs').isVisible(), false, 'التبويبات مخفية في العزل');
    assert.ok(await page.getByTestId('iso-ok').isVisible());
    assert.ok(await page.locator('.isodock .ghostcmd').isVisible(), 'أمر شفافية بقية اللوحة');
    assert.equal(await page.evaluate(() => __app.fadeOpts()?.alpha), 0.3, 'بقية الطبقات شبه شفافة');
    await draw();
    assert.ok(await page.evaluate(() => __app.history.undoStack.length) > n0, 'تغيّر شيء');
    await shot('iso');
    await page.getByTestId('iso-cancel').tap();
    await page.getByTestId('confirm-ok').waitFor();
    assert.ok((await page.locator('.modal').textContent()).includes('تجاهل التغييرات؟'));
    await page.getByTestId('confirm-ok').tap();
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => __app.history.undoStack.length), n0, '✕ أرجع كل التغييرات');
    assert.equal(await page.evaluate(() => !!__app.iso), false);
    assert.ok(await page.getByTestId('maintabs').isVisible());
    // ✓ يعتمد
    await page.getByTestId('ti-brush').tap();
    await draw();
    await page.getByTestId('iso-ok').tap();
    await page.waitForTimeout(200);
    assert.ok(await page.evaluate(() => __app.history.undoStack.length) > n0, '✓ اعتمد');
    assert.equal(await page.evaluate(() => !!__app.iso), false);
    // زر الرجوع في أندرويد = ✕
    const n1 = await page.evaluate(() => __app.history.undoStack.length);
    await page.getByTestId('ti-brush').tap();
    await draw();
    await page.goBack();
    await page.getByTestId('confirm-ok').waitFor();
    await page.getByTestId('confirm-ok').tap();
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => __app.history.undoStack.length), n1, 'الرجوع ألغى التغييرات');
    assert.equal(await page.evaluate(() => !!__app.iso), false);
  }
};
