import express from 'express';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadEnvFile } from './src/env.js';
import * as store from './src/db.js';
import { compare, normalizeInputs, DEFAULTS } from './src/engine.js';
import { hashPassword, verifyPassword, newToken, parseCookies, sessionCookie, clearCookie, validateSignup } from './src/auth.js';
import { landingPage, authPage, dashboardPage, newPage, comparisonPage, sharePage, privacyPage, notFoundPage } from './src/views.js';

loadEnvFile();

const here = dirname(fileURLToPath(import.meta.url));
const SECURE_COOKIES = process.env.NODE_ENV === 'production';

function limiter({ limit = 60, windowMs = 60_000 } = {}) {
  const buckets = new Map();
  return (req, res, next) => {
    const key = req.ip || 'unknown';
    const stamp = Date.now();
    const bucket = buckets.get(key);
    if (!bucket || stamp - bucket.start > windowMs) {
      buckets.set(key, { start: stamp, count: 1 });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      if (req.path.startsWith('/api/')) return res.status(429).json({ ok: false, error: 'rate_limited', message: 'حاول تاني بعد شوية.' });
      return res.status(429).type('text').send('حاول تاني بعد شوية.');
    }
    next();
  };
}

const clean = (value) => String(value ?? '').trim().replace(/\s+/g, ' ');

export function validateComparison(payload) {
  const errors = [];
  const name = clean(payload?.name);
  if (name.length < 2) errors.push('اكتب اسم للمقارنة.');
  if (name.length > 80) errors.push('الاسم طويل أوي.');
  const inputs = normalizeInputs(payload?.inputs ?? {});
  if (inputs.a.price <= 0 || inputs.b.price <= 0) errors.push('اكتب سعر الجهازين.');
  if (inputs.a.watts <= 0 || inputs.b.watts <= 0) errors.push('اكتب قدرة الجهازين بالواط.');
  if (inputs.a.monthsPerYear < 1 || inputs.b.monthsPerYear < 1) errors.push('عدد شهور التشغيل مش صح.');
  return { errors, value: { name, inputs } };
}

