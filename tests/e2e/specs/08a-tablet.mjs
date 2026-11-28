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
