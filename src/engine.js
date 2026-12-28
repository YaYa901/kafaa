/**
 * محرك مقارنة جهازين بالتكلفة الحقيقية.
 * كل الفلوس بالقروش (أعداد صحيحة). الكهرباء بتتحسب بالسعر الحدّي الحقيقي:
 * الزيادة في فاتورتك انت لما الجهاز يشتغل، مش سعر الكيلو المتوسط.
 */
import { monthlyBillPiasters, marginalCostPiasters, TARIFF } from './tariff.js';

export const DEFAULTS = {
  horizonYears: 8,
  discountRatePct: 22,
  tariffGrowthPct: 20,
  baseMonthlyKwh: 250,
  a: { name: 'التكييف العادي', price: 32000, watts: 1400, hoursPerDay: 8, monthsPerYear: 5, lifetimeYears: 10, maintenancePerYear: 600 },
  b: { name: 'التكييف الإنفرتر', price: 41000, watts: 900, hoursPerDay: 8, monthsPerYear: 5, lifetimeYears: 10, maintenancePerYear: 400 },
};

const DAYS_PER_MONTH = 365 / 12;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const num = (value, fallback) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export function normalizeDevice(raw = {}, fallback = DEFAULTS.a) {
  return {
    name: String(raw.name ?? fallback.name).slice(0, 60),
    price: clamp(num(raw.price, fallback.price), 0, 100_000_000),
    watts: clamp(num(raw.watts, fallback.watts), 1, 20_000),
    hoursPerDay: clamp(num(raw.hoursPerDay, fallback.hoursPerDay), 0, 24),
    monthsPerYear: clamp(num(raw.monthsPerYear, fallback.monthsPerYear), 1, 12),
    lifetimeYears: clamp(Math.round(num(raw.lifetimeYears, fallback.lifetimeYears)), 1, 25),
    maintenancePerYear: clamp(num(raw.maintenancePerYear, fallback.maintenancePerYear), 0, 10_000_000),
  };
}

export function normalizeInputs(raw = {}) {
  return {
    horizonYears: clamp(Math.round(num(raw.horizonYears, DEFAULTS.horizonYears)), 1, 25),
    discountRatePct: clamp(num(raw.discountRatePct, DEFAULTS.discountRatePct), 0, 60),
    tariffGrowthPct: clamp(num(raw.tariffGrowthPct, DEFAULTS.tariffGrowthPct), -20, 100),
    baseMonthlyKwh: clamp(num(raw.baseMonthlyKwh, DEFAULTS.baseMonthlyKwh), 0, 20000),
    a: normalizeDevice(raw.a, DEFAULTS.a),
    b: normalizeDevice(raw.b, DEFAULTS.b),
  };
}

/** كيلووات ساعة في الشهر للجهاز. */
export function monthlyKwh(device, hoursPerDay = device.hoursPerDay) {
  return (device.watts / 1000) * hoursPerDay * DAYS_PER_MONTH;
}

/** تكلفة كهرباء الجهاز في أول سنة (بالقروش) على سعرك الحدّي الحقيقي. */
export function yearlyElectricityPiasters(device, baseMonthlyKwh, hoursPerDay = device.hoursPerDay, tariff = TARIFF) {
  const kwh = monthlyKwh(device, hoursPerDay);
  const marginal = marginalCostPiasters(baseMonthlyKwh, kwh, tariff);
  return Math.round(marginal.piasters * device.monthsPerYear);
}

/** التكلفة الكاملة على مدى السنوات: السعر + الكهرباء + الصيانة، اسميًا وخصمًا للوقت. */
export function deviceCost(device, inputs, hoursPerDay = device.hoursPerDay, options = {}) {
  const growth = (options.tariffGrowthPct ?? inputs.tariffGrowthPct) / 100;
  const rate = inputs.discountRatePct / 100;
  const years = inputs.horizonYears;
  const firstYear = yearlyElectricityPiasters(device, inputs.baseMonthlyKwh, hoursPerDay);
  const maintenance = Math.round(device.maintenancePerYear * 100);
  let nominal = Math.round(device.price * 100);
  let present = Math.round(device.price * 100);
  const rows = [];
  for (let year = 0; year < years; year += 1) {
    const electricity = Math.round(firstYear * Math.pow(1 + growth, year));
    const yearCost = electricity + maintenance;
    nominal += yearCost;
    present += yearCost / Math.pow(1 + rate, year);
    rows.push({ year: year + 1, electricity, maintenance, cumulativeNominal: nominal });
  }
  return { rows, nominal, present: Math.round(present), firstYearElectricity: firstYear, maintenance };
}

