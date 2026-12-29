'use strict';
const results = require('./cases.js')();
results.forEach(function (r) {
  console.log((r.ok ? 'ok    ' : 'FAIL  ') + r.name + (r.ok ? '' : ': ' + r.error));
});
const failed = results.filter(function (r) { return !r.ok; }).length;
console.log('\n' + (results.length - failed) + ' passed, ' + failed + ' failed');
process.exit(failed ? 1 : 0);
