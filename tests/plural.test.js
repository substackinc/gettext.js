// Plural lookups that resolve through a parent locale, run against lib/gettext.js in node
var assert = require('assert');
var path = require('path');
var url = require('url');

var cases = [];
var it = function (name, fn) { cases.push({ name: name, fn: fn }); };

var catalog = {
  '': { language: 'fr', 'plural-forms': 'nplurals=2; plural=n>1;' },
  '%1 apple': ['%1 pomme', '%1 pommes']
};

var parsers = { 'Function constructor': undefined, 'jsep': require('jsep') };

Object.keys(parsers).forEach(function (label) {
  var make = function (i18n, opts) {
    opts = opts || {};
    opts.jsep = parsers[label];
    return new i18n(opts);
  };

  it(label + ': child locale uses the plural formula of the parent catalog', function (i18n) {
    var gt = make(i18n).loadJSON(JSON.parse(JSON.stringify(catalog)));
    gt.setLocale('fr-FR');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 0, 0), '0 pomme');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 1, 1), '1 pomme');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 2, 2), '2 pommes');
    gt.setLocale('fr-CA-x-whatever');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 3, 3), '3 pommes');
  });

  it(label + ': default document-style locale falls back to the parent formula', function (i18n) {
    var gt = make(i18n, { locale: 'fr-FR' }).setMessages('messages', 'fr', { '%1 apple': ['%1 pomme', '%1 pommes'] }, 'nplurals=2; plural=n>1;');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 0, 0), '0 pomme');
  });

  it(label + ': each locale keeps its own formula', function (i18n) {
    var gt = make(i18n)
      .setMessages('messages', 'fr', { '%1 apple': ['%1 pomme', '%1 pommes'] }, 'nplurals=2; plural=n>1;')
      .setMessages('messages', 'fr-FR', { '%1 pear': ['%1 poire', '%1 poires'] }, 'nplurals=2; plural=n!=1;');
    gt.setLocale('fr-FR');
    assert.strictEqual(gt.ngettext('%1 pear', '%1 pears', 0, 0), '0 poires');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 0, 0), '0 pomme');
    gt.setLocale('fr');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 0, 0), '0 pomme');
  });

  it(label + ': catalog without a formula uses the english plural rule', function (i18n) {
    var gt = make(i18n).setMessages('messages', 'fr', { '%1 apple': ['%1 pomme', '%1 pommes'] });
    gt.setLocale('fr-FR');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 0, 0), '0 pommes');
    assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 1, 1), '1 pomme');
  });

  it(label + ': locale tags naming Object.prototype members do not throw', function (i18n) {
    var gt = make(i18n).loadJSON(JSON.parse(JSON.stringify(catalog)));
    ['constructor', 'toString', '__proto__', 'hasOwnProperty', 'fr-constructor', 'fr-__proto__'].forEach(function (locale) {
      gt.setLocale(locale);
      var expected = locale.indexOf('fr-') === 0 ? '2 pommes' : '2 apples';
      assert.strictEqual(gt.ngettext('%1 apple', '%1 apples', 2, 2), expected, locale);
      assert.strictEqual(gt.ngettext('prototype', 'prototypes', 2), 'prototypes', locale);
      assert.strictEqual(gt.gettext('name'), 'name', locale);
    });
  });
});

import(url.pathToFileURL(path.join(__dirname, '..', 'lib', 'gettext.js')).href).then(function (mod) {
  var i18n = mod.default, failed = 0;

  cases.forEach(function (c) {
    try {
      c.fn(i18n);
      console.log('ok - ' + c.name);
    } catch (e) {
      failed++;
      console.log('not ok - ' + c.name + '\n  ' + (e && e.stack || e));
    }
  });

  console.log(failed ? failed + ' of ' + cases.length + ' failed' : 'all ' + cases.length + ' passed');
  process.exitCode = failed ? 1 : 0;
});
