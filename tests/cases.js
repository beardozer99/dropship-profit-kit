/* Every test lives here. Run with `node tests/run.js`, or open tests/index.html in a browser. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('../src/engine.js'), require('../src/catalog.js'));
  } else root.runCases = factory(root.ProfitEngine, root.ProfitCatalog);
})(typeof self !== 'undefined' ? self : this, function (engine, catalog) {
  'use strict';

  function near(actual, expected, tolerance) {
    if (typeof actual !== 'number' || !(Math.abs(actual - expected) <= (tolerance || 1e-6))) {
      throw new Error('expected ' + expected + ', got ' + actual);
    }
  }
  function same(actual, expected) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a !== e) throw new Error('expected ' + e + ', got ' + a);
  }
  function throws(fn, pattern) {
    let message = null;
    try { fn(); } catch (err) { message = err.message; }
    if (message === null || !pattern.test(message)) {
      throw new Error('expected an error matching ' + pattern + ', got ' + message);
    }
  }

  // Easy to check by hand: 100 in, 3% + 0.30 fees, 30 product, 10 shipping, 20 ads.
  const simple = {
    price: 100, productCost: 30, supplierShipping: 10,
    feePercent: 3, feeFixed: 0.3, adCost: 20, targetMargin: 20
  };
  function using(extra) { return Object.assign({}, simple, extra); }

  const cases = {
    'profit on a simple order': function () {
      const r = engine.calculate(simple);
      near(r.fees, 3.3);
      near(r.beforeAds, 56.7);
      near(r.profit, 36.7);
      near(r.margin, 36.7);
      near(r.breakEvenRoas, 100 / 56.7);
      near(r.targetRoas, 100 / 36.7);
    },
    'refunds lose the sale but keep the costs': function () {
      near(engine.calculate(using({ refundPercent: 10 })).profit, 26.7);
    },
    'included tax is taken out of revenue': function () {
      const r = engine.calculate(using({ price: 120, taxPercent: 20 }));
      near(r.tax, 20);
      near(r.revenue, 100);
      near(r.profit, 100 - 3.9 - 40 - 20);
    },
    'the receipt lines add up': function () {
      const r = engine.calculate(using({ shippingCharged: 5, refundPercent: 4, taxPercent: 19, platformPercent: 2 }));
      near(r.gross - r.refunds - r.tax - r.fees - r.goods - r.adCost, r.profit);
    },
    'no break-even when costs are above price': function () {
      const r = engine.calculate(using({ price: 20 }));
      same([r.breakEvenRoas, r.breakEvenCpa, r.targetRoas], [null, null, null]);
    },
    'blank and bad input does not produce NaN': function () {
      const r = engine.calculate({ price: 'abc', productCost: -5 });
      near(r.profit, 0);
      same(r.margin, null);
    },
    'suggested price hits the target margin': function () {
      const input = using({ shippingCharged: 4.95, refundPercent: 5, taxPercent: 20, platformPercent: 1 });
      const price = engine.suggestPrice(input);
      near(engine.calculate(Object.assign({}, input, { price: price })).margin, 20);
    },
    'no suggested price when the target is impossible': function () {
      same(engine.suggestPrice(using({ targetMargin: 98 })), null);
    },
    'price endings only round up': function () {
      near(engine.roundUpTo(31.2, 99), 31.99);
      near(engine.roundUpTo(31.99, 99), 31.99);
      near(engine.roundUpTo(31.96, 95), 32.95);
      near(engine.roundUpTo(31.201, null), 31.21);
      near(engine.roundUpTo(31.2, 0), 32);
    },
    'poisson matches known values': function () {
      near(engine.poissonAtMost(0, 2), Math.exp(-2));
      near(engine.poissonAtMost(2, 2), 5 * Math.exp(-2));
      near(engine.poissonAtMost(1000, 1000), 0.5084, 0.001);
      same(engine.poissonAtMost(-1, 2), 0);
    },
    'ad test verdicts': function () {
      // Break-even cost per order here is 56.70.
      same(engine.checkAdTest(simple, 0, 0).verdict, 'no-data');
      same(engine.checkAdTest(simple, 60, 0).verdict, 'too-early');
      same(engine.checkAdTest(simple, 140, 0).verdict, 'losing');
      same(engine.checkAdTest(simple, 60, 1).verdict, 'too-early');
      same(engine.checkAdTest(simple, 100, 6).verdict, 'winning');
      same(engine.checkAdTest(using({ price: 20 }), 100, 6).verdict, 'impossible');
    },
    'zero-sale limit is where the verdict flips': function () {
      const limit = engine.checkAdTest(simple, 1, 0).zeroSaleLimit;
      same(engine.checkAdTest(simple, limit - 0.01, 0).verdict, 'too-early');
      same(engine.checkAdTest(simple, limit + 0.01, 0).verdict, 'losing');
    },
    'csv handles quotes, line breaks and separators': function () {
      same(catalog.parseCsv('\uFEFFa,b\r\n"x, ""y""","1\n2"\r\n'), [['a', 'b'], ['x, "y"', '1\n2']]);
      same(catalog.parseCsv('a;b\n1,5;2'), [['a', 'b'], ['1,5', '2']]);
    },
    'money in common formats': function () {
      same(['$1,299.00', '1.299,00', '12,50', '1,299', '9.99', '', 'n/a', '-5'].map(catalog.parseMoney),
        [1299, 1299, 12.5, 1299, 9.99, null, null, null]);
    },
    'shopify export: variants keep the title, image rows are skipped': function () {
      const csv = 'Handle,Title,Variant SKU,Variant Price,Cost per item\n' +
        'mug,Travel Mug,M1,25.00,6.00\nmug,,M2,27.00,7.00\nmug,,,,\n';
      const list = catalog.readProducts(csv);
      same(list.map(function (p) { return [p.title, p.sku, p.price, p.cost]; }),
        [['Travel Mug', 'M1', 25, 6], ['Travel Mug', 'M2', 27, 7]]);
    },
    'missing cost column gives a clear error': function () {
      throws(function () { catalog.readProducts('Title,Price\nA,5'); }, /No cost column/);
      throws(function () { catalog.readProducts(''); }, /no product rows/);
    },
    'catalog statuses': function () {
      const list = catalog.readProducts('Title,Price,Cost\nA,100,30\nB,65,30\nC,20,30\nD,,30\nE,50,\n');
      same(catalog.analyse(list, simple, 99).map(function (r) { return r.status; }),
        ['On target', 'Below target', 'Losing money', 'No price', 'No cost']);
    },
    'a shipping column overrides the shared setting': function () {
      const list = catalog.readProducts('Title,Price,Cost,Shipping cost\nA,100,30,0\nB,100,30,\n');
      const r = catalog.analyse(list, simple, 99);
      near(r[0].profit, 46.7);
      near(r[1].profit, 36.7);
    },
    'exported text cannot run as a formula': function () {
      const csv = catalog.toCsv([{ title: '=1+1', sku: 'a,b', price: 5, cost: 1, profit: -2, margin: null, breakEvenRoas: null, suggestedPrice: 9.99, status: 'x' }]);
      same(csv.split('\r\n')[1], '\'=1+1,"a,b",5.00,1.00,-2.00,,,9.99,x');
    }
  };

  return function run() {
    return Object.keys(cases).map(function (name) {
      try {
        cases[name]();
        return { name: name, ok: true };
      } catch (err) {
        return { name: name, ok: false, error: err.message };
      }
    });
  };
});
