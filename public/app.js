(() => {
  const fmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
  const num = (value) => fmt.format(Math.round(Number(value) || 0));
  const money = (value) => `${num(value)} ج.م`;
  const kwh = (value) => `${num(value)} ك.و.س`;
  const hoursText = (value) => (value === null || value === undefined ? '—' : `${(Math.round(value * 10) / 10).toFixed(1)} ساعة`);

  const csrf = () => [...document.querySelectorAll('input[name="_csrf"]')].map((input) => input.value).find((value) => value) || '';

  const el = (tag, className = '', text = '') => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== '') node.textContent = text;
    return node;
  };

  const table = (head, rows, className) => {
    const node = el('table', className);
    const thead = el('thead');
    const headRow = el('tr');
    head.forEach((cell) => headRow.appendChild(el('th', '', cell)));
    thead.appendChild(headRow);
    node.appendChild(thead);
    const tbody = el('tbody');
    rows.forEach((row) => {
      const tr = el('tr');
      row.forEach((cell, index) => tr.appendChild(el('td', index === 0 ? '' : 'num', cell)));
      tbody.appendChild(tr);
    });
    node.appendChild(tbody);
    const wrap = el('div', 'scroll-x');
    wrap.appendChild(node);
    return wrap;
  };

  const form = document.getElementById('compare-form');
  const results = document.getElementById('compare-results');
  if (!form || !results) return;

  const fieldValue = (name) => form.querySelector(`[name="${name}"]`)?.value ?? '';

  const readInputs = () => {
    const device = (side) => ({
      name: fieldValue(`${side}.name`),
      price: Number(fieldValue(`${side}.price`)),
      watts: Number(fieldValue(`${side}.watts`)),
      hoursPerDay: Number(fieldValue(`${side}.hoursPerDay`)),
      monthsPerYear: Number(fieldValue(`${side}.monthsPerYear`)),
      lifetimeYears: Number(fieldValue(`${side}.lifetimeYears`)),
      maintenancePerYear: Number(fieldValue(`${side}.maintenancePerYear`)),
    });
    return {
      horizonYears: Number(fieldValue('horizonYears')),
      discountRatePct: Number(fieldValue('discountRatePct')),
      tariffGrowthPct: Number(fieldValue('tariffGrowthPct')),
      baseMonthlyKwh: Number(fieldValue('baseMonthlyKwh')),
      a: device('a'),
      b: device('b'),
    };
  };

  const flipLines = (result) => {
    const lines = [];
    const flip = result.flips.hoursPerDay;
    if (flip !== null && flip > 0 && flip < 24) {
      lines.push(`عند ${hoursText(flip)} في اليوم، الجهازين بيتساووا. أقل من كده ${result.inputs.a.name} أوفر، وأكتر من كده ${result.inputs.b.name} بيوفر.`);
    } else if (flip === null) {
      lines.push('مفيش ساعة استخدام في اليوم بتقلب القرار: فرق السعر أكبر من أي توفير ممكن، أو التوفير أكبر من أي فرق سعر.');
    }
    if (Number.isFinite(result.flips.maxPriceForB)) {
      lines.push(result.flips.priceHeadroom >= 0
        ? `${result.inputs.b.name} يستاهل تدفع فيه لحد ${money(result.flips.maxPriceForB)} — فوق كده ${result.inputs.a.name} يبقى أوفر.`
        : `${result.inputs.b.name} مش بيستاهل فرق سعره: أقصى سعر يخلي القرار متعادل ${money(result.flips.maxPriceForB)}، وسعره الحالي ${money(result.inputs.b.price)}.`);
    }
    if (result.flips.tariffGrowthPct !== null) {
      lines.push(`لو ارتفاع الكهرباء بقى ${(Math.round(result.flips.tariffGrowthPct * 10) / 10).toFixed(1)}% في السنة بدل ${(Math.round(result.inputs.tariffGrowthPct * 10) / 10).toFixed(1)}%، القرار بيتعادل.`);
    }
    return lines;
  };

  const render = (result) => {
    const fragment = document.createDocumentFragment();
    const winB = result.verdict === 'b';
    const tie = result.verdict === 'tie';

    const verdict = el('div', `verdict ${tie ? '' : winB ? 'is-b' : 'is-a'}`);
    const copy = el('div');
    copy.appendChild(el('span', 'small muted', `على ${result.inputs.horizonYears} سنة، بقيمة الفلوس النهارده`));
    copy.appendChild(el('h2', '', tie ? 'الجهازين متساويين' : `${winB ? result.inputs.b.name : result.inputs.a.name} أوفر بـ ${money(result.difference)}`));
    copy.appendChild(el('p', 'small', `المقارنة: سعر الجهاز + الكهرباء على سعرك الحدّي + الصيانة، بخصم ${result.inputs.discountRatePct}% في السنة.`));
    const numbers = el('div', 'verdict-numbers');
    [[result.inputs.a.name, result.devices.a.present / 100], [result.inputs.b.name, result.devices.b.present / 100]].forEach(([label, value]) => {
      const box = el('div');
      box.appendChild(el('span', 'small muted', label));
      box.appendChild(el('strong', 'num', money(value)));
      numbers.appendChild(box);
    });
    verdict.append(copy, numbers);
    fragment.appendChild(verdict);

    const grid = el('div', 'result-grid');
    const flipCard = el('section', 'card card-pad');
    flipCard.appendChild(el('h2', '', 'إيه اللي يقلب القرار'));
    const list = el('ul', 'flip-list');
    flipLines(result).forEach((line) => list.appendChild(el('li', '', line)));
    flipCard.appendChild(list);
    flipCard.appendChild(el('p', 'small muted', result.paybackYears
      ? `الاسترداد: فرق السعر (${money(result.priceGap)}) بيرجع من التوفير في سنة ${result.paybackYears}.`
      : 'فرق السعر مش بيرجع من التوفير في المدة اللي اخترتها.'));
    grid.appendChild(flipCard);

    const cmpCard = el('section', 'card card-pad');
    cmpCard.appendChild(el('h2', '', 'الجهازين جنب بعض'));
    const a = result.devices.a;
    const b = result.devices.b;
    cmpCard.appendChild(table(['البند', result.inputs.a.name, result.inputs.b.name], [
      ['السعر', money(result.inputs.a.price), money(result.inputs.b.price)],
      ['القدرة', `${num(result.inputs.a.watts)} واط`, `${num(result.inputs.b.watts)} واط`],
      ['الاستهلاك في الشهر', kwh(a.monthlyKwh), kwh(b.monthlyKwh)],
      ['زيادة الفاتورة في أول سنة', money(a.firstYearElectricity / 100), money(b.firstYearElectricity / 100)],
      ['الصيانة في السنة', money(result.inputs.a.maintenancePerYear), money(result.inputs.b.maintenancePerYear)],
      ['التكلفة الاسمية على المدة', money(a.nominal / 100), money(b.nominal / 100)],
      ['التكلفة بقيمة النهارده', money(a.present / 100), money(b.present / 100)],
    ], 'cmp-table'));
    grid.appendChild(cmpCard);
    fragment.appendChild(grid);

    const yearsCard = el('section', 'card card-pad');
    yearsCard.appendChild(el('h2', '', 'سنة بسنة'));
    yearsCard.appendChild(el('p', 'small muted', `الكهرباء بتزيد سنويًا ${result.inputs.tariffGrowthPct}%، والإجمالي بيبدأ بسعر الجهاز.`));
    const years = el('table', 'years-table');
    const yHead = el('thead');
    const top = el('tr');
    ['السنة', `إجمالي ${result.inputs.a.name}`, `إجمالي ${result.inputs.b.name}`, 'الفرق'].forEach((label) => top.appendChild(el('th', '', label)));
    yHead.appendChild(top);
    years.appendChild(yHead);
    const yBody = el('tbody');
    a.rows.forEach((row, index) => {
      const other = b.rows[index];
      const gap = row.cumulativeNominal - other.cumulativeNominal;
      const tr = el('tr');
      [String(row.year), money(row.cumulativeNominal / 100), money(other.cumulativeNominal / 100), `${gap > 0 ? '+' : ''}${money(gap / 100)}`].forEach((cell, i) => tr.appendChild(el('td', i === 0 ? '' : 'num', cell)));
      yBody.appendChild(tr);
    });
    years.appendChild(yBody);
    const yearsWrap = el('div', 'scroll-x');
    yearsWrap.appendChild(years);
    yearsCard.appendChild(yearsWrap);
    fragment.appendChild(yearsCard);

    const note = el('p', 'tiny muted tariff-note', `الشرائح: ${result.tariff.label}. الحساب على السعر الحدّي: الزيادة في فاتورتك انت لما الجهاز يشتغل.`);
    fragment.appendChild(note);

    results.replaceChildren(fragment);
  };

  let timer = null;
  const calculate = async () => {
    try {
      const response = await fetch('/api/compare', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf': csrf() },
        body: JSON.stringify({ inputs: readInputs() }),
      });
      if (response.status === 403) {
        if (!sessionStorage.getItem('csrf-retry')) {
          sessionStorage.setItem('csrf-retry', '1');
          window.location.reload();
          return;
        }
        results.replaceChildren(el('p', 'muted', 'الصفحة قديمة. اقفل التاب وافتحها من جديد.'));
        return;
      }
      if (!response.ok) throw new Error('failed');
      const data = await response.json();
      render(data.result);
    } catch (error) {
      results.replaceChildren(el('p', 'muted', 'الحساب مش شغال دلوقتي. جرّب تحدّث الصفحة.'));
    }
  };

  form.querySelectorAll('input[type="number"], input[name$=".name"]').forEach((input) => input.addEventListener('input', () => {
    clearTimeout(timer);
    timer = setTimeout(calculate, 250);
  }));
  calculate();

  const saveButton = document.getElementById('save-comparison');
  const status = document.getElementById('compare-status');
  const errorsBox = document.getElementById('compare-errors');
  saveButton.addEventListener('click', async () => {
    errorsBox.hidden = true;
    status.textContent = 'بنحفظ…';
    saveButton.disabled = true;
    try {
      const response = await fetch('/api/comparisons', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-csrf': csrf() },
        body: JSON.stringify({ name: fieldValue('name') || 'مقارنة جهازين', inputs: readInputs() }),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 403) {
        if (!sessionStorage.getItem('csrf-retry')) {
          sessionStorage.setItem('csrf-retry', '1');
          window.location.reload();
          return;
        }
      }
      if (!response.ok) {
        errorsBox.replaceChildren(...(data.errors ?? ['حصلت مشكلة.']).map((message) => el('li', '', message)));
        errorsBox.hidden = false;
        status.textContent = '';
        saveButton.disabled = false;
        return;
      }
      window.location.href = data.url;
    } catch (error) {
      status.textContent = 'مفيش اتصال. جرّب تاني.';
      saveButton.disabled = false;
    }
  });

  const shareButton = document.getElementById('share-comparison');
  if (shareButton) {
    shareButton.addEventListener('click', async () => {
      const existing = shareButton.dataset.url;
      if (existing) {
        try {
          await navigator.clipboard.writeText(`${window.location.origin}${existing}`);
          shareButton.textContent = 'اتنسخ ✓';
        } catch (error) {
          window.prompt('لينك المشاركة:', `${window.location.origin}${existing}`);
        }
        return;
      }
      const id = document.querySelector('[data-comparison-id]')?.dataset.comparisonId;
      if (!id) return;
      shareButton.disabled = true;
      try {
        const response = await fetch(`/api/comparisons/${id}/share`, { method: 'POST', headers: { 'x-csrf': csrf() } });
        const data = await response.json();
        if (!response.ok) throw new Error('failed');
        shareButton.dataset.url = data.url;
        await navigator.clipboard.writeText(`${window.location.origin}${data.url}`);
        shareButton.textContent = 'اتنسخ ✓';
      } catch (error) {
        shareButton.textContent = 'جرّب تاني';
      } finally {
        shareButton.disabled = false;
      }
    });
  }
})();
