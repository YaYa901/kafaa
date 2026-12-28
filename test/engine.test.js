import test from 'node:test';
import assert from 'node:assert/strict';
import { monthlyBillPiasters, marginalCostPiasters, TARIFF } from '../src/tariff.js';
import { compare, monthlyKwh, normalizeInputs, DEFAULTS } from '../src/engine.js';

test('الفاتورة بشرائح متراكمة + مقابل الخدمة', () => {
  assert.equal(monthlyBillPiasters(0).piasters, 300);
  assert.equal(monthlyBillPiasters(100).piasters, 50 * 68 + 50 * 87.36 + 600);
  assert.equal(monthlyBillPiasters(250).piasters, 50 * 68 + 50 * 87.36 + 100 * 106.4 + 50 * 173.6 + 2000);
});

test('السعر الحدّي بياخد فرق الخدمة في الحسبان', () => {
  const inside = marginalCostPiasters(250, 100);
  assert.equal(inside.piasters, 17360);
  assert.equal(Math.round(inside.perKwh), 174);
  const crossing = marginalCostPiasters(100, 50);
  assert.equal(crossing.piasters, 50 * 106.4 + 600);
  assert.ok(crossing.perKwh > TARIFF.blocks[1].rate);
});

test('الاستهلاك الشهري = القدرة × الساعات × أيام الشهر', () => {
  const kwh = monthlyKwh({ watts: 1400, hoursPerDay: 8 });
  assert.ok(Math.abs(kwh - 1.4 * 8 * (365 / 12)) < 1e-9);
});

test('جهاز بسعر أقل واستهلاك أعلى بيبقى أوفر لو مش بيشتغل', () => {
  const result = compare({ a: { ...DEFAULTS.a, hoursPerDay: 0 }, b: { ...DEFAULTS.b, hoursPerDay: 0 } });
  assert.equal(result.verdict, 'a');
  assert.equal(result.paybackYears, null);
});

test('الجهاز الموفر بيكسب مع الاستخدام الكتير', () => {
  const result = compare({ a: { ...DEFAULTS.a, hoursPerDay: 16 }, b: { ...DEFAULTS.b, hoursPerDay: 16 } });
  assert.equal(result.verdict, 'b');
  assert.ok(result.difference > 0);
  assert.ok(result.paybackYears >= 1);
});

test('نقطة التقليب في الساعات بتفصل بين الفايزين', () => {
  const result = compare({});
  const flip = result.flips.hoursPerDay;
  assert.ok(flip > 0 && flip < 24, 'لازم تكون ساعات حقيقية');
  const below = compare({ a: { ...DEFAULTS.a, hoursPerDay: flip - 1 }, b: { ...DEFAULTS.b, hoursPerDay: flip - 1 } });
  const above = compare({ a: { ...DEFAULTS.a, hoursPerDay: flip + 1 }, b: { ...DEFAULTS.b, hoursPerDay: flip + 1 } });
  assert.equal(below.verdict, 'a');
  assert.equal(above.verdict, 'b');
});

test('أقصى سعر للجهاز الموفر بيساوي الفرق بالظبط', () => {
  const result = compare({});
  assert.ok(Math.abs(result.flips.priceHeadroom - result.difference) < 1);
  const atMax = compare({ b: { ...DEFAULTS.b, price: Math.round(result.flips.maxPriceForB) } });
  assert.ok(Math.abs(atMax.difference) < 5, 'عند السعر الأقصى القرار بيتعادل تقريبًا');
});

test('لو ارتفاع التعريفة قلّ، فرق الكهرباء بيصغر والقرار بيتقلب', () => {
  const result = compare({});
  const flip = result.flips.tariffGrowthPct;
  assert.ok(flip > 0 && flip < 100);
  assert.equal(compare({ tariffGrowthPct: Math.max(0, flip - 3) }).verdict, 'a');
  assert.equal(compare({ tariffGrowthPct: flip + 3 }).verdict, 'b');
});

test('الاسترداد بيتحسب على فرق السعر مش على التكلفة كلها', () => {
  const result = compare({});
  const gap = result.inputs.b.price - result.inputs.a.price;
  assert.equal(result.priceGap, gap);
  assert.equal(result.paybackYears, 5);
});

test('المدخلات الغلط بتتظبط مش بتكسر الحساب', () => {
  const inputs = normalizeInputs({ horizonYears: 999, discountRatePct: -5, tariffGrowthPct: 400, baseMonthlyKwh: -20, a: { hoursPerDay: 99, watts: 0, price: 'x' } });
  assert.equal(inputs.horizonYears, 25);
  assert.equal(inputs.discountRatePct, 0);
  assert.equal(inputs.tariffGrowthPct, 100);
  assert.equal(inputs.baseMonthlyKwh, 0);
  assert.equal(inputs.a.hoursPerDay, 24);
  assert.equal(inputs.a.watts, 1);
  assert.equal(inputs.a.price, DEFAULTS.a.price);
});

test('سنة واحدة: المقارنة بتشتغل من غير صفوف زيادة', () => {
  const result = compare({ horizonYears: 1 });
  assert.equal(result.devices.a.rows.length, 1);
  assert.equal(result.devices.b.rows.length, 1);
});