export function createApp({ db, secureCookies = SECURE_COOKIES } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
    if (!req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    next();
  });
  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(express.static(join(here, 'public'), { maxAge: '1h', index: false }));

  app.use((req, res, next) => {
    const cookies = parseCookies(req.headers.cookie || '');
    let csrf = cookies.ct;
    if (!csrf || !/^[a-f0-9]{32,64}$/.test(csrf)) {
      csrf = randomBytes(24).toString('hex');
      const flags = ['Path=/', 'SameSite=Lax', 'Max-Age=2592000'];
      if (secureCookies) flags.push('Secure');
      res.append('Set-Cookie', `ct=${csrf}; ${flags.join('; ')}`);
    }
    req.csrf = csrf;
    next();
  });
  app.use((req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      const sent = req.get('x-csrf') || req.body?._csrf || '';
      if (String(sent) !== req.csrf) return res.status(403).json({ ok: false, error: 'csrf', message: 'الصفحة قديمة، حدّثها وحاول تاني.' });
    }
    next();
  });
  app.use(async (req, res, next) => {
    try {
      req.user = await store.findSessionUser(db, parseCookies(req.headers.cookie || '').sid);
      next();
    } catch (error) {
      next(error);
    }
  });

  const requireUser = (req, res, next) => (req.user ? next() : res.redirect('/login'));
  const authLimiter = limiter({ limit: 20, windowMs: 10 * 60_000 });
  const writeLimiter = limiter({ limit: 120, windowMs: 60_000 });
  const calcLimiter = limiter({ limit: 90, windowMs: 60_000 });

  app.get('/healthz', (req, res) => res.json({ ok: true }));
  app.get('/', (req, res) => res.type('html').send(landingPage({ user: req.user, csrf: req.csrf, demo: compare(DEFAULTS) })));
  app.get('/privacy', (req, res) => res.type('html').send(privacyPage({ user: req.user, csrf: req.csrf })));

  app.get('/signup', (req, res) => {
    if (req.user) return res.redirect('/app');
    res.type('html').send(authPage({ mode: 'signup', csrf: req.csrf, errors: [], value: {} }));
  });
  app.post('/signup', authLimiter, async (req, res, next) => {
    try {
      const { errors, value } = validateSignup(req.body);
      if (errors.length) return res.status(400).type('html').send(authPage({ mode: 'signup', csrf: req.csrf, errors, value: req.body }));
      if (await store.findUserByEmail(db, value.email)) {
        return res.status(400).type('html').send(authPage({ mode: 'signup', csrf: req.csrf, errors: ['البريد ده مسجّل بالفعل. جرّب تدخل.'], value: req.body }));
      }
      const user = await store.createUser(db, { name: value.name, email: value.email, passwordHash: hashPassword(value.password) });
      const token = newToken();
      await store.createSession(db, user.id, token);
      res.append('Set-Cookie', sessionCookie(token, { secure: secureCookies }));
      res.redirect('/app');
    } catch (error) {
      next(error);
    }
  });

  app.get('/login', (req, res) => {
    if (req.user) return res.redirect('/app');
    res.type('html').send(authPage({ mode: 'login', csrf: req.csrf, errors: [], value: {} }));
  });
  app.post('/login', authLimiter, async (req, res, next) => {
    try {
      const email = clean(req.body?.email).toLowerCase();
      const password = String(req.body?.password ?? '');
      const user = await store.findUserByEmail(db, email);
      if (!user || !verifyPassword(password, user.password_hash)) {
        return res.status(400).type('html').send(authPage({ mode: 'login', csrf: req.csrf, errors: ['البريد أو كلمة المرور مش مطابقين.'], value: { email } }));
      }
      const token = newToken();
      await store.createSession(db, user.id, token);
      res.append('Set-Cookie', sessionCookie(token, { secure: secureCookies }));
      res.redirect('/app');
    } catch (error) {
      next(error);
    }
  });

  app.post('/logout', async (req, res, next) => {
    try {
      await store.deleteSession(db, parseCookies(req.headers.cookie || '').sid);
      res.append('Set-Cookie', clearCookie());
      res.redirect('/');
    } catch (error) {
      next(error);
    }
  });

  app.get('/new', requireUser, (req, res) => {
    res.type('html').send(newPage({ user: req.user, csrf: req.csrf, defaults: DEFAULTS }));
  });

  app.post('/api/compare', calcLimiter, (req, res) => {
    try {
      const result = compare(req.body?.inputs ?? {});
      res.json({ ok: true, result });
    } catch (error) {
      res.status(400).json({ ok: false, error: 'bad_input' });
    }
  });

  app.get('/app', requireUser, async (req, res, next) => {
    try {
      const rows = await store.listComparisons(db, req.user.id);
      const list = rows.map((row) => {
        const result = compare(row.inputs);
        return { ...row, verdict: result.verdict, difference: result.difference, payback: result.paybackYears, aName: result.inputs.a.name, bName: result.inputs.b.name };
      });
      res.type('html').send(dashboardPage({ user: req.user, csrf: req.csrf, comparisons: list }));
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/comparisons', requireUser, writeLimiter, async (req, res, next) => {
    try {
      const { errors, value } = validateComparison(req.body);
      if (errors.length) return res.status(400).json({ ok: false, error: 'validation', errors });
      const comparison = await store.createComparison(db, req.user.id, value);
      res.status(201).json({ ok: true, comparisonId: comparison.id, url: `/app/c/${comparison.id}` });
    } catch (error) {
      next(error);
    }
  });

  const loadComparison = async (req, res, next) => {
    try {
      const comparison = await store.findComparisonForUser(db, Number(req.params.id), req.user.id);
      if (!comparison) return res.status(404).type('html').send(notFoundPage({ user: req.user, csrf: req.csrf }));
      req.comparison = comparison;
      next();
    } catch (error) {
      next(error);
    }
  };

  app.get('/app/c/:id', requireUser, loadComparison, (req, res) => {
    const result = compare(req.comparison.inputs);
    res.type('html').send(comparisonPage({
      user: req.user,
      csrf: req.csrf,
      comparison: req.comparison,
      result,
      shareUrl: req.comparison.share_token ? `/s/${req.comparison.share_token}` : null,
    }));
  });

  app.post('/api/comparisons/:id/update', requireUser, loadComparison, writeLimiter, async (req, res, next) => {
    try {
      const { errors, value } = validateComparison(req.body);
      if (errors.length) return res.status(400).json({ ok: false, error: 'validation', errors });
      await store.updateComparison(db, req.comparison.id, value);
      res.json({ ok: true });
    } catch (error) {
      next(error);
    }
  });

  app.post('/api/comparisons/:id/share', requireUser, loadComparison, writeLimiter, async (req, res, next) => {
    try {
      const token = await store.ensureShareToken(db, req.comparison.id);
      res.json({ ok: true, url: `/s/${token}` });
    } catch (error) {
      next(error);
    }
  });

  app.post('/app/c/:id/delete', requireUser, loadComparison, writeLimiter, async (req, res, next) => {
    try {
      await store.deleteComparison(db, req.comparison.id);
      res.redirect('/app');
    } catch (error) {
      next(error);
    }
  });

  app.get('/s/:token', async (req, res, next) => {
    try {
      const token = String(req.params.token ?? '');
      if (!/^[a-f0-9]{64}$/.test(token)) return res.status(404).type('html').send(notFoundPage({ user: req.user, csrf: req.csrf }));
      const comparison = await store.findComparisonByToken(db, token);
      if (!comparison) return res.status(404).type('html').send(notFoundPage({ user: req.user, csrf: req.csrf }));
      res.type('html').send(sharePage({ comparison, result: compare(comparison.inputs), token }));
    } catch (error) {
      next(error);
    }
  });

  app.use((req, res) => {
    res.status(404).type('html').send(notFoundPage({ user: req.user, csrf: req.csrf }));
  });
  app.use((error, req, res, next) => {
    console.error('[kafaa]', error?.message);
    if (res.headersSent) return next(error);
    res.status(500).json({ ok: false, error: 'server_error', message: 'حصلت مشكلة عندنا. جرّب تاني.' });
  });

  return app;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = await store.openDb({ url: process.env.DATABASE_URL || 'file:./data/kafaa.db', authToken: process.env.DATABASE_AUTH_TOKEN });
  const app = createApp({ db });
  const port = Number(process.env.PORT || 3000);
  app.listen(port, () => console.log(`kafaa on :${port}`));
}
