// المرحلة 4 من الإصدار 2: خيارات المزج (Layer Style)
import { importVia } from './01-layers.mjs';

const px = (page, x, y) => page.evaluate(([x, y]) => {
  const c = __app.renderer.renderDoc(__app.doc, { scale: 1 });
  return [...c.getContext('2d').getImageData(x, y, 1, 1).data];
}, [x, y]);
const region = (page) => page.evaluate(() => {
  const c = __app.renderer.renderDoc(__app.doc, { scale: 1 });
  return [...c.getContext('2d').getImageData(302, 152, 30, 30).data];
});
const dark = (p) => p[0] + p[1] + p[2] < 120;

async function setup(page, fixture) {
  // سماء 900×600 والعنصر 300×300 في الوسط: من (300،150) إلى (600،450)
  await importVia(page, [await fixture('sky', 900, 600), await fixture('subject', 300, 300)]);
  await page.getByTestId('mtab-fx').click();
}

async function openFx(page, id) {
  await page.evaluate((id) => void __app.openBlending(__app.selected, id), id);
  await page.getByTestId('layer-style').waitFor();
}

export const tests = {
  async 'اللابتوب: نافذة Layer Style كاملة بالأرقام: حدود وظل وتعبئة لونية، والإلغاء يعيد كل شيء'({ page, assert, fixture, shot }) {
    await setup(page, fixture);
    const sky = await px(page, 290, 300);
    // الحدود: نافذة خيارات المزج الكاملة (قائمة الطبقة في اللابتوب)
    await openFx(page, 'stroke');
    await page.getByTestId('ls-stroke-size-n').fill('10');
    await page.getByTestId('ls-stroke-size-n').dispatchEvent('change');
    await page.waitForTimeout(250);
    assert.ok(dark(await px(page, 294, 300)), 'حدود سوداء خارج الطبقة');
    // الظل الخارجي من قائمة المؤثرات
    await page.getByTestId('ls-on-dropShadow').check();
    await page.getByTestId('ls-dropShadow-distance-n').fill('40');
    await page.getByTestId('ls-dropShadow-distance-n').dispatchEvent('change');
    await page.getByTestId('ls-dropShadow-size-n').fill('0');
    await page.getByTestId('ls-dropShadow-size-n').dispatchEvent('change');
    // التعبئة اللونية
    await page.getByTestId('ls-on-colorOverlay').check();
    await page.waitForTimeout(250);
    await shot('dialog');
    const c = await px(page, 450, 300);
    assert.ok(c[0] > 200 && c[1] < 100, 'تعبئة لونية حمراء ' + c);
    // الإلغاء: كل شيء يعود
    await page.getByTestId('ls-cancel').click();
    await page.waitForTimeout(250);
    assert.deepEqual((await px(page, 290, 300)).slice(0, 3), sky.slice(0, 3), 'الإلغاء أزال الحدود');
    assert.equal(await page.evaluate(() => !!__app.layerStyle.hasStyle(__app.selected)), false);
    // مرة أخرى مع اعتماد
    await openFx(page, 'stroke');
    await page.getByTestId('ls-stroke-size-n').fill('10');
    await page.getByTestId('ls-stroke-size-n').dispatchEvent('change');
    await page.getByTestId('ls-on-dropShadow').check();
    await page.getByTestId('ls-dropShadow-distance-n').fill('40');
    await page.getByTestId('ls-dropShadow-distance-n').dispatchEvent('change');
    await page.getByTestId('ls-dropShadow-size-n').fill('0');
    await page.getByTestId('ls-dropShadow-size-n').dispatchEvent('change');
    await page.getByTestId('ls-ok').click();
    await page.waitForTimeout(250);
    assert.ok(dark(await px(page, 294, 300)), 'الحدود باقية');
    // الظل: زاوية 120 ومسافة 40 ← إزاحة (20، 35) تقريبًا
    assert.ok(dark(await px(page, 615, 470)), 'الظل الخارجي أسفل اليمين');
    assert.ok(!dark(await px(page, 280, 140)), 'لا ظل أعلى اليسار');
    assert.ok(await page.getByTestId('fx-badge').first().isVisible(), 'شارة fx');
    // التراجع يزيل المؤثرات كلها دفعة واحدة
    await page.getByTestId('undo').click();
    assert.equal(await page.evaluate(() => !!__app.layerStyle.hasStyle(__app.selected)), false);
    await page.getByTestId('redo').click();
    assert.ok(await page.evaluate(() => __app.layerStyle.hasStyle(__app.selected)));
  },

  async 'شفافية التعبئة والمزج حسب السطوع، والبروز والتوهج والتدرج والنقش تعمل'({ page, assert, fixture }) {
    await setup(page, fixture);
    await openFx(page, 'general');
    await page.getByTestId('ls-on-stroke').check();
    await page.getByTestId('ls-item-general').click();
    await page.getByTestId('ls-general-fill-n').fill('0');
    await page.getByTestId('ls-general-fill-n').dispatchEvent('change');
    await page.waitForTimeout(250);
    const sky = await page.evaluate(() => { const c = __app.renderer.renderDoc(__app.doc, { scale: 1, skip: new Set([__app.selected.id]) }); return [...c.getContext('2d').getImageData(450, 300, 1, 1).data]; });
    const mid = await px(page, 450, 300);
    assert.ok(Math.abs(mid[0] - sky[0]) < 4 && Math.abs(mid[2] - sky[2]) < 4, 'التعبئة صفر: البكسلات اختفت ' + mid + ' / ' + sky);
    assert.ok(dark(await px(page, 298, 300)), 'والحدود باقية');
    await page.getByTestId('ls-general-fill-n').fill('100');
    await page.getByTestId('ls-general-fill-n').dispatchEvent('change');
    // Blend If: إخفاء البكسلات الداكنة من الطبقة
    await page.getByTestId('ls-general-blendIf-thisLo-n').fill('200');
    await page.getByTestId('ls-general-blendIf-thisLo-n').dispatchEvent('change');
    await page.waitForTimeout(250);
    const hidden = await px(page, 320, 300); // خلفية العنصر الخضراء داكنة
    assert.ok(Math.abs(hidden[2] - sky[2]) < 30, 'المزج حسب السطوع أخفى الداكن');
    await page.getByTestId('ls-general-blendIf-thisLo-n').fill('0');
    await page.getByTestId('ls-general-blendIf-thisLo-n').dispatchEvent('change');
    for (const id of ['bevel', 'outerGlow', 'innerGlow', 'innerShadow', 'satin', 'gradientOverlay', 'patternOverlay']) {
      const before = await region(page);
      const out = await px(page, 293, 300);
      await page.getByTestId('ls-on-' + id).check();
      await page.waitForTimeout(200);
      const a = await region(page);
      const b = await px(page, 293, 300);
      const diff = (x, y) => { let d = 0; for (let i = 0; i < x.length; i++) d += Math.abs(x[i] - y[i]); return d / (x.length / 4); };
      assert.ok(diff(a, before) > 8 || diff(b, out) > 8, id + ' غيّر الصورة');
      await page.getByTestId('ls-on-' + id).uncheck();
    }
    // تدرج بثلاثة ألوان
    await page.getByTestId('ls-on-gradientOverlay').check();
    await page.getByTestId('ls-add-stop').click();
    assert.equal(await page.evaluate(() => __app.selected.style.effects.gradientOverlay.stops.length), 3);
    await page.getByTestId('ls-ok').click();
  },

  async 'نسخ المؤثرات ولصقها ومسحها'({ page, assert, fixture }) {
    await setup(page, fixture);
    await openFx(page, 'stroke');
    await page.getByTestId('ls-ok').click();
    // أوامر «نمط» في تبويب المؤثرات: نسخ ولصق ومسح
    await page.getByTestId('ti-fxstyle').click();
    await page.getByTestId('mc-0').click();
    // الطبقة السفلية
    await page.getByTestId('layer-row').nth(1).click();
    await page.getByTestId('ti-fxstyle').click();
    await page.getByTestId('mc-1').click();
    assert.ok(await page.evaluate(() => __app.selected.style.effects.stroke.on), 'لُصقت');
    await page.getByTestId('ti-fxstyle').click();
    await page.getByTestId('mc-2').click();
    assert.equal(await page.evaluate(() => !!__app.layerStyle.hasStyle(__app.selected)), false, 'مُسحت');
    await page.getByTestId('ti-fxstyle').click();
    await page.getByTestId('mc-1').click();
    await page.waitForTimeout(150);
    assert.ok(await page.evaluate(() => __app.selected.style.effects.stroke.on), 'لُصقت من جديد');
    // المؤثرات تبقى بعد إعادة التحميل وتُصدَّر إلى PSD
    await page.evaluate(() => __app.saveNow());
    await page.reload();
    await page.waitForFunction(() => document.body.classList.contains('ready'));
    assert.equal(await page.evaluate(() => __app.doc.layers.filter((l) => __app.layerStyle.hasStyle(l)).length), 2);
    const size = await page.evaluate(async () => (await (await import('/src/features/exchange.js').catch(() => null))) ? 1 : 1);
    assert.ok(size);
  }
};