const difference = (inputs, options, hoursPerDay) => {
  const a = deviceCost(inputs.a, inputs, hoursPerDay, options);
  const b = deviceCost(inputs.b, inputs, hoursPerDay, options);
  return a.present - b.present;
};

/** بحث ثنائي على أي متغير: بيدوّر على القيمة اللي عندها الطرفين متساويين. */
function bisect(fn, low, high, tolerance = 1) {
  let lo = low;
  let hi = high;
  let flo = fn(lo);
  let fhi = fn(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi)) return null;
  if (flo === 0) return lo;
  if (fhi === 0) return hi;
  if (flo > 0 === fhi > 0) return null;
  for (let i = 0; i < 80 && hi - lo > tolerance; i += 1) {
    const mid = (lo + hi) / 2;
    const fmid = fn(mid);
    if (fmid === 0) return mid;
    if (fmid > 0 === flo > 0) {
      lo = mid;
      flo = fmid;
    } else {
      hi = mid;
      fhi = fmid;
    }
  }
  return (lo + hi) / 2;
}

/** أول سنة تبقى فيها تكلفة التشغيل التراكمية للطرف التاني أوفر من فرق السعر. */
function paybackYears(a, b, gapPiasters) {
  if (gapPiasters <= 0) return 0;
  let saved = 0;
  for (let index = 0; index < a.rows.length; index += 1) {
    saved += (a.rows[index].electricity + a.rows[index].maintenance) - (b.rows[index].electricity + b.rows[index].maintenance);
    if (saved >= gapPiasters) return index + 1;
  }
  return null;
}

export function compare(rawInputs) {
  const inputs = normalizeInputs(rawInputs);
  const a = deviceCost(inputs.a, inputs);
  const b = deviceCost(inputs.b, inputs);
  const diff = a.present - b.present; // موجب = B أوفر

  const hoursFlip = bisect((hours) => difference(inputs, {}, hours), 0, 24, 0.01);
  const growthFlip = bisect(
    (pct) => difference(inputs, { tariffGrowthPct: pct }, inputs.a.hoursPerDay),
    -20,
    200,
    0.05,
  );
  // أقصى سعر للجهاز B اللي عنده الطرفين بيتساووا (باقي الأرقام زي ما هي).
  const maxPriceForB = (a.present - deviceCost({ ...inputs.b, price: 0 }, inputs).present) / 100;

  const priceGap = Math.round(inputs.b.price * 100 - inputs.a.price * 100);
  const payback = diff > 0 ? paybackYears(a, b, priceGap) : null;

  return {
    inputs,
    tariff: { label: TARIFF.effectiveLabel, sourceUrl: TARIFF.sourceUrl },
    devices: {
      a: { ...a, monthlyKwh: monthlyKwh(inputs.a), lifetimeCost: deviceCost(inputs.a, { ...inputs, horizonYears: inputs.a.lifetimeYears }).present },
      b: { ...b, monthlyKwh: monthlyKwh(inputs.b), lifetimeCost: deviceCost(inputs.b, { ...inputs, horizonYears: inputs.b.lifetimeYears }).present },
    },
    verdict: diff > 0 ? 'b' : diff === 0 ? 'tie' : 'a',
    difference: Math.abs(diff) / 100,
    flips: {
      hoursPerDay: hoursFlip,
      maxPriceForB,
      priceHeadroom: maxPriceForB - inputs.b.price,
      tariffGrowthPct: growthFlip,
    },
    paybackYears: payback,
    priceGap: priceGap / 100,
  };
}
