/*
 * The maths. No page code in here, so it can be tested and reused on its own.
 * Works as a plain <script> (window.ProfitEngine) and in Node (require).
 *
 * All money is per order, in one currency. All percentages are whole numbers: 2.9 means 2.9%.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ProfitEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULTS = {
    price: 39.99,
    shippingCharged: 0,
    productCost: 9,
    supplierShipping: 4,
    otherCosts: 0,
    feePercent: 2.9,
    feeFixed: 0.3,
    platformPercent: 0,
    refundPercent: 3,
    taxPercent: 0,
    adCost: 15,
    targetMargin: 20
  };

  const PERCENT_KEYS = ['feePercent', 'platformPercent', 'refundPercent', 'targetMargin'];

  /** Fill gaps with 0, and keep every value inside a range that makes sense. */
  function clean(input) {
    const out = {};
    Object.keys(DEFAULTS).forEach(function (key) {
      let value = Number(input && input[key]);
      if (!Number.isFinite(value) || value < 0) value = 0;
      if (PERCENT_KEYS.includes(key)) value = Math.min(value, 100);
      out[key] = value;
    });
    return out;
  }

  /** Share of what the customer pays that you keep after refunds and included tax. */
  function keepRate(o) {
    return (1 - o.refundPercent / 100) / (1 + o.taxPercent / 100);
  }

  /**
   * Average result per order.
   * A refund is treated as the worst case: the customer gets everything back,
   * and you still pay the supplier and the payment fee.
   */
  function calculate(input) {
    const o = clean(input);
    const gross = o.price + o.shippingCharged;
    const afterRefunds = gross * (1 - o.refundPercent / 100);
    const revenue = gross * keepRate(o);
    const fees = gross > 0
      ? gross * (o.feePercent + o.platformPercent) / 100 + o.feeFixed
      : 0;
    const goods = o.productCost + o.supplierShipping + o.otherCosts;

    // What is left to spend on ads before the order makes a loss.
    const beforeAds = revenue - fees - goods;
    const profit = beforeAds - o.adCost;
    const roomAtTarget = beforeAds - revenue * o.targetMargin / 100;

    return {
      gross: gross,
      refunds: gross - afterRefunds,
      tax: afterRefunds - revenue,
      revenue: revenue,
      fees: fees,
      goods: goods,
      beforeAds: beforeAds,
      adCost: o.adCost,
      profit: profit,
      margin: revenue > 0 ? profit / revenue * 100 : null,
      breakEvenCpa: beforeAds > 0 ? beforeAds : null,
      breakEvenRoas: beforeAds > 0 ? gross / beforeAds : null,
      targetCpa: roomAtTarget > 0 ? roomAtTarget : null,
      targetRoas: roomAtTarget > 0 ? gross / roomAtTarget : null
    };
  }

  /** Lowest price that reaches the target margin, or null if no price can. */
  function suggestPrice(input) {
    const o = clean(input);
    const perUnit = keepRate(o) * (1 - o.targetMargin / 100) -
      (o.feePercent + o.platformPercent) / 100;
    if (perUnit <= 0) return null;
    const costs = o.productCost + o.supplierShipping + o.otherCosts + o.feeFixed + o.adCost;
    return Math.max(0, costs / perUnit - o.shippingCharged);
  }

  /** Round up to a price ending, e.g. ending 99 turns 31.20 into 31.99. Never rounds down. */
  function roundUpTo(price, ending) {
    const cents = Math.ceil(price * 100 - 1e-6);
    if (ending === null || ending === undefined) return cents / 100;
    return (Math.ceil((cents - ending) / 100) * 100 + ending) / 100;
  }

  /** Chance of seeing `count` or fewer events when `expected` is the average (Poisson). */
  function poissonAtMost(count, expected) {
    if (count < 0) return 0;
    if (expected <= 0) return 1;
    let logTerm = -expected;
    let sum = Math.exp(logTerm);
    for (let k = 1; k <= count; k++) {
      logTerm += Math.log(expected / k);
      sum += Math.exp(logTerm);
    }
    return Math.min(1, sum);
  }

  /**
   * Is an ad test really winning or losing, or could it just be luck?
   * Compares the orders you got with the orders a break-even product would get
   * for the same spend. Under a 10% chance counts as a real signal.
   */
  function checkAdTest(input, spend, orders) {
    const breakEvenCpa = calculate(input).breakEvenCpa;
    spend = Math.max(0, Number(spend) || 0);
    orders = Math.min(1e6, Math.max(0, Math.floor(Number(orders) || 0)));

    if (breakEvenCpa === null) return { verdict: 'impossible', breakEvenCpa: null };

    const expected = spend / breakEvenCpa;
    const result = {
      breakEvenCpa: breakEvenCpa,
      cpa: orders > 0 ? spend / orders : null,
      expectedOrders: expected,
      profit: orders * breakEvenCpa - spend,
      // With no sales at all, this much spend is a 10% signal by itself.
      zeroSaleLimit: breakEvenCpa * Math.log(10)
    };
    if (spend === 0) result.verdict = 'no-data';
    else if (poissonAtMost(orders, expected) < 0.1) result.verdict = 'losing';
    else if (1 - poissonAtMost(orders - 1, expected) < 0.1) result.verdict = 'winning';
    else result.verdict = 'too-early';
    return result;
  }

  return {
    DEFAULTS: DEFAULTS,
    calculate: calculate,
    suggestPrice: suggestPrice,
    roundUpTo: roundUpTo,
    poissonAtMost: poissonAtMost,
    checkAdTest: checkAdTest
  };
});
