/*
 * Reads a product CSV (a Shopify export or a simple list), checks every product,
 * and writes the results back out as a CSV.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.ProfitCatalog = factory(root.ProfitEngine);
})(typeof self !== 'undefined' ? self : this, function (engine) {
  'use strict';

  // Column names we understand, lower case. To support another platform, add its names here.
  const COLUMNS = {
    title: ['title', 'product', 'product title', 'product name', 'name'],
    handle: ['handle', 'url handle'],
    sku: ['sku', 'variant sku'],
    price: ['price', 'variant price', 'selling price', 'regular price'],
    cost: ['cost', 'cost per item', 'variant cost', 'product cost', 'supplier price'],
    shipping: ['shipping cost', 'supplier shipping']
  };

  /** Split CSV text into rows. Handles quotes, line breaks in cells, and , ; or tab. */
  function parseCsv(text) {
    text = String(text).replace(/^\uFEFF/, '');
    const firstLine = text.split(/\r?\n/, 1)[0].replace(/"[^"]*"/g, '');
    const delimiter = [',', ';', '\t'].reduce(function (best, d) {
      return firstLine.split(d).length > firstLine.split(best).length ? d : best;
    });

    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    function endRow() {
      row.push(cell);
      if (row.some(function (c) { return c.trim() !== ''; })) rows.push(row);
      row = [];
      cell = '';
    }
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) {
        if (ch !== '"') cell += ch;
        else if (text[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (ch === '"') quoted = true;
      else if (ch === delimiter) { row.push(cell); cell = ''; }
      else if (ch === '\n') endRow();
      else if (ch !== '\r') cell += ch;
    }
    endRow();
    return rows;
  }

  /** "$1,299.00", "1.299,00" and "12,50" all become numbers. Blank or text gives null. */
  function parseMoney(value) {
    let s = String(value === undefined || value === null ? '' : value).replace(/[^\d.,-]/g, '');
    if (!/\d/.test(s)) return null;
    const comma = s.lastIndexOf(',');
    const dot = s.lastIndexOf('.');
    const commaIsDecimal = comma > dot && (dot !== -1 || !/^-?\d{1,3}(,\d{3})+$/.test(s));
    s = commaIsDecimal ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    const n = Number(s);
    return Number.isFinite(n) && n >= 0 ? n : null;
  }

  /** Turn CSV text into a list of products. Throws a readable error if columns are missing. */
  function readProducts(text) {
    const rows = parseCsv(text);
    if (rows.length < 2) throw new Error('This file has no product rows.');
    const headers = rows[0].map(function (h) { return h.trim().toLowerCase(); });
    const at = {};
    Object.keys(COLUMNS).forEach(function (key) {
      at[key] = headers.findIndex(function (h) { return COLUMNS[key].includes(h); });
    });
    if (at.cost === -1) {
      throw new Error('No cost column found. Name one of your columns "Cost" or "Cost per item".');
    }

    const products = [];
    let lastHandle = '';
    let lastTitle = '';
    rows.slice(1).forEach(function (row) {
      function get(key) { return at[key] === -1 ? '' : (row[at[key]] || '').trim(); }
      const handle = get('handle');
      // Shopify only writes the title on a product's first row; later variants leave it blank.
      const title = get('title') || (handle && handle === lastHandle ? lastTitle : '');
      if (handle) lastHandle = handle;
      if (title) lastTitle = title;

      const price = parseMoney(get('price'));
      const cost = parseMoney(get('cost'));
      if (price === null && cost === null) return; // Shopify image-only rows
      products.push({
        title: title || handle || get('sku') || 'Untitled',
        sku: get('sku'),
        price: price,
        cost: cost,
        shipping: parseMoney(get('shipping'))
      });
    });
    if (!products.length) throw new Error('No prices or costs found in this file.');
    return products;
  }

  /** Check each product using the shared settings (fees, ads, refunds, target margin). */
  function analyse(products, settings, ending) {
    return products.map(function (p) {
      const out = Object.assign({}, p, {
        profit: null, margin: null, breakEvenRoas: null, suggestedPrice: null
      });
      if (p.cost === null) {
        out.status = 'No cost';
        return out;
      }
      const input = Object.assign({}, settings, { productCost: p.cost });
      if (p.shipping !== null) input.supplierShipping = p.shipping;

      const suggested = engine.suggestPrice(input);
      if (suggested !== null) out.suggestedPrice = engine.roundUpTo(suggested, ending);
      if (p.price === null) {
        out.status = 'No price';
        return out;
      }
      const result = engine.calculate(Object.assign(input, { price: p.price }));
      out.profit = result.profit;
      out.margin = result.margin;
      out.breakEvenRoas = result.breakEvenRoas;
      if (result.profit < 0) out.status = 'Losing money';
      else if (result.margin === null || result.margin < settings.targetMargin) out.status = 'Below target';
      else out.status = 'On target';
      return out;
    });
  }

  function csvCell(value) {
    if (value === null || value === undefined) return '';
    if (typeof value === 'number') return value.toFixed(2);
    let s = String(value);
    // Stop spreadsheets from running text as a formula.
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return /[",;\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }

  function toCsv(results) {
    const head = ['Title', 'SKU', 'Price', 'Cost', 'Profit per order', 'Margin %',
      'Break-even ROAS', 'Suggested price', 'Status'];
    const lines = results.map(function (r) {
      return [r.title, r.sku, r.price, r.cost, r.profit, r.margin,
        r.breakEvenRoas, r.suggestedPrice, r.status].map(csvCell).join(',');
    });
    return [head.join(',')].concat(lines).join('\r\n') + '\r\n';
  }

  return {
    parseCsv: parseCsv,
    parseMoney: parseMoney,
    readProducts: readProducts,
    analyse: analyse,
    toCsv: toCsv
  };
});
