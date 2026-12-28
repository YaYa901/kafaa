const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = (value) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(Number(value) || 0));
const money = (value) => `${num(value)} ج.م`;
const kwh = (value) => `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(Number(value) || 0))} ك.و.س`;
const hours = (value) => (value === null || value === undefined ? '—' : `${(Math.round(value * 10) / 10).toFixed(1)} ساعة`);

const navLink = (href, label, active) => `<a class="nav-link${active ? ' is-active' : ''}" href="${href}">${label}</a>`;
const csrfField = (csrf) => `<input type="hidden" name="_csrf" value="${esc(csrf)}">`;

function layout({ title, description, body, user = null, csrf = '', active = '', page = '', scripts = true }) {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#14231f">
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%2314231f'/%3E%3Cpath d='M9 21c0-7 4-11 14-11-1 9-6 12-11 12' fill='none' stroke='%23d8a15b' stroke-width='2.2' stroke-linejoin='round'/%3E%3C/svg%3E">
<link rel="stylesheet" href="/styles.css">
</head>
<body data-page="${esc(page)}">
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/">
      <span class="brand-mark">كفاءة</span>
      <span class="brand-note">تكلفة الجهاز الحقيقية</span>
    </a>
    <nav class="nav">
      ${user
        ? `${navLink('/app', 'مقارناتي', 'app')}
      <a class="nav-link" href="/new">مقارنة جديدة</a>
      <form method="post" action="/logout">${csrfField(csrf)}<button class="link-button" type="submit">خروج</button></form>`
        : `${navLink('/login', 'دخول', 'login')}
      <a class="btn btn-small" href="/signup">جرّب</a>`}
    </nav>
  </div>
</header>
<main>
${body}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <p class="small muted">كفاءة أداة حساب بأرقامك، مش نصيحة شراء ولا ضمان لتوفير. <a href="/privacy">الخصوصية</a></p>
  </div>
</footer>
${scripts ? '<script src="/app.js" defer></script>' : ''}
</body>
</html>`;
}

/** جدول المقارنة: الجهازين جنب بعض في كل سطر. */
function compareTable(result) {
  const { a, b } = result.devices;
  const rows = [
    ['السعر', money(result.inputs.a.price), money(result.inputs.b.price)],
    ['القدرة', `${num(result.inputs.a.watts)} واط`, `${num(result.inputs.b.watts)} واط`],
    ['الاستهلاك في الشهر', kwh(a.monthlyKwh), kwh(b.monthlyKwh)],
    ['زيادة الفاتورة في أول سنة', money(a.firstYearElectricity / 100), money(b.firstYearElectricity / 100)],
    ['الصيانة في السنة', money(result.inputs.a.maintenancePerYear), money(result.inputs.b.maintenancePerYear)],
    ['التكلفة الاسمية على المدة', money(a.nominal / 100), money(b.nominal / 100)],
    ['التكلفة بقيمة النهارده', money(a.present / 100), money(b.present / 100)],
    ['التكلفة على عمر الجهاز', money(a.lifetimeCost / 100), money(b.lifetimeCost / 100)],
  ];
  return `<div class="scroll-x"><table class="cmp-table">
    <thead><tr><th>البند</th><th>${esc(result.inputs.a.name)}</th><th>${esc(result.inputs.b.name)}</th></tr></thead>
    <tbody>${rows.map(([label, left, right]) => `<tr><td>${esc(label)}</td><td class="num">${left}</td><td class="num">${right}</td></tr>`).join('')}</tbody>
  </table></div>`;
}

function yearsTable(result) {
  const rows = result.devices.a.rows.map((row, index) => {
    const other = result.devices.b.rows[index];
    const gap = row.cumulativeNominal - other.cumulativeNominal;
    return `<tr><td>${row.year}</td><td class="num">${money(row.cumulativeNominal / 100)}</td><td class="num">${money(other.cumulativeNominal / 100)}</td><td class="num">${gap > 0 ? '+' : ''}${money(gap / 100)}</td></tr>`;
  }).join('');
  return `<div class="scroll-x"><table class="years-table">
    <thead><tr><th>السنة</th><th>إجمالي ${esc(result.inputs.a.name)}</th><th>إجمالي ${esc(result.inputs.b.name)}</th><th>الفرق</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>`;
}

/** الفقرة اللي بتقول إيه اللي يقلب القرار، بأرقام المستخدم. */
export function flipLines(result) {
  const { a, b } = result.inputs;
  const lines = [];
  const flipHours = result.flips.hoursPerDay;
  if (flipHours !== null && flipHours > 0 && flipHours < 24) {
    const cheaper = result.verdict === 'b' ? b.name : a.name;
    lines.push(`عند <strong class="num">${hours(flipHours)}</strong> في اليوم، الجهازين بيتساووا. أقل من كده <strong>${esc(a.name)}</strong> أوفر، وأكتر من كده <strong>${esc(b.name)}</strong> بيوفر — يعني <strong>${esc(cheaper)}</strong> هو اللي بيكسب في استخدامك الحالي.`);
  } else if (flipHours === null) {
    lines.push(`مفيش ساعة استخدام في اليوم بتقلب القرار: الفرق في السعر أكبر من أي توفير ممكن في الكهرباء، أو التوفير أكبر من أي فرق سعر.`);
  }
  if (Number.isFinite(result.flips.maxPriceForB)) {
    const head = result.flips.priceHeadroom;
    lines.push(head >= 0
      ? `<strong>${esc(b.name)}</strong> يستاهل تدفع فيه لحد <strong class="num">${money(result.flips.maxPriceForB)}</strong> بدل ${money(b.price)} — عند السعر ده القرار بيتعادل، وفوقه <strong>${esc(a.name)}</strong> يبقى أوفر.`
      : `<strong>${esc(b.name)}</strong> مش بيستاهل فرق سعره الحالي: أقصى سعر يخلي القرار متعادل هو <strong class="num">${money(result.flips.maxPriceForB)}</strong>، وهو أقل من سعره (${money(b.price)}).`);
  }
  if (result.flips.tariffGrowthPct !== null && result.flips.tariffGrowthPct > -20) {
    lines.push(`لو ارتفاع سعر الكهرباء في السنة بقى <strong class="num">${(Math.round(result.flips.tariffGrowthPct * 10) / 10).toFixed(1)}%</strong> بدل ${(Math.round(result.inputs.tariffGrowthPct * 10) / 10).toFixed(1)}%، القرار بيتعادل. أقل من كده السعر بيغلب، وأكتر من كده الكهرباء بتغلب.`);
  }
  return lines;
}

export function verdictBlock(result) {
  const buyB = result.verdict === 'b';
  const tie = result.verdict === 'tie';
  const winner = tie ? 'الجهازين متساويين' : `${buyB ? result.inputs.b.name : result.inputs.a.name} أوفر`;
  return `<div class="verdict ${tie ? '' : buyB ? 'is-b' : 'is-a'}">
    <div>
      <span class="small muted">على ${result.inputs.horizonYears} سنة، بقيمة الفلوس النهارده</span>
      <h2>${esc(winner)}${tie ? '' : ` بـ ${money(result.difference)}`}</h2>
      <p class="small">المقارنة بتجمع سعر الجهاز + الكهرباء على سعرك الحدّي في الفاتورة + الصيانة، وتخصم قيمة الوقت بمعدل ${result.inputs.discountRatePct}% في السنة.</p>
    </div>
    <div class="verdict-numbers">
      <div><span class="small muted">${esc(result.inputs.a.name)}</span><strong class="num">${money(result.devices.a.present / 100)}</strong></div>
      <div><span class="small muted">${esc(result.inputs.b.name)}</span><strong class="num">${money(result.devices.b.present / 100)}</strong></div>
    </div>
  </div>`;
}

export function resultBody(result) {
  const flips = flipLines(result);
  return `${verdictBlock(result)}
  <div class="result-grid">
    <section class="card card-pad">
      <h2>إيه اللي يقلب القرار</h2>
      <ul class="flip-list">${flips.map((line) => `<li>${line}</li>`).join('')}</ul>
      ${result.paybackYears ? `<p class="small muted">الاسترداد: فرق السعر (${money(result.priceGap)}) بيرجع من التوفير في سنة <span class="num">${result.paybackYears}</span>.</p>` : `<p class="small muted">فرق السعر مش بيرجع من التوفير في المدة اللي اخترتها.</p>`}
    </section>
    <section class="card card-pad">
      <h2>الجهازين جنب بعض</h2>
      ${compareTable(result)}
    </section>
  </div>
  <section class="card card-pad">
    <h2>سنة بسنة</h2>
    <p class="small muted">الكهرباء بتزيد سنويًا ${result.inputs.tariffGrowthPct}%، والإجمالي بيبدأ بسعر الجهاز.</p>
    ${yearsTable(result)}
  </section>
  <p class="tiny muted tariff-note">الشرائح: ${esc(result.tariff.label)} — <a href="${esc(result.tariff.sourceUrl)}" rel="nofollow noopener">المصدر</a>. الحساب على السعر الحدّي: الزيادة في فاتورتك انت لما الجهاز يشتغل، ومعاها قفزة مقابل الخدمة لو الاستهلاك عدّى شريحة.</p>`;
}

export function landingPage({ user, csrf = '', demo }) {
  const body = `
  <section class="wrap hero">
    <div class="hero-copy">
      <p class="eyebrow">بالأرقام — مش بالإعلان</p>
      <h1>الجهاز الأرخص في المحل<br>مش دايمًا الأرخص في البيت.</h1>
      <p class="lede">كفاءة بتقارن جهازين بالتكلفة الحقيقية: سعر الشراء + الكهرباء على سعرك الحدّي في فاتورتك انت (بالشرائح) + الصيانة، على مدى سنين. وبتقولك الرقم اللي بيقلب القرار: كام ساعة في اليوم، وأقصى سعر يستاهل تدفعه.</p>
      <div class="cta-row">
        <a class="btn" href="/new">قارن جهازين</a>
        <a class="btn btn-ghost" href="/login">عندي حساب</a>
      </div>
      <p class="small muted">الأرقام دي افتراضية للتوضيح، وأرقامك انت اللي بتتحسب.</p>
    </div>
    <aside class="card demo-card">
      <div class="demo-head"><span class="chip">مثال</span><span class="small muted">${esc(demo.inputs.a.name)} ولا ${esc(demo.inputs.b.name)} · ${demo.inputs.horizonYears} سنين</span></div>
      <p class="demo-verdict">${demo.verdict === 'b' ? esc(demo.inputs.b.name) : esc(demo.inputs.a.name)} أوفر بـ <strong class="num">${money(demo.difference)}</strong></p>
      <dl class="demo-rows">
        <div><dt>سعر ${esc(demo.inputs.a.name)}</dt><dd class="num">${money(demo.inputs.a.price)}</dd></div>
        <div><dt>سعر ${esc(demo.inputs.b.name)}</dt><dd class="num">${money(demo.inputs.b.price)}</dd></div>
        <div><dt>زيادة الفاتورة في السنة (${esc(demo.inputs.a.name)})</dt><dd class="num">${money(demo.devices.a.firstYearElectricity / 100)}</dd></div>
        <div><dt>زيادة الفاتورة في السنة (${esc(demo.inputs.b.name)})</dt><dd class="num">${money(demo.devices.b.firstYearElectricity / 100)}</dd></div>
        <div><dt>الاسترداد</dt><dd class="num">${demo.paybackYears ? `${demo.paybackYears} سنين` : 'مفيش'}</dd></div>
      </dl>
      <p class="small muted">القرار بيقلب لو الاستخدام بقى ${hours(demo.flips.hoursPerDay)} في اليوم.</p>
    </aside>
  </section>

  <section class="wrap section">
    <h2 class="section-title">ليه رقم واحد مش كفاية</h2>
    <div class="cards">
      <article class="card card-pad">
        <h3>السعر الحدّي مش المتوسط</h3>
        <p>لو استهلاكك ٢٥٠ ك.و.س في الشهر وزاد ٣٤٠ ك.و.س، الزيادة بتتحاسب على الشريحة اللي دخلتها، ومعاها مقابل الخدمة بيقفز. الحاسبات اللي بتضرب الكيلو في سعر واحد بتقلل التكلفة.</p>
      </article>
      <article class="card card-pad">
        <h3>الاستخدام هو اللي بيحكم</h3>
        <p>الجهاز الموفر بيستاهل فرق سعره لو بتشغله ساعات كفاية. كفاءة بتحسب الساعة اللي عندها القرار بيتقلب، بدل ما تسيبك تخمّن.</p>
      </article>
      <article class="card card-pad">
        <h3>وقت الفلوس محسوب</h3>
        <p>فرق ٩ آلاف جنيه مش زي ٩ آلاف على ٨ سنين. المقارنة بتخصم قيمة الوقت بمعدل بتحدده انت، وبتطلع التكلفة بقيمة النهارده.</p>
      </article>
    </div>
  </section>

  <section class="wrap section">
    <h2 class="section-title">إزاي بتشتغل</h2>
    <ol class="steps">
      <li><span class="step-no">1</span><div><h3>أرقام الجهازين</h3><p>السعر، القدرة بالواط (مكتوبة على لافتة الجهاز)، وعدد ساعات التشغيل في اليوم.</p></div></li>
      <li><span class="step-no">2</span><div><h3>فاتورتك انت</h3><p>استهلاكك الشهري بالكيلووات، وارتفاع سعر الكهرباء المتوقع، والعائد اللي تقدر تجيبه على فلوسك.</p></div></li>
      <li><span class="step-no">3</span><div><h3>السعر الحدّي</h3><p>الأداة بتحسب زيادة الاستهلاك على شرائح الفاتورة الحقيقية، مش على سعر واحد متوسط.</p></div></li>
      <li><span class="step-no">4</span><div><h3>النتيجة ونقطة التقليب</h3><p>مين أوفر على المدة، وكام ساعة في اليوم، وأقصى سعر، وارتفاع الكهرباء اللي بيقلب القرار.</p></div></li>
    </ol>
  </section>

  <section class="wrap section">
    <article class="card card-pad honesty">
      <h2>اللي الأداة مش بتعمله (بصراحة)</h2>
      <ul>
        <li>مش بتجيب أسعار أجهزة ولا مواصفات من السوق. الأرقام اللي بتكتبها هي الأساس.</li>
        <li>مش بتقيس استهلاكك الحقيقي؛ القدرة المكتوبة على اللافتة هي أقصى سحب، والاستهلاك الفعلي بيقل في التكييف الإنفرتر حسب الحمل.</li>
        <li>الشرائح من تعريفة منشورة بتاريخ معروف؛ لو الحكومة غيّرت الأسعار، غيّر الرقم في الخانة.</li>
        <li>مفيش حساب لضمان ممتد ولا لسعر إعادة البيع ولا لتكلفة التركيب.</li>
        <li>مش نصيحة شراء ولا ضمان لتوفير: قرارك بيعتمد على استخدامك انت.</li>
      </ul>
    </article>
  </section>`;
  return layout({ title: 'كفاءة — تكلفة الجهاز الحقيقية على سنين', description: 'قارن جهازين بالتكلفة الحقيقية: السعر + الكهرباء بشرائح فاتورتك + الصيانة، واعرف إيه اللي يقلب القرار.', body, user, csrf, page: 'landing' });
}

export function authPage({ mode, csrf, errors = [], value = {} }) {
  const isSignup = mode === 'signup';
  const body = `
  <section class="wrap narrow section-tight">
    <h1>${isSignup ? 'حساب جديد' : 'دخول'}</h1>
    <p class="muted">${isSignup ? 'الحساب بيحفظ مقارناتك وبيخليك تشاركها بلينك.' : 'ادخل عشان تلاقي مقارناتك المحفوظة.'}</p>
    ${errors.length ? `<ul class="errors">${errors.map((error) => `<li>${esc(error)}</li>`).join('')}</ul>` : ''}
    <form class="card card-pad stack" method="post" action="${isSignup ? '/signup' : '/login'}">
      ${csrfField(csrf)}
      ${isSignup ? `<label class="field"><span>الاسم</span><input name="name" maxlength="60" value="${esc(value.name ?? '')}" required></label>` : ''}
      <label class="field"><span>البريد الإلكتروني</span><input type="email" name="email" value="${esc(value.email ?? '')}" required></label>
      <label class="field"><span>كلمة المرور</span><input type="password" name="password" minlength="8" required></label>
      <button class="btn" type="submit">${isSignup ? 'أنشئ الحساب' : 'ادخل'}</button>
    </form>
    <p class="small muted">${isSignup ? 'عندك حساب؟ <a href="/login">ادخل</a>' : 'جديد؟ <a href="/signup">اعمل حساب</a>'}</p>
  </section>`;
  return layout({ title: isSignup ? 'حساب جديد — كفاءة' : 'دخول — كفاءة', description: 'دخول أو إنشاء حساب على كفاءة.', body, page: 'auth', scripts: false });
}

export function dashboardPage({ user, csrf = '', comparisons }) {
  const body = `
  <section class="wrap section-tight">
    <div class="page-head">
      <div><h1>مقارناتي</h1><p class="muted">كل مقارنة محفوظة بأرقامها، وتقدر تفتحها أو تشاركها.</p></div>
      <a class="btn" href="/new">مقارنة جديدة</a>
    </div>
    ${comparisons.length ? `<div class="list">${comparisons.map((row) => `
      <a class="card card-pad list-row" href="/app/c/${row.id}">
        <div>
          <h2>${esc(row.name)}</h2>
          <p class="small muted">${esc(row.aName)} ولا ${esc(row.bName)}</p>
        </div>
        <div class="list-meta">
          <span class="verdict-chip ${row.verdict === 'b' ? 'is-b' : row.verdict === 'tie' ? '' : 'is-a'}">${row.verdict === 'b' ? esc(row.bName) : row.verdict === 'tie' ? 'متعادلين' : esc(row.aName)} أوفر</span>
          <strong class="num">${money(row.difference)}</strong>
          ${row.payback ? `<span class="small muted">استرداد ${row.payback} سنين</span>` : ''}
        </div>
      </a>`).join('')}</div>` : `<div class="card card-pad empty"><p>مفيش مقارنات لسه.</p><a class="btn" href="/new">ابدأ واحدة</a></div>`}
  </section>`;
  return layout({ title: 'مقارناتي — كفاءة', description: 'مقارنات الأجهزة المحفوظة.', body, user, csrf, active: 'app', page: 'dashboard' });
}

const numField = (name, label, value, { step = '1', hint = '', min = '0', max = '' } = {}) =>
  `<label class="field"><span>${esc(label)}</span><input type="number" name="${esc(name)}" value="${esc(value)}" step="${step}" min="${min}"${max ? ` max="${max}"` : ''} inputmode="decimal">${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</label>`;

export function newPage({ user, csrf = '', defaults }) {
  const device = (side, label, value) => `
      <fieldset class="group">
        <legend>${label}</legend>
        <div class="row-2">
          <label class="field"><span>اسم الجهاز</span><input name="${side}.name" maxlength="60" value="${esc(value.name)}"></label>
          ${numField(`${side}.price`, 'السعر (ج.م)', value.price)}
        </div>
        <div class="row-2">
          ${numField(`${side}.watts`, 'القدرة (واط)', value.watts, { hint: 'مكتوبة على لافتة الجهاز' })}
          ${numField(`${side}.hoursPerDay`, 'ساعات التشغيل في اليوم', value.hoursPerDay, { step: '0.5', max: '24' })}
        </div>
        <div class="row-2">
          ${numField(`${side}.monthsPerYear`, 'شهور التشغيل في السنة', value.monthsPerYear, { max: '12' })}
          ${numField(`${side}.maintenancePerYear`, 'الصيانة في السنة (ج.م)', value.maintenancePerYear)}
        </div>
        ${numField(`${side}.lifetimeYears`, 'عمر الجهاز (سنين)', value.lifetimeYears, { max: '25' })}
      </fieldset>`;
  const body = `
  <section class="wrap section-tight">
    <div class="page-head"><div><h1>مقارنة جديدة</h1><p class="muted">الأرقام بتتحسب وانت بتكتب. مفيش حفظ غير لما تضغط «احفظ المقارنة».</p></div></div>
    <div class="calc-layout">
      <form id="compare-form" class="card card-pad stack">
        <input type="hidden" name="_csrf" value="${esc(csrf)}">
        <div class="row-2">
          <label class="field"><span>اسم المقارنة</span><input name="name" maxlength="80" placeholder="مثال: تكييف الأوضة — انفرتر ولا عادي"></label>
          ${numField('horizonYears', 'مدة المقارنة (سنين)', defaults.horizonYears, { min: '1', max: '25' })}
        </div>
        <fieldset class="group">
          <legend>بيتك</legend>
          <div class="row-2">
            ${numField('baseMonthlyKwh', 'استهلاكك الشهري (ك.و.س)', defaults.baseMonthlyKwh, { hint: 'من آخر فاتورة' })}
            ${numField('tariffGrowthPct', 'ارتفاع سعر الكهرباء في السنة (%)', defaults.tariffGrowthPct)}
          </div>
          ${numField('discountRatePct', 'العائد على فلوسك لو استثمرتها (%)', defaults.discountRatePct, { hint: 'بيستخدم لخصم قيمة الوقت' })}
        </fieldset>
        ${device('a', 'الجهاز الأول', defaults.a)}
        ${device('b', 'الجهاز التاني', defaults.b)}
        <div class="form-foot">
          <ul class="errors" id="compare-errors" hidden></ul>
          <button class="btn" id="save-comparison" type="button">احفظ المقارنة</button>
          <span class="small muted" id="compare-status"></span>
        </div>
      </form>
      <div class="calc-results" id="compare-results"><p class="muted">بنحسب…</p></div>
    </div>
  </section>`;
  return layout({ title: 'مقارنة جديدة — كفاءة', description: 'قارن جهازين بالتكلفة الحقيقية.', body, user, csrf, active: 'app', page: 'new' });
}

export function comparisonPage({ user, csrf = '', comparison, result, shareUrl }) {
  const body = `
  <section class="wrap section-tight">
    <div class="page-head" data-comparison-id="${comparison.id}">
      <div>
        <a class="back" href="/app">→ كل المقارنات</a>
        <h1>${esc(comparison.name)}</h1>
        <p class="muted">${result.inputs.horizonYears} سنة · ${esc(result.inputs.a.name)} ولا ${esc(result.inputs.b.name)} · استهلاكك ${kwh(result.inputs.baseMonthlyKwh)} في الشهر</p>
      </div>
      <div class="head-actions">
        ${shareUrl ? `<button class="btn btn-small" id="share-comparison" type="button" data-url="${esc(shareUrl)}">انسخ لينك المشاركة</button>` : `<button class="btn btn-small" id="share-comparison" type="button">اعمل لينك مشاركة</button>`}
        <form method="post" action="/app/c/${comparison.id}/delete">${csrfField(csrf)}<button class="btn btn-small btn-ghost" type="submit">احذف</button></form>
      </div>
    </div>
    ${resultBody(result)}
  </section>`;
  return layout({ title: `${comparison.name} — كفاءة`, description: 'مقارنة جهازين بالتكلفة الحقيقية.', body, user, csrf, active: 'app', page: 'comparison' });
}

export function sharePage({ comparison, result }) {
  const body = `
  <section class="wrap section-tight">
    <p class="share-banner">دي مقارنة مشتركة للقراءة فقط. الأرقام اللي فيها كتبها صاحبها، ومش نصيحة شراء.</p>
    <div class="page-head">
      <div>
        <a class="back" href="/">→ كفاءة</a>
        <h1>${esc(comparison.name)}</h1>
        <p class="muted">${result.inputs.horizonYears} سنة · ${esc(result.inputs.a.name)} ولا ${esc(result.inputs.b.name)}</p>
      </div>
    </div>
    ${resultBody(result)}
    <p class="small muted">عايز تعمل مقارنة بأرقامك؟ <a href="/signup">افتح حساب</a>.</p>
  </section>`;
  return layout({ title: `${comparison.name} — كفاءة`, description: 'مقارنة جهازين مشتركة.', body, page: 'share' });
}

export function privacyPage({ user, csrf = '' }) {
  const body = `
  <section class="wrap narrow section-tight">
    <h1>الخصوصية</h1>
    <p class="muted">باختصار: بنحفظ اللي محتاجينه عشان المقارنات تشتغل، ومفيش تحليلات ولا إعلانات.</p>
    <ul class="plain-list">
      <li>بنحفظ بريدك وكلمة مرورك (مشفرة بـ scrypt)، والاسم لو كتبته.</li>
      <li>بنحفظ المقارنات اللي بتضغط «احفظ» عليها: الاسم والأرقام اللي كتبتها.</li>
      <li>لينك المشاركة بيقرأ المقارنة بس، ومش بيسمح بتعديلها. تقدر تحذف المقارنة (وبالتالي اللينك) في أي وقت.</li>
      <li>مفيش أي خدمة خارجية بتتصل من الصفحة، ولا خطوط ولا سكربتات من مواقع تانية.</li>
    </ul>
  </section>`;
  return layout({ title: 'الخصوصية — كفاءة', description: 'إيه البيانات اللي بتتجمع.', body, user, csrf, page: 'privacy', scripts: false });
}

export function notFoundPage({ user, csrf = '' }) {
  const body = `
  <section class="wrap narrow section-tight">
    <h1>الصفحة مش موجودة</h1>
    <p class="muted">اللينك غلط أو المقارنة اتحذفت.</p>
    <a class="btn" href="/">ارجع للصفحة الرئيسية</a>
  </section>`;
  return layout({ title: 'مش موجودة — كفاءة', description: 'الصفحة مش موجودة.', body, user, csrf, page: 'notfound', scripts: false });
}
