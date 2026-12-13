// bin/po2json must not let message contexts or ids from a .po file
// write onto Object.prototype, and must still produce its JSON output.
var spawnSync = require('child_process').spawnSync;
var fs = require('fs');
var os = require('os');
var path = require('path');

var bin = path.join(__dirname, '..', 'bin', 'po2json');
var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'po2json-proto-'));

var header = [
  'msgid ""',
  'msgstr ""',
  '"Content-Type: text/plain; charset=UTF-8\\n"',
  '"Plural-Forms: nplurals=2; plural=(n!=1);\\n"',
  '"Language: en\\n"',
  '',
  'msgid "foo"',
  'msgstr "bar"',
  ''
].join('\n');

var cases = [
  { name: '__proto__ context', entry: 'msgctxt "__proto__"\nmsgid "pwned"\nmsgstr "yes"\n', prop: 'pwned' },
  { name: '__proto__ context, toString id', entry: 'msgctxt "__proto__"\nmsgid "toString"\nmsgstr "yes"\n', prop: 'toString' },
  { name: 'obsolete __proto__ context', entry: '#~ msgctxt "__proto__"\n#~ msgid "pwned"\n#~ msgstr "yes"\n', prop: 'pwned' },
  { name: 'split __proto__ context', entry: 'msgctxt ""\n"__pro"\n"to__"\nmsgid "pwned"\nmsgstr "yes"\n', prop: 'pwned' },
  { name: '__proto__ id', entry: 'msgid "__proto__"\nmsgstr "yes"\n', prop: null },
  { name: 'constructor context', entry: 'msgctxt "constructor"\nmsgid "prototype"\nmsgstr "yes"\n', prop: null }
];

// Runs the converter in-process so Object.prototype can be inspected afterwards.
var runner = [
  'var bin = process.argv[1], input = process.argv[2], output = process.argv[3], prop = process.argv[4];',
  'var before = Object.prototype[prop];',
  'var reported = false;',
  'var report = function (error) {',
  '  if (reported) return;',
  '  reported = true;',
  '  process.stdout.write("\\nRESULT" + JSON.stringify({',
  '    error: error ? String(error && error.message || error) : null,',
  '    polluted: !!prop && Object.prototype[prop] !== before,',
  '    keys: Object.keys(Object.prototype)',
  '  }) + "\\n");',
  '};',
  'process.on("uncaughtException", function (e) { report(e); process.exit(0); });',
  'process.on("exit", function () { report(null); });',
  'process.argv = [process.argv[0], bin, input, output];',
  'require(bin);'
].join('\n');

var failures = 0;

cases.forEach(function (c, i) {
  var input = path.join(tmp, 'case' + i + '.po');
  var output = path.join(tmp, 'case' + i + '.json');
  fs.writeFileSync(input, header + '\n' + c.entry);

  var res = spawnSync(process.execPath, ['-e', runner, bin, input, output, c.prop || ''], { encoding: 'utf8' });
  var line = (res.stdout || '').split('\n').filter(function (l) { return l.indexOf('RESULT') === 0; }).pop();
  var result = line ? JSON.parse(line.slice('RESULT'.length)) : { error: 'no result: ' + res.stderr };

  var problems = [];
  if (result.error)
    problems.push('converter threw: ' + result.error);
  if (result.polluted)
    problems.push('Object.prototype.' + c.prop + ' was overwritten');
  if (result.keys && result.keys.length)
    problems.push('Object.prototype gained enumerable keys: ' + result.keys.join(', '));
  if (!fs.existsSync(output)) {
    problems.push('output file was not written');
  } else {
    var dumped = JSON.parse(fs.readFileSync(output, 'utf8'));
    if (dumped.foo !== 'bar' || !dumped[''] || dumped['']['plural-forms'] !== 'nplurals=2; plural=(n!=1);' || dumped['']['language'] !== 'en')
      problems.push('output is incorrect: ' + JSON.stringify(dumped));
  }

  if (problems.length) {
    failures++;
    console.log('FAIL ' + c.name + ': ' + problems.join('; '));
  } else {
    console.log('ok   ' + c.name);
  }
});

fs.rmSync(tmp, { recursive: true, force: true });

if (failures) {
  console.log(failures + ' prototype pollution case(s) failed');
  process.exit(1);
}
console.log('po2json prototype pollution checks passed');
