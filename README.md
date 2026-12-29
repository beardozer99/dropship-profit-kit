# Dropship Profit Kit

Free profit tools for dropshippers. No sign-up, no install, and your numbers never leave your browser.

## What it does

- **Profit per order.** Counts product cost, shipping, payment fees, refunds, tax and ads, and shows what you actually keep.
- **Break-even ROAS.** Shows the lowest ad return you can accept, the most you can pay per order, and the price you need for the margin you want.
- **Ad test checker.** Tells you whether a product is really winning or losing, or whether it is too early to know.
- **Catalog check.** Opens a Shopify product export or any CSV, finds products that lose money, suggests prices, and lets you download the results.

## Use it

Download this project (**Code → Download ZIP**), unzip it, and open `index.html` in your browser. That's all.

### Put it online for free

1. Fork this repository.
2. Go to **Settings → Pages**.
3. Under **Source**, choose **Deploy from a branch**, then pick `main` and `/ (root)`.

## Your CSV file

The first row must hold column names. Capital letters don't matter.

| Column | Names it understands | Needed? |
| --- | --- | --- |
| Cost | `Cost`, `Cost per item`, `Variant Cost`, `Product cost`, `Supplier price` | Yes |
| Price | `Price`, `Variant Price`, `Selling price`, `Regular price` | No, you still get a suggested price |
| Title | `Title`, `Product`, `Product title`, `Product name`, `Name` | No |
| SKU | `SKU`, `Variant SKU` | No |
| Supplier shipping | `Shipping cost`, `Supplier shipping` | No, uses the number on the page |

There is an example in [`examples/products.csv`](examples/products.csv).

## How the numbers work

```
revenue         = (price + shipping charged) × (1 − refund rate) ÷ (1 + tax rate)
before ads      = revenue − fees − product − supplier shipping − other costs
profit          = before ads − ad cost
margin          = profit ÷ revenue
break-even ROAS = (price + shipping charged) ÷ before ads
```

- **Refunds are the worst case.** The customer gets all their money back, and you still pay the supplier and the payment fee.
- **Tax** means VAT or sales tax already included in your price. Leave it at 0 if tax is added at checkout.
- **ROAS** compares ad spend with everything the customer paid. Check that your ad platform reports sales the same way.
- **The ad test checker** compares your orders with what a break-even product would get for the same spend, using the Poisson distribution. It only says "winner" or "loser" when luck alone would give a result that extreme less than 10% of the time. Checking many times a day makes false alarms more likely.

The numbers already filled in are examples. Replace them with your own fees and costs. Results are estimates, not tax or financial advice.

## For developers

Plain HTML, CSS and JavaScript, with no dependencies and no build step.

| File | Purpose |
| --- | --- |
| `src/engine.js` | All the calculations |
| `src/catalog.js` | Reading, checking and writing CSV files |
| `src/app.js` | Connects the page to the two files above |
| `tests/cases.js` | The tests |

Run the tests with `node tests/run.js`, or open `tests/index.html` in a browser.

You can use the calculations in your own project:

```js
const engine = require('./src/engine.js');

engine.calculate({ price: 39.99, productCost: 9, supplierShipping: 4, feePercent: 2.9, feeFixed: 0.3, adCost: 15 });
```

Ideas and fixes are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). Use it, change it and share it, including for business.
