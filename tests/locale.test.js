// Locale fallback must not let a long locale allocate a quadratic amount of memory.
// Each lookup runs in a child process with a small heap so an unbounded expansion
// crashes it instead of passing silently.
var assert = require('assert');
var path = require('path');
var spawnSync = require('child_process').spawnSync;

var HEAP_MB = 64;

var targets = [
    { name: 'lib/gettext.js', load: 'import(' + JSON.stringify(require('url').pathToFileURL(path.join(__dirname, '..', 'lib', 'gettext.js')).href) + ').then(function (m) { return m.default; })' },
    { name: 'dist/gettext.cjs.js', load: 'Promise.resolve(require(' + JSON.stringify(path.join(__dirname, '..', 'dist', 'gettext.cjs.js')) + '))' },
    { name: 'dist/gettext.cjs.min.js', load: 'Promise.resolve(require(' + JSON.stringify(path.join(__dirname, '..', 'dist', 'gettext.cjs.min.js')) + '))' }
];

var scenario = function () {
    var assert = require('assert');
    var longLocale = Array(40001).join('a-') + 'a';

    var check = function (i18n) {
        assert.strictEqual(i18n.gettext('apple'), 'apple');
        assert.strictEqual(i18n.ngettext('%1 apple', '%1 apples', 3, 3), '3 apples');
        assert.strictEqual(i18n.pgettext('fruit', 'apple'), 'apple');
    };

    return function (i18nFactory) {
        var i18n = i18nFactory();
        i18n.setMessages('messages', 'fr', { apple: 'pomme', '%1 apple': ['%1 pomme', '%1 pommes'] }, 'nplurals=2; plural=n>1;');

        i18n.setLocale(longLocale);
        check(i18n);

        i18n.loadJSON({ '': { language: longLocale, 'plural-forms': 'nplurals=2; plural=n>1;' }, apple: 'manzana' });
        assert.strictEqual(i18n.gettext('apple'), 'manzana');

        var fromOptions = i18nFactory({ locale: longLocale, messages: { apple: 'pomme' } });
        fromOptions.setMessages('messages', 'fr', { apple: 'pomme' });
        assert.strictEqual(fromOptions.gettext('apple'), 'pomme');
        fromOptions.setMessages('messages', 'de', { apple: 'Apfel' });
        fromOptions.setLocale(longLocale + '-x');
        check(fromOptions);

        var expanded = i18n.expand_locale(longLocale);
        assert.ok(expanded.length <= 1, 'long locale expanded into ' + expanded.length + ' prefixes');

        assert.deepStrictEqual(i18n.expand_locale('de-CH-1996'), ['de-CH-1996', 'de-CH', 'de']);
        i18n.setLocale('fr-FR');
        assert.strictEqual(i18n.gettext('apple'), 'pomme');
        i18n.setLocale('fr');
        assert.strictEqual(i18n.ngettext('%1 apple', '%1 apples', 3, 3), '3 pommes');

        process.stdout.write('ok');
    };
};

var failures = 0;

targets.forEach(function (target) {
    var script = target.load + '.then(' + scenario.toString() + '()).catch(function (e) { console.error(e); process.exit(1); });';
    var result = spawnSync(process.execPath, ['--max-old-space-size=' + HEAP_MB, '-e', script], { encoding: 'utf8', timeout: 60000 });

    try {
        assert.strictEqual(result.stdout, 'ok', target.name + ' failed (status ' + result.status + ', signal ' + result.signal + '):\n' + result.stderr.split('\n').filter(function (line) {
            return line && line.indexOf('MODULE_TYPELESS_PACKAGE_JSON') === -1 && line.indexOf('Reparsing as ES module') === -1 && line.indexOf('"type": "module"') === -1 && line.indexOf('--trace-warnings') === -1;
        }).slice(0, 8).join('\n'));
        console.log('long locale lookups stay bounded: ' + target.name);
    } catch (e) {
        failures++;
        console.error(e.message);
    }
});

if (failures)
    process.exit(1);
