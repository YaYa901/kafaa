/**
 * تعريفة الكهرباء المنزلية المصرية، بالقروش لكل كيلووات ساعة،
 * مع مقابل خدمة العملاء بالجنيه حسب الشريحة اللي بيقع فيها الاستهلاك.
 * المصدر: فيتو — أسعار الشرائح ورسوم الخدمة (https://www.vetogate.com/5705982)
 * استهلاك يوليو 2026 (بتُحصّل في فاتورة أغسطس 2026). آخر تحديث للجدول: ديسمبر 2026.
 */
export const TARIFF = {
  effectiveLabel: 'شرائح يوليو 2026 (بتُحصّل في فاتورة أغسطس 2026)',
  sourceUrl: 'https://www.vetogate.com/5705982',
  blocks: [
    { upTo: 50, rate: 68 },
    { upTo: 100, rate: 87.36 },
    { upTo: 200, rate: 106.4 },
    { upTo: 350, rate: 173.6 },
    { upTo: 650, rate: 218.4 },
    { upTo: 1000, rate: 235.2 },
    { upTo: null, rate: 289 },
  ],
  serviceFees: [3, 6, 12, 20, 50, 60, 100],
};

const roundPiasters = (value) => Math.round(value);

/** تكلفة الاستهلاك الشهري بالقروش، بشرائح متراكمة + مقابل الخدمة للشريحة. */
export function monthlyBillPiasters(kwh, tariff = TARIFF) {
  const total = Math.max(0, Number(kwh) || 0);
  let rest = total;
  let last = 0;
  let cost = 0;
  let tier = 0;
  tariff.blocks.forEach((block, index) => {
    const top = block.upTo === null ? Infinity : block.upTo;
    const width = top - last;
    const take = Math.min(rest, width);
    if (take > 0) {
      cost += take * block.rate;
      rest -= take;
      tier = index;
    }
    last = top;
  });
  const fee = tariff.serviceFees?.[tier] ?? 0;
  return { piasters: roundPiasters(cost) + fee * 100, tier, fee };
}

/** الزيادة في الفاتورة لما الاستهلاك يزيد (سعر الكيلو الحدّي الحقيقي). */
export function marginalCostPiasters(baseKwh, extraKwh, tariff = TARIFF) {
  if (extraKwh <= 0) return { piasters: 0, perKwh: 0 };
  const before = monthlyBillPiasters(baseKwh, tariff).piasters;
  const after = monthlyBillPiasters(baseKwh + extraKwh, tariff).piasters;
  const piasters = after - before;
  return { piasters, perKwh: piasters / extraKwh };
}
