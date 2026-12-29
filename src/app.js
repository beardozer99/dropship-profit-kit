/* Connects the page to the engine. No calculations here. */
(function () {
  'use strict';
  const engine = window.ProfitEngine;
  const catalog = window.ProfitCatalog;
  const $ = function (id) { return document.getElementById(id); };
  const form = $('settings');
  const STORE_KEY = 'dropship-profit-kit';
  const MAX_ROWS = 500;

  const SAMPLE = 'Title,SKU,Price,Cost,Shipping cost\n' +
    'Travel mug,MUG-1,24.99,6.20,3.50\n' +
    'Posture corrector,POS-1,39.99,5.10,2.90\n' +
    'Desk lamp,LMP-1,59.99,14.00,6.00\n' +
    'Pet hair remover,PET-1,,4.80,2.50\n';

  let products = null;
  let results = [];

  // ---------- helpers ----------
  function money(value) {
    if (value === null || value === undefined) return 'n/a';
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: $('currency').value })
      .format(Math.abs(value) < 0.005 ? 0 : value);
  }
  function percent(value) { return value === null ? 'n/a' : value.toFixed(1) + '%'; }
  function ratio(value) { return value === null ? 'n/a' : value.toFixed(2); }
  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function settings() {
    const out = {};
    Object.keys(engine.DEFAULTS).forEach(function (key) { out[key] = form.elements[key].valueAsNumber || 0; });
    return out;
  }
  function ending() { return $('ending').value === '' ? null : Number($('ending').value); }

  // ---------- saved numbers (this browser only) ----------
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        settings: settings(), currency: $('currency').value,
        spend: $('spend').value, orders: $('orders').value, ending: $('ending').value
      }));
    } catch (err) { /* storage is blocked: the tool still works */ }
  }
  function load() {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (err) { /* start fresh */ }
    fill(Object.assign({}, engine.DEFAULTS, saved.settings));
    if (saved.currency) $('currency').value = saved.currency;
    if (saved.ending !== undefined) $('ending').value = saved.ending;
    $('spend').value = saved.spend === undefined ? 60 : saved.spend;
    $('orders').value = saved.orders === undefined ? 1 : saved.orders;
  }
  function fill(values) {
    Object.keys(engine.DEFAULTS).forEach(function (key) { form.elements[key].value = values[key]; });
  }

  // ---------- calculator ----------
  function drawCalculator() {
    const input = settings();
    const r = engine.calculate(input);
    const lines = [
      ['Customer pays', r.gross],
      ['Lost to refunds', -r.refunds],
      ['VAT or tax', -r.tax],
      ['Payment and platform fees', -r.fees],
      ['Product, shipping, duties', -r.goods],
      ['Ads', -r.adCost]
    ].filter(function (line, i) { return i === 0 || Math.abs(line[1]) >= 0.005; });

    const list = $('receipt');
    list.replaceChildren();
    lines.forEach(function (line) {
      const row = document.createElement('div');
      row.append(element('dt', line[0]), element('dd', money(line[1])));
      list.append(row);
    });
    const total = document.createElement('div');
    total.className = 'total ' + (r.profit < 0 ? 'loss' : 'gain');
    total.append(element('dt', r.profit < 0 ? 'You lose' : 'You keep'), element('dd', money(Math.abs(r.profit))));
    list.append(total);
    $('receipt-note').textContent = r.margin === null ? 'Enter a selling price to see your margin.'
      : percent(r.margin) + ' profit margin';

    const exact = engine.suggestPrice(input);
    const facts = [
      ['Most you can pay in ads per order', r.breakEvenCpa === null ? 'Nothing' : money(r.breakEvenCpa),
        'Above this, each order loses money.'],
      ['Break-even ROAS', ratio(r.breakEvenRoas), 'Your ads need at least this return.'],
      ['ROAS for a ' + input.targetMargin + '% margin', ratio(r.targetRoas), 'Aim for this or higher.'],
      ['Price for a ' + input.targetMargin + '% margin',
        exact === null ? 'Not possible' : money(engine.roundUpTo(exact, ending())),
        exact === null ? 'Fees and refunds take too much. Lower the target.' : 'With the costs you entered.']
    ];
    $('facts').replaceChildren.apply($('facts'), facts.map(function (fact) {
      const box = document.createElement('div');
      box.append(element('dt', fact[0]), element('dd', fact[1]), element('dd', fact[2], 'hint'));
      return box;
    }));
  }

  // ---------- ad test ----------
  function drawVerdict() {
    const spend = $('spend').valueAsNumber || 0;
    const orders = Math.floor($('orders').valueAsNumber || 0);
    const t = engine.checkAdTest(settings(), spend, orders);
    const box = $('verdict');
    let title;
    let text;
    if (t.verdict === 'impossible') {
      title = 'This product cannot make money yet';
      text = 'It loses money before any ad spend. Raise the price or lower the costs first.';
    } else if (t.verdict === 'no-data') {
      title = 'Enter your ad spend';
      text = 'With no sales at all, ' + money(t.zeroSaleLimit) + ' is a sensible point to stop this product.';
    } else {
      const compare = 'A break-even product would have about ' + t.expectedOrders.toFixed(1) +
        ' orders by now. You have ' + orders + '. ';
      const now = t.profit < 0 ? 'So far you are down ' + money(-t.profit) + '.'
        : 'So far you are up ' + money(t.profit) + '.';
      if (t.verdict === 'losing') {
        title = 'Probably a loser';
        text = compare + 'That gap is unlikely to be bad luck. Stop, or change the ad, page or price. ' + now;
      } else if (t.verdict === 'winning') {
        title = 'Probably a winner';
        text = compare + 'That is unlikely to be luck alone. Consider raising the budget slowly. ' + now;
      } else {
        title = 'Too early to tell';
        text = compare + 'This could still be luck either way. ' + now +
          (orders === 0 ? ' If you reach ' + money(t.zeroSaleLimit) + ' with no sales, stop.' : '');
      }
    }
    box.dataset.verdict = t.verdict;
    box.replaceChildren(element('h3', title), element('p', text));
  }

  // ---------- catalog ----------
  function drawCatalog() {
    if (!products) return;
    results = catalog.analyse(products, settings(), ending());
    $('rows').replaceChildren.apply($('rows'), results.slice(0, MAX_ROWS).map(function (r) {
      const row = document.createElement('tr');
      const name = element('th', r.title);
      name.scope = 'row';
      if (r.sku) name.append(element('small', r.sku));
      row.append(name, element('td', money(r.price)), element('td', money(r.cost)),
        element('td', money(r.profit)), element('td', percent(r.margin)),
        element('td', ratio(r.breakEvenRoas)), element('td', money(r.suggestedPrice)));
      const status = document.createElement('td');
      status.append(element('span', r.status, 'tag ' + r.status.toLowerCase().replace(/ /g, '-')));
      row.append(status);
      return row;
    }));
    const losing = results.filter(function (r) { return r.status === 'Losing money'; }).length;
    const noCost = results.filter(function (r) { return r.status === 'No cost'; }).length;
    let message = results.length + ' products checked, ' + losing + ' losing money.';
    if (noCost) message += ' ' + noCost + ' have no cost, so they could not be checked.';
    if (results.length > MAX_ROWS) message += ' Showing the first ' + MAX_ROWS + '. The download has all of them.';
    showMessage(message, false);
    $('bulk-result').hidden = false;
  }
  function showMessage(text, isError) {
    $('bulk-message').textContent = text;
    $('bulk-message').className = isError ? 'error' : '';
  }
  function openCatalog(text) {
    try {
      products = catalog.readProducts(text);
      drawCatalog();
    } catch (err) {
      products = null;
      $('bulk-result').hidden = true;
      showMessage(err.message, true);
    }
  }

  // ---------- events ----------
  function refresh() {
    drawCalculator();
    drawVerdict();
    drawCatalog();
    save();
  }
  form.addEventListener('input', refresh);
  form.addEventListener('submit', function (event) { event.preventDefault(); });
  ['currency', 'spend', 'orders', 'ending'].forEach(function (id) { $(id).addEventListener('input', refresh); });
  $('reset').addEventListener('click', function () { fill(engine.DEFAULTS); refresh(); });
  $('sample').addEventListener('click', function () { openCatalog(SAMPLE); });
  $('file').addEventListener('change', function (event) {
    const file = event.target.files[0];
    if (!file) return;
    file.text().then(openCatalog, function () { showMessage('Could not read that file.', true); });
    event.target.value = ''; // lets the same file be opened again after an edit
  });
  $('download').addEventListener('click', function () {
    const url = URL.createObjectURL(new Blob(['\uFEFF' + catalog.toCsv(results)], { type: 'text/csv' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'profit-check.csv';
    link.click();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  });

  load();
  refresh();
})();
