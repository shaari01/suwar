// واجهة التابلت 800×1280: التبويبات أعلى، والأدوات في عمود جانبي، والطبقات في الجانب الآخر
import { importVia } from './01-layers.mjs';
export const viewport = { width: 800, height: 1280 };
export const touch = true;

export const tests = {
  async 'التابلت: تبويبات أعلى وعمود أدوات ولوحة طبقات ظاهرة'({ page, assert, fixture, shot }) {
    assert.equal(await page.evaluate(() => document.body.dataset.ui), 'tablet');
    await importVia(page, [await fixture('sky', 900, 600)]);
    const tabs = await page.getByTestId('maintabs').boundingBox();
    const rail = await page.getByTestId('toolrail').boundingBox();
    const side = await page.getByTestId('side').boundingBox();
    assert.ok(tabs.y < 60, 'التبويبات أعلى');
    assert.ok(rail.x > 600 && rail.height > 600, 'عمود الأدوات على اليمين');
    assert.ok(side.x < 50 && side.width >= 240, 'الطبقات والخصائص على الجانب الآخر');
    assert.equal(await page.getByTestId('layerstrip').isVisible(), false);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    assert.equal(overflow, false);
    await page.getByTestId('mtab-repair').tap();
    assert.ok(await page.getByTestId('tool-retouch').isVisible());
    await shot('tablet');
  }
};

export const tests2 = {
  async 'التابلت: منزلقا الحجم والشفافية الجانبيان، والقلم يرسم فقط، وضغط القلم'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('subject', 600, 600)]);
    await page.getByTestId('tool-cut').click(); // فرشاة التحديد
    const vs = page.getByTestId('vsliders');
    await vs.waitFor();
    const s0 = await page.evaluate(() => __app.tool.size);
    const tr = await page.getByTestId('vs-size').boundingBox();
    await page.mouse.move(tr.x + tr.width / 2, tr.y + tr.height * 0.7);
    await page.mouse.down();
    await page.mouse.move(tr.x + tr.width / 2, tr.y + tr.height * 0.4, { steps: 6 });
    await page.mouse.up();
    const s1 = await page.evaluate(() => __app.tool.size);
    assert.ok(s1 > s0 + 30, `السحب لأعلى كبّر الفرشاة ${s0} → ${s1}`);
    const o = await page.getByTestId('vs-opacity').boundingBox();
    await page.mouse.move(o.x + o.width / 2, o.y + o.height * 0.3);
    await page.mouse.down();
    await page.mouse.move(o.x + o.width / 2, o.y + o.height * 0.8, { steps: 6 });
    await page.mouse.up();
    assert.ok(await page.evaluate(() => __app.tool.opacity) < 70, 'الشفافية نزلت');
    await shot('vsliders');
    // ضغط القلم
    const pr = await page.evaluate(() => {
      const c = __app.viewport.canvas.getBoundingClientRect();
      const f = (pointerType, pressure) => __app.viewport.makeEvt({ pointerType, pressure, clientX: c.x + 50, clientY: c.y + 50, button: 0 }).pr;
      return [f('pen', 0.3), f('pen', 1), f('touch', 0.3)];
    });
    assert.ok(pr[0] < 0.5 && pr[1] === 1 && pr[2] === 1, 'الضغط يؤثر للقلم فقط ' + pr);
    // القلم يرسم فقط: الإصبع يحرّك العرض ولا يرسم
    await page.getByTestId('pen-only').click();
    assert.equal(await page.evaluate(() => __app.penOnly), true);
    const n0 = await page.evaluate(() => __app.history.undoStack.length);
    const tx0 = await page.evaluate(() => __app.viewport.tx);
    const v = await page.getByTestId('viewport').boundingBox();
    const cdp = await page.context().newCDPSession(page);
    const x0 = v.x + v.width / 2, y0 = v.y + v.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: y0 }] });
    for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 - i * 15, y: y0 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => __app.history.undoStack.length), n0, 'الإصبع لم يرسم');
    assert.ok(Math.abs((await page.evaluate(() => __app.viewport.tx)) - tx0) > 40, 'الإصبع حرّك العرض');
    await page.getByTestId('pen-only').click();
  },

  async 'التابلت: طي اللوحات وتعويمها، وزر عزل الطبقة'({ page, assert, fixture, shot }) {
    await importVia(page, [await fixture('sky', 900, 600), await fixture('subject', 300, 300)]);
    const w0 = (await page.getByTestId('viewport').boundingBox()).width;
    await page.getByTestId('side-toggle').click();
    await page.waitForTimeout(200);
    assert.equal(await page.getByTestId('side').isVisible(), false, 'اللوحات مطوية');
    assert.ok((await page.getByTestId('viewport').boundingBox()).width > w0 + 200, 'اتسعت مساحة العمل');
    await page.getByTestId('side-toggle').click();
    await page.getByTestId('side-float').click();
    await page.waitForTimeout(200);
    const pos = await page.evaluate(() => getComputedStyle(document.querySelector('[data-testid=side]')).position);
    assert.equal(pos, 'fixed', 'لوحة عائمة');
    await page.getByTestId('side-float').click();
    await page.getByTestId('isolate').click();
    assert.equal(await page.evaluate(() => __app.fadeOpts()?.alpha), 0.3);
    assert.ok(await page.getByTestId('isolate-fade').isVisible());
    await shot('isolate');
    await page.getByTestId('isolate').click();
    assert.equal(await page.evaluate(() => __app.fadeOpts()), null);
  }
};
Object.assign(tests, tests2);
