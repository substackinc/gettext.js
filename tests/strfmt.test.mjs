import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import libI18n from '../lib/gettext.js';

const require = createRequire(import.meta.url);
const builds = {
  'lib/gettext.js': libI18n,
  'dist/gettext.cjs.js': require('../dist/gettext.cjs.js'),
  'dist/gettext.cjs.min.js': require('../dist/gettext.cjs.min.js')
};

const catalog = (entries) => Object.assign({
  '': { language: 'fr', 'plural-forms': 'nplurals=2; plural=n>1;' }
}, entries);

const selfReferencing = '%0'.repeat(5000);
const failures = [];

const check = (name, fn) => {
  try {
    fn();
    console.log('ok - ' + name);
  } catch (e) {
    failures.push(name);
    console.log('not ok - ' + name + '\n  ' + String(e && e.message).slice(0, 200));
  }
};

for (const [build, factory] of Object.entries(builds)) {
  check(build + ': %0 is not replaced by the format string', () => {
    const i18n = factory();
    assert.equal(i18n.strfmt('a %0 b'), 'a %0 b');
    assert.equal(i18n.strfmt('%0 %1', 'x'), '%0 x');
  });

  check(build + ': repeated %0 does not amplify strfmt output', () => {
    const i18n = factory();
    assert.equal(i18n.strfmt(selfReferencing).length, selfReferencing.length);
  });

  check(build + ': repeated %0 does not amplify an untranslated msgid', () => {
    const i18n = factory();
    assert.equal(i18n.gettext(selfReferencing).length, selfReferencing.length);
  });

  check(build + ': repeated %0 does not amplify catalog translations', () => {
    const i18n = factory({ locale: 'fr' });
    i18n.loadJSON(catalog({ apple: selfReferencing, apples: ['pomme', selfReferencing] }));
    assert.equal(i18n.gettext('apple').length, selfReferencing.length);
    assert.equal(i18n.ngettext('apples', 'apples', 2).length, selfReferencing.length);
  });

  check(build + ': oversized formatted result is refused', () => {
    const i18n = factory();
    const big = 'x'.repeat(10000);
    assert.throws(() => i18n.strfmt('%1'.repeat(1000), big), /exceeds/);
    assert.throws(() => i18n.gettext('%1'.repeat(1000), big), /exceeds/);
  });

  check(build + ': result size limit is configurable', () => {
    const i18n = factory({ strfmt_max_length: 10 });
    assert.equal(i18n.strfmt('%1 %2', 'abcd', 'efgh'), 'abcd efgh');
    assert.throws(() => i18n.strfmt('%1 %2', 'abcde', 'efghi'), /exceeds/);
  });

  check(build + ': regular placeholders still work', () => {
    const i18n = factory();
    assert.equal(i18n.strfmt('foo %2 baz %1', 'bar', 42), 'foo 42 baz bar');
    assert.equal(i18n.strfmt('foo %%%1 bar', 10), 'foo %10 bar');
    assert.equal(i18n.strfmt('foo %1%% bar', 10), 'foo 10% bar');
  });
}

if (failures.length) {
  console.log(failures.length + ' strfmt test(s) failed');
  process.exit(1);
}
console.log('strfmt tests passed');
