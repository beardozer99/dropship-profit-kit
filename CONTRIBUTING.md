# Contributing

Thanks for helping. You don't need to be a developer: clear bug reports and ideas are useful too.

## Report a problem

Open an issue with the numbers you entered, what you expected, and what you saw. Remove anything private from CSV files before you attach them.

## Change the code

1. Fork the repository and make your change.
2. If you touch a calculation or the CSV reader, add a test to `tests/cases.js`.
3. Run `node tests/run.js`, or open `tests/index.html`.
4. Open a pull request that says what changed and why.

## Ground rules

- No tracking, accounts or network requests. People's numbers stay in their browser.
- No dependencies or build step. Opening `index.html` must keep working.
- Use plain words on the page.

## Good first changes

- Add column names from another store platform to `COLUMNS` in `src/catalog.js`.
- Add a currency to the list in `index.html`.
- Translate the page.
