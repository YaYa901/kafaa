import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, Client } from './helpers.js';

const inputs = {
  horizonYears: 8,
  discountRatePct: 22,
  tariffGrowthPct: 20,
  baseMonthlyKwh: 250,
  a: { name: 'عادي', price: 32000, watts: 1400, hoursPerDay: 8, monthsPerYear: 5, lifetimeYears: 10, maintenancePerYear: 600 },
  b: { name: 'إنفرتر', price: 41000, watts: 900, hoursPerDay: 8, monthsPerYear: 5, lifetimeYears: 10, maintenancePerYear: 400 },
};

test('الصفحة الرئيسية بتفتح وفيها المثال', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  const page = await client.request('/');
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('كفاءة'));
  assert.ok(page.text.includes('أوفر'));
});

test('الحساب من غير تسجيل دخول شغال', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.request('/');
  const res = await client.request('/api/compare', { method: 'POST', headers: { 'x-csrf': client.csrf }, body: { inputs } });
  assert.equal(res.status, 200);
  const data = JSON.parse(res.text);
  assert.equal(data.ok, true);
  assert.ok(['a', 'b', 'tie'].includes(data.result.verdict));
});

test('الكتابة من غير توكن CSRF بترفض', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.request('/');
  const res = await client.request('/api/compare', { method: 'POST', body: { inputs } });
  assert.equal(res.status, 403);
});

test('الحفظ والتعديل والحذف بحساب', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const saved = await client.request('/api/comparisons', { method: 'POST', headers: { 'x-csrf': client.csrf }, body: { name: 'تكييف الأوضة', inputs } });
  assert.equal(saved.status, 201);
  const { comparisonId, url } = JSON.parse(saved.text);
  const page = await client.request(url);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('تكييف الأوضة'));
  const updated = await client.request(`/api/comparisons/${comparisonId}/update`, { method: 'POST', headers: { 'x-csrf': client.csrf }, body: { name: 'تكييف الأوضة — محدث', inputs: { ...inputs, horizonYears: 12 } } });
  assert.equal(updated.status, 200);
  const removed = await client.request(`/app/c/${comparisonId}/delete`, { method: 'POST', form: true, body: { _csrf: client.csrf } });
  assert.equal(removed.status, 302);
  const count = await server.db.execute({ sql: 'SELECT COUNT(*) AS n FROM comparisons' });
  assert.equal(Number(count.rows[0].n), 0);
});

test('مستخدم تاني مش بيشوف مقارنة غيره', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const owner = new Client(server.base);
  await owner.signup('منى', 'mona@example.com', 'kafaa-demo-2026');
  const saved = await owner.request('/api/comparisons', { method: 'POST', headers: { 'x-csrf': owner.csrf }, body: { name: 'خاصة', inputs } });
  const { comparisonId } = JSON.parse(saved.text);
  const other = new Client(server.base);
  await other.signup('أحمد', 'ahmed@example.com', 'kafaa-demo-2026');
  assert.equal((await other.request(`/app/c/${comparisonId}`)).status, 404);
  assert.equal((await other.request(`/api/comparisons/${comparisonId}/update`, { method: 'POST', headers: { 'x-csrf': other.csrf }, body: { name: 'محاولة', inputs } })).status, 404);
});

test('لينك المشاركة بيقرأ من غير حساب وبيموت مع الحذف', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const saved = await client.request('/api/comparisons', { method: 'POST', headers: { 'x-csrf': client.csrf }, body: { name: 'مشتركة', inputs } });
  const { comparisonId } = JSON.parse(saved.text);
  const shared = await client.request(`/api/comparisons/${comparisonId}/share`, { method: 'POST', headers: { 'x-csrf': client.csrf } });
  const { url } = JSON.parse(shared.text);
  const guest = new Client(server.base);
  const page = await guest.request(url);
  assert.equal(page.status, 200);
  assert.ok(page.text.includes('مقارنة مشتركة'));
  assert.equal((await guest.request('/s/not-a-token')).status, 404);
  await client.request(`/app/c/${comparisonId}/delete`, { method: 'POST', form: true, body: { _csrf: client.csrf } });
  assert.equal((await guest.request(url)).status, 404);
});

test('الصفحات المحمية بتحول للدخول', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  assert.equal((await client.request('/app')).status, 302);
  assert.equal((await client.request('/new')).status, 302);
});

test('الدخول بكلمة مرور غلط بيترفض', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup('منى', 'mona@example.com', 'kafaa-demo-2026');
  const other = new Client(server.base);
  await other.request('/login');
  assert.equal((await other.request('/login', { method: 'POST', form: true, body: { _csrf: other.csrf, email: 'mona@example.com', password: 'wrong' } })).status, 400);
  assert.equal((await other.request('/login', { method: 'POST', form: true, body: { _csrf: other.csrf, email: 'mona@example.com', password: 'kafaa-demo-2026' } })).status, 302);
});

test('كل فورم في الصفحة شايل توكن CSRF صح والخروج بيشتغل', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const page = await client.request('/new');
  const fields = [...page.text.matchAll(/name="_csrf" value="([^"]*)"/g)].map((match) => match[1]);
  assert.ok(fields.length >= 2);
  assert.ok(fields.every((value) => value === client.csrf));
  assert.equal((await client.request('/logout', { method: 'POST', form: true, body: { _csrf: client.csrf } })).status, 302);
  assert.equal((await client.request('/app')).status, 302);
});

test('الحفظ من غير اسم بيترفض', async (t) => {
  const server = await startServer();
  t.after(() => server.close());
  const client = new Client(server.base);
  await client.signup();
  const res = await client.request('/api/comparisons', { method: 'POST', headers: { 'x-csrf': client.csrf }, body: { name: '', inputs } });
  assert.equal(res.status, 400);
  assert.ok(JSON.parse(res.text).errors.length > 0);
});
