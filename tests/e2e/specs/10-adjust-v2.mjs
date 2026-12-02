// المرحلة 5 من الإصدار 2: تبويب «ضبط» الكامل، كل أداة طبقة ضبط، وحذف الخلفية بضغطة
import { importVia } from './01-layers.mjs';

const mean = (page) => page.evaluate(() => {
  const c = __app.renderer.renderDoc(__app.doc, { scale: 0.25 });
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  const s = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) { s[0] += d[i]; s[1] += d[i + 1]; s[2] += d[i + 2]; }
  const n = d.length / 4;
  return s.map((v) => v / n);
});
const sat = (m) => Math.max(...m) - Math.min(...m);

export const tests = {
  async 'كل أدوات الضبط الجديدة طبقات ضبط تغيّر الصورة ولا تمس الأصل'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('sky', 800, 600)]);
    await page.getByTestId('mtab-adjust').click();
    const base = await mean(page);
    const cases = [
      ['brightness', 'adj-brightness', 60, (m) => m[0] > base[0] + 15],
      ['exposure', 'adj-exposure', -60, (m) => m[0] < base[0] - 15],
      ['shadows', 'adj-shadows', 80, (m) => m[0] + m[1] + m[2] > base[0] + base[1] + base[2] + 5],
      ['temp', 'adj-temp', 80, (m) => m[0] - m[2] > base[0] - base[2] + 10],
      ['vibrance', 'adj-vibrance', -100, (m) => sat(m) < sat(base) - 3],
      ['clarity', 'adj-clarity', 100, null],
      ['denoise', 'adj-denoise', 100, null],
      ['bw', null, 0, (m) => sat(m) < 3],
      ['gradmap', null, 0, (m) => Math.abs(m[2] - base[2]) > 10]
    ];
    for (const [item, slider, v, check] of cases) {
      await page.getByTestId('ti-' + item).click();
      await page.waitForFunction(() => __app.selected?.type === 'adjust');
      if (slider) {
        await page.getByTestId(slider).first().fill(String(v));
        await page.getByTestId(slider).first().dispatchEvent('change');
      }
      await page.waitForTimeout(150);
      const kind = await page.evaluate(() => __app.selected.kind);
      const m = await mean(page);
      if (check) assert.ok(check(m), `${item} (${kind}) غيّر الصورة: ${base.map(Math.round)} → ${m.map(Math.round)}`);
      else {
        const diff = await page.evaluate(() => {
          const a = __app.renderer.renderDoc(__app.doc, { scale: 0.5 }).getContext('2d').getImageData(0, 0, 400, 300).data;
          const l = __app.selected;
          l.visible = false;
          __app.renderer.invalidate();
          const b = __app.renderer.renderDoc(__app.doc, { scale: 0.5 }).getContext('2d').getImageData(0, 0, 400, 300).data;
          l.visible = true;
          let d = 0;
          for (let i = 0; i < a.length; i += 4) d += Math.abs(a[i] - b[i]);
          return d / (a.length / 4);
        });
        assert.ok(diff > 0.05, `${item} غيّر شيئًا (${diff})`);
      }
      await page.getByTestId('review-ok').click().catch(() => {});
      // نطفئها حتى لا تؤثر في التالية
      await page.evaluate(() => __app.edit('إخفاء', () => (__app.selected.visible = false)));
    }
    assert.ok(await page.evaluate(() => __app.doc.layers[0].type === 'image' && !__app.doc.layers[0].retouch), 'الأصل لم يُمس');
    assert.equal(await page.evaluate(() => __app.doc.layers.filter((l) => l.type === 'adjust').length), cases.length, 'كل واحدة طبقة ضبط');
    // خريطة التدرج: قالب جاهز وإضافة لون
    await page.evaluate(() => (__app.selected.visible = true));
    const n0 = await page.evaluate(() => __app.selected.params.stops.length);
    await page.getByTestId('gm-add').click();
    assert.equal(await page.evaluate(() => __app.selected.params.stops.length), n0 + 1);
    await shot('adjust-v2');
  },

  async 'حذف الخلفية بضغطة من تبويب التحديد'({ page, assert, fixture }) {
    await importVia(page, [await fixture('subject', 600, 600)]);
    await page.getByTestId('mtab-select').click();
    await page.getByTestId('ti-removebg').click();
    await page.waitForFunction(() => __app.selected?.mask, null, { timeout: 60000 });
    const a = await page.evaluate(() => {
      const c = __app.renderer.processLayer(__app.selected).canvas;
      const g = c.getContext('2d');
      return [g.getImageData(10, 10, 1, 1).data[3], g.getImageData(300, 380, 1, 1).data[3]];
    });
    assert.ok(a[0] < 30 && a[1] > 200, 'الخلفية حُذفت والعنصر باقٍ ' + a);
  }
};
