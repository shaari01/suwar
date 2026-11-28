import { describe, it, expect } from 'vitest';
import { edt, hasStyle, defaultStyle, defaultEffect } from '../../src/features/layerstyle-engine.js';

describe('تحويل المسافة (للحدود والظلال والبروز)', () => {
  it('يحسب المسافة الإقليدية الدقيقة لأقرب نقطة', () => {
    const W = 9, H = 9;
    const g = new Float64Array(W * H).fill(1e20);
    g[4 * W + 4] = 0;
    edt(g, W, H);
    expect(g[4 * W + 4]).toBe(0);
    expect(g[4 * W + 7]).toBeCloseTo(3);
    expect(g[0]).toBeCloseTo(Math.hypot(4, 4));
  });
});

describe('شارة fx', () => {
  it('لا شارة بلا مؤثرات، وتظهر مع مؤثر فعّال أو تعبئة أقل من 100٪', () => {
    expect(hasStyle({})).toBe(false);
    const s = defaultStyle();
    expect(hasStyle({ style: s })).toBe(false);
    s.effects.stroke = defaultEffect('stroke');
    expect(hasStyle({ style: s })).toBe(true);
    s.effects.stroke.on = false;
    expect(hasStyle({ style: s })).toBe(false);
    s.fill = 50;
    expect(hasStyle({ style: s })).toBe(true);
  });
});
