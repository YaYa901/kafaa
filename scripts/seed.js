/**
 * بيانات تجريبية للتطوير والصور بس.
 * بيرفض يشتغل في الإنتاج عشان مفيش حسابات وهمية على نسخة حقيقية.
 */
import { openDb, createUser, createComparison, ensureShareToken } from '../src/db.js';
import { hashPassword } from '../src/auth.js';

if (process.env.NODE_ENV === 'production') {
  console.error('السكربت ده للتطوير بس. مش بيشتغل في الإنتاج.');
  process.exit(1);
}

const url = process.env.DATABASE_URL || 'file:./data/kafaa.db';
const db = await openDb({ url });

const email = 'mona@example.com';
const existing = await db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [email] });
if (existing.rows.length) {
  console.log('الحساب التجريبي موجود بالفعل. مش هعمل حاجة.');
  process.exit(0);
}

const user = await createUser(db, { name: 'منى', email, passwordHash: hashPassword('kafaa-demo-2026') });
const inputs = {
  horizonYears: 8,
  discountRatePct: 22,
  tariffGrowthPct: 20,
  baseMonthlyKwh: 250,
  a: { name: 'تكييف عادي', price: 32000, watts: 1400, hoursPerDay: 8, monthsPerYear: 5, lifetimeYears: 10, maintenancePerYear: 600 },
  b: { name: 'تكييف إنفرتر', price: 41000, watts: 900, hoursPerDay: 8, monthsPerYear: 5, lifetimeYears: 10, maintenancePerYear: 400 },
};
const comparison = await createComparison(db, user.id, { name: 'تكييف الأوضة: عادي ولا إنفرتر', inputs });
const token = await ensureShareToken(db, comparison.id);
console.log(`تم. الحساب: ${email} / kafaa-demo-2026`);
console.log(`المقارنة: /app/c/${comparison.id}`);
console.log(`لينك المشاركة: /s/${token}`);
db.close();
