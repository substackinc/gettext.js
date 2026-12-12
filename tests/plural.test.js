// Plural form evaluation in Node, without jsep available. Every lookup runs in a child
// process with a timeout so that a plural form that never returns fails the test instead
// of hanging it.
var assert = require('assert');
var path = require('path');
var spawnSync = require('child_process').spawnSync;

var root = path.join(__dirname, '..');
var builds = ['lib/gettext.js', 'dist/gettext.cjs.js', 'dist/gettext.cjs.min.js'];
var TIMEOUT = 5000;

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

// Loads the build in a fresh process, translates "one" with every count and reports, per
// count, either the translation or the error thrown.
var lookup = function (build, plural_forms, counts) {
    var script = [
        'import(' + JSON.stringify(path.join(root, build)) + ').then(function (mod) {',
        '  var i18n = mod.default || mod;',
        '  var gt = new i18n({ locale: "xx" });',
        '  gt.loadJSON({ "": { language: "xx", "plural-forms": ' + JSON.stringify(plural_forms) + ' },',
        '    one: ["form 0", "form 1", "form 2", "form 3", "form 4", "form 5"] });',
        '  var out = ' + JSON.stringify(counts) + '.map(function (n) {',
        '    try { return gt.ngettext("one", "other", n); } catch (e) { return "error: " + e.message; }',
        '  });',
        '  out.push(typeof globalThis._ + "/" + typeof globalThis.n_);',
        '  process.stdout.write(JSON.stringify(out));',
        '});'
    ].join('\n');

    var res = spawnSync(process.execPath, ['-e', script], { cwd: root, timeout: TIMEOUT, encoding: 'utf8' });

    if (res.error && res.error.code === 'ETIMEDOUT')
        throw new Error('plural lookup did not return within ' + TIMEOUT + 'ms for: ' + plural_forms);

    if (res.status !== 0)
        throw new Error('child process failed: ' + res.stderr);

    var out = JSON.parse(res.stdout);
    var globals = out.pop();

    assert.strictEqual(globals, 'undefined/undefined', 'plural form leaked a global: ' + plural_forms);

    return out;
};

var expectRejected = function (build, plural_forms) {
    var out = lookup(build, plural_forms, [1, 2]);

    out.forEach(function (result) {
        assert.strictEqual(result, 'error: The plural form "' + plural_forms + '" is not valid');
    });
};

var hostile = [
    // An arrow that calls itself twice per level, 2^35 calls before returning
    'nplurals=2; plural=(_=>_(_))(_=>_n=>_n?_(_)(_n-1)+_(_)(_n-1):1)(35);',
    'nplurals=2;plural=(_=>_(_))(_=>_n=>_n?_(_)(_n-1)+_(_)(_n-1):1)(35)',
    'nplurals=2; plural = ( _ => _ ( _ ) ) ( _ => n_ => n_ ? _(_)(n_-1) + _(_)(n_-1) : 1 ) ( 35 ) ;',
    'nplurals=2; plural=(__=>__(__))(__=>n=>n?__(__)(n-1)+__(__)(n-1):1)(35);',
    'nplurals=2; plural=n>1; (_=>_(_))(_=>_n=>_n?_(_)(_n-1)+_(_)(_n-1):1)(35);',
    'nplurals=2; plural=((_)=>_(_))((_)=>(n)=>n?_(_)(n-1)+_(_)(n-1):1)(35);',
    // Assignments to globals the plural form has no business touching
    'nplurals=2; plural=n>1; _=1;',
    'nplurals=2; plural=(n_=n)>1;',
    'nplurals=2; plural=n>1;;n_=1',
    // Call through a variable of the generated function body
    'nplurals=2; plural=n(1);'
];

var known = [
    ['nplurals=1; plural=0;', function () { return 0; }],
    ['nplurals=2; plural=(n != 1);', function (n) { return n != 1 ? 1 : 0; }],
    ['nplurals=2; plural=n>1;', function (n) { return n > 1 ? 1 : 0; }],
    ['nplurals=2; plural=(n%10!=1 || n%100==11);', function (n) { return (n % 10 != 1 || n % 100 == 11) ? 1 : 0; }],
    ['nplurals=3; plural=(n%10==1 && n%100!=11 ? 0 : n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20) ? 1 : 2);', function (n) {
        return n % 10 == 1 && n % 100 != 11 ? 0 : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? 1 : 2;
    }],
    ['nplurals=3; plural=(n==1) ? 0 : (n>=2 && n<=4) ? 1 : 2;', function (n) { return n == 1 ? 0 : (n >= 2 && n <= 4) ? 1 : 2; }],
    ['nplurals=6; plural=(n==0 ? 0 : n==1 ? 1 : n==2 ? 2 : n%100>=3 && n%100<=10 ? 3 : n%100>=11 ? 4 : 5);', function (n) {
        return n == 0 ? 0 : n == 1 ? 1 : n == 2 ? 2 : n % 100 >= 3 && n % 100 <= 10 ? 3 : n % 100 >= 11 ? 4 : 5;
    }],
    ['nplurals=2; plural=!(n==1);', function (n) { return !(n == 1) ? 1 : 0; }],
    ['nplurals=3;plural=n==1?0:n==2?1:2', function (n) { return n == 1 ? 0 : n == 2 ? 1 : 2; }],
    ['nplurals=2; plural=n*2-n/n+1>3;', function (n) { return n * 2 - n / n + 1 > 3 ? 1 : 0; }],
    ['nplurals=2; plural=n-1-1>0;', function (n) { return n - 1 - 1 > 0 ? 1 : 0; }],
    ['nplurals=2;\nplural=(n > 1);;', function (n) { return n > 1 ? 1 : 0; }]
];

var counts = [0, 1, 2, 3, 4, 5, 11, 12, 21, 22, 25, 101, 111, 1000];

builds.forEach(function (build) {
    hostile.forEach(function (plural_forms) {
        check(build + ': rejects ' + JSON.stringify(plural_forms), function () {
            expectRejected(build, plural_forms);
        });
    });

    known.forEach(function (entry) {
        check(build + ': evaluates ' + JSON.stringify(entry[0]), function () {
            var out = lookup(build, entry[0], counts);

            counts.forEach(function (n, i) {
                assert.strictEqual(out[i], 'form ' + entry[1](n), 'n=' + n);
            });
        });
    });
});

if (failures) {
    console.log(failures + ' failing');
    process.exit(1);
}

console.log('all plural tests passed');
