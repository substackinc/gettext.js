// Plural form evaluation in Node, without a jsep parser installed globally
var assert = require('assert');
var jsep = require('jsep');

var builds = {
    'dist/gettext.cjs.js': require('../dist/gettext.cjs.js'),
    'dist/gettext.cjs.min.js': require('../dist/gettext.cjs.min.js')
};

var failures = 0;

var check = function (name, fn) {
    try {
        fn();
        console.log('ok - ' + name);
    } catch (e) {
        failures++;
        console.log('not ok - ' + name);
        console.log('  ' + (e && e.stack || e));
    }
};

var withPluralForm = function (i18n, plural_forms, options) {
    var gt = new i18n(Object.assign({ locale: 'xx' }, options || {}));
    gt.setMessages('messages', 'xx', {
        'one': ['form 0', 'form 1', 'form 2', 'form 3', 'form 4', 'form 5']
    }, plural_forms);
    return gt;
};

// Reference implementations of the plural forms listed at
// http://localization-guide.readthedocs.org/en/latest/l10n/pluralforms.html
var known = [
    ['nplurals=1; plural=0;', function () { return 0; }],
    ['nplurals=2; plural=(n != 1);', function (n) { return n != 1 ? 1 : 0; }],
    ['nplurals=2; plural=(n > 1);', function (n) { return n > 1 ? 1 : 0; }],
    ['nplurals=2; plural=n>1;', function (n) { return n > 1 ? 1 : 0; }],
    ['nplurals=2; plural=(n%10!=1 || n%100==11);', function (n) { return (n % 10 != 1 || n % 100 == 11) ? 1 : 0; }],
    ['nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);', function (n) {
        return n % 10 == 1 && n % 100 != 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 1 : 2;
    }],
    ['nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;', function (n) { return n == 1 ? 0 : (n >= 2 && n <= 4) ? 1 : 2; }],
    ['nplurals=3; plural=(n==1 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);', function (n) {
        return n == 1 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 1 : 2;
    }],
    ['nplurals=4; plural=(n%100==1 ? 0 : n%100==2 ? 1 : n%100==3 || n%100==4 ? 2 : 3);', function (n) {
        return n % 100 == 1 ? 0 : n % 100 == 2 ? 1 : n % 100 == 3 || n % 100 == 4 ? 2 : 3;
    }],
    ['nplurals=6; plural=(n==0 ? 0 : n==1 ? 1 : n==2 ? 2 : n%100>=3 && n%100<=10 ? 3 : n%100>=11 ? 4 : 5);', function (n) {
        return n == 0 ? 0 : n == 1 ? 1 : n == 2 ? 2 : n % 100 >= 3 && n % 100 <= 10 ? 3 : n % 100 >= 11 ? 4 : 5;
    }],
    ['nplurals=2; plural=!(n==1);', function (n) { return !(n == 1) ? 1 : 0; }],
    ['nplurals=3;plural=n==1?0:n==2?1:2', function (n) { return n == 1 ? 0 : n == 2 ? 1 : 2; }],
    ['nplurals=2; plural=n*2-n/n+1>3;', function (n) { return n * 2 - n / n + 1 > 3 ? 1 : 0; }]
];

Object.keys(builds).forEach(function (build) {
    var i18n = builds[build];

    check(build + ': a plural form cannot assign to a global', function () {
        var sentinel = { utility: true },
            names = ['_', '__', 'n_', '_n', '_0'],
            forms = [
                'nplurals=2; plural=(_=0);',
                'nplurals=2; plural=(__=n);',
                'nplurals=2; plural=(n_=1)-1;',
                'nplurals=2; plural=n>1 && (_n=0);',
                'nplurals=2; plural=(_0=1) ? 0 : 1;'
            ];

        names.forEach(function (name) { global[name] = sentinel; });

        try {
            forms.forEach(function (form) {
                var gt = withPluralForm(i18n, form);
                try {
                    gt.ngettext('one', 'many', 5);
                    gt.ngettext('one', 'many', 5);
                } catch (e) {
                    assert.strictEqual(e.message, 'The plural form "' + form + '" is not valid');
                }
            });

            names.forEach(function (name) {
                assert.strictEqual(global[name], sentinel, 'global ' + name + ' was overwritten by a plural form');
            });
        } finally {
            names.forEach(function (name) { delete global[name]; });
        }
    });

    check(build + ': a plural form that assigns is rejected', function () {
        ['nplurals=2; plural=(_=0);', 'nplurals=2; plural=(n=0);', 'nplurals=2; plural=_;'].forEach(function (form) {
            var gt = withPluralForm(i18n, form);
            assert.throws(function () { gt.ngettext('one', 'many', 5); }, function (e) {
                return e.message === 'The plural form "' + form + '" is not valid';
            });
        });
    });

    check(build + ': plural forms are evaluated without the Function constructor', function () {
        var RealFunction = global.Function,
            trap = function () { throw new Error('the Function constructor was used'); };

        trap.prototype = RealFunction.prototype;
        global.Function = trap;

        try {
            var gt = withPluralForm(i18n, 'nplurals=2; plural=n>1;');
            assert.strictEqual(gt.ngettext('one', 'many', 2), 'form 1');
        } finally {
            global.Function = RealFunction;
        }
    });

    check(build + ': known plural forms evaluate as expected without jsep', function () {
        known.forEach(function (entry) {
            var gt = withPluralForm(i18n, entry[0]);
            for (var n = 0; n <= 230; n++) {
                assert.strictEqual(gt.ngettext('one', 'many', n), 'form ' + entry[1](n), entry[0] + ' for n=' + n);
            }
        });
    });

    check(build + ': known plural forms evaluate the same with jsep', function () {
        known.forEach(function (entry) {
            var gt = withPluralForm(i18n, entry[0], { jsep: jsep });
            for (var n = 0; n <= 230; n++) {
                assert.strictEqual(gt.ngettext('one', 'many', n), 'form ' + entry[1](n), entry[0] + ' for n=' + n);
            }
        });
    });

    check(build + ': malformed plural forms are rejected', function () {
        [
            'nplurals=2; plural=;',
            'nplurals=2; plural=(n>1;',
            'nplurals=2; plural=n>1);',
            'nplurals=2; plural=n>>1;',
            'nplurals=2; plural=n 1;',
            'nplurals=2; plural=n ? 1;',
            'nplurals=2; plural=n>1; plural=0;',
            'nplurals=2; plural=n>1; console.log(`PWNED!`);'
        ].forEach(function (form) {
            var gt = withPluralForm(i18n, form);
            assert.throws(function () { gt.ngettext('one', 'many', 5); }, function (e) {
                return e.message === 'The plural form "' + form + '" is not valid';
            }, form);
        });
    });
});

if (failures) {
    console.log(failures + ' failing');
    process.exit(1);
}
